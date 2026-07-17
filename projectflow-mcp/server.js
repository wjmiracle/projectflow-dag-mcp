#!/usr/bin/env node
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');
const path = require('path');
const { ProjectStore, getReadyNodes, getStats } = require('./project-store.js');
const { SERVER_INSTRUCTIONS, EXECUTION_PROTOCOL, buildExecutePrompt } = require('./execution-protocol.js');

const store = new ProjectStore(process.env.PROJECT_FILE || '');
const server = new McpServer(
  { name: 'projectflow', version: '2.2.1' },
  { instructions: SERVER_INSTRUCTIONS },
);

function ok(text) {
  return { content: [{ type: 'text', text }] };
}

function fail(error) {
  return { isError: true, content: [{ type: 'text', text: `❌ ${error.message}` }] };
}

function tool(name, description, schema, handler) {
  server.tool(name, description, schema, async (args) => {
    try {
      return await handler(args);
    } catch (error) {
      return fail(error);
    }
  });
}

function taskText(node, verb = '下一步') {
  const deps = node.dependencies.length ? node.dependencies.join(', ') : '无';
  const criteria = Array.isArray(node.acceptanceCriteria) && node.acceptanceCriteria.length
    ? `\n验收标准:\n${node.acceptanceCriteria.map((item) => `- ${item}`).join('\n')}`
    : '';
  const verification = node.verification?.command
    ? `\n建议验证: ${node.verification.command}${node.verification.expected ? `（预期: ${node.verification.expected}）` : ''}`
    : '';
  return `📌 ${verb}: [${node.id}] ${node.icon} ${node.title}\n描述: ${node.description}\n依赖: ${deps}${criteria}${verification}`;
}

tool('load_project', '加载并校验工程图 JSON 文件，返回项目概览', {
  file_path: z.string().describe('JSON 文件的绝对路径'),
}, async ({ file_path }) => {
  const project = store.loadFile(file_path);
  const stats = getStats(project);
  const workspace = project.workspace || path.dirname(store.filePath);
  return ok(`已加载: ${project.name}\n工作目录: ${workspace}\n总节点: ${stats.total} | 完成: ${stats.done} | 进行中: ${stats.progress} | 阻塞: ${stats.blocked} | 失败: ${stats.failed} | 待执行: ${stats.pending}\n进度: ${stats.pct}%`);
});

tool('get_execution_protocol', '返回与 Agent/模型无关的 ProjectFlow 完整执行协议；没有专用 Skill 时先调用', {}, async () => {
  return ok(EXECUTION_PROTOCOL);
});

tool('validate_project', '校验当前工程图的结构、依赖引用与循环依赖', {}, async () => {
  const project = store.read();
  return ok(`✅ ${project.name} 校验通过，共 ${project.nodes.length} 个节点`);
});

tool('next_task', '返回下一个依赖均已完成的 pending 节点，但不修改状态', {}, async () => {
  const project = store.read();
  const ready = getReadyNodes(project);
  if (ready.length) return ok(taskText(ready[0]));
  const stats = getStats(project);
  if (stats.done === stats.total) return ok('🎉 所有节点已完成！');
  if (stats.progress) return ok(`⏳ 当前有 ${stats.progress} 个节点正在执行，没有新的可执行节点。`);
  if (stats.failed || stats.blocked) return ok(`⚠️ 流程已阻塞。失败: ${stats.failed}，人工阻塞: ${stats.blocked}，待执行: ${stats.pending}。请处理失败/阻塞节点后重试。`);
  return ok(`⏳ 没有可执行节点，仍有 ${stats.pending} 个待执行节点。请检查依赖状态。`);
});

tool('claim_task', '原子领取下一个可执行节点并标记为 progress，适合多 Agent', {}, async () => {
  const { node } = store.claim();
  return ok(taskText(node, '已领取'));
});

tool('start_task', '校验依赖后，将指定 pending 节点标记为 progress', {
  id: z.string().describe('节点 ID'),
}, async ({ id }) => {
  const { node } = store.start(id);
  return ok(`▶ [${node.id}] ${node.title} → progress（第 ${node.attempts} 次尝试）`);
});

tool('done_task', '将 progress 节点标记为 done，可记录产出和验证证据', {
  id: z.string().describe('节点 ID'),
  summary: z.string().optional().describe('完成摘要'),
  outputs: z.array(z.string()).optional().describe('产出文件路径'),
  verification: z.string().optional().describe('验证命令及结果摘要'),
}, async ({ id, summary, outputs, verification }) => {
  const { project, node } = store.done(id, { summary, outputs, verification });
  const stats = getStats(project);
  return ok(`✅ [${node.id}] ${node.title} → done\n进度: ${stats.done}/${stats.total} (${stats.pct}%)`);
});

tool('fail_task', '将 progress 节点标记为 failed 并记录原因', {
  id: z.string().describe('节点 ID'),
  reason: z.string().min(1).describe('失败原因'),
}, async ({ id, reason }) => {
  const { node } = store.fail(id, reason);
  return ok(`❌ [${node.id}] ${node.title} → failed\n原因: ${reason}`);
});

tool('block_task', '将 pending 或 progress 节点标记为 blocked，表示需要人工介入', {
  id: z.string().describe('节点 ID'),
  reason: z.string().min(1).describe('阻塞原因'),
}, async ({ id, reason }) => {
  const { node } = store.block(id, reason);
  return ok(`⚠️ [${node.id}] ${node.title} → blocked\n原因: ${reason}`);
});

tool('skip_task', '显式跳过节点并标记为 done，供用户要求跳过时使用', {
  id: z.string().describe('节点 ID'),
  reason: z.string().optional().describe('跳过原因'),
}, async ({ id, reason }) => {
  const { project, node } = store.skip(id, reason);
  const stats = getStats(project);
  return ok(`⏭️ [${node.id}] ${node.title} 已跳过\n进度: ${stats.done}/${stats.total} (${stats.pct}%)`);
});

tool('reset_task', '将节点重置为 pending；存在已执行后续节点时需 cascade=true', {
  id: z.string().describe('节点 ID'),
  cascade: z.boolean().optional().default(false).describe('是否同时重置所有后续节点'),
}, async ({ id, cascade }) => {
  const { resetIds } = store.reset(id, cascade);
  return ok(`↩️ 已重置为 pending: ${resetIds.join(', ')}`);
});

tool('status', '返回项目整体进度、异常节点和可执行节点', {}, async () => {
  const project = store.read();
  const stats = getStats(project);
  const active = project.nodes.filter((node) => node.status === 'progress').map((node) => `  🔵 [${node.id}] ${node.title}`);
  const problems = project.nodes.filter((node) => ['blocked', 'failed'].includes(node.status)).map((node) => `  ${node.status === 'failed' ? '🔴' : '🟠'} [${node.id}] ${node.title}: ${node.failReason || node.blockReason || '未填写原因'}`);
  const ready = getReadyNodes(project).slice(0, 3).map((node) => `  ⏳ [${node.id}] ${node.title}`);
  const sections = [
    `📊 ${project.name}`,
    `完成: ${stats.done}/${stats.total} (${stats.pct}%)`,
    `进行中: ${stats.progress} | 待执行: ${stats.pending} | 阻塞: ${stats.blocked} | 失败: ${stats.failed}`,
  ];
  if (active.length) sections.push(`当前进行中:\n${active.join('\n')}`);
  if (problems.length) sections.push(`异常节点:\n${problems.join('\n')}`);
  if (ready.length) sections.push(`可执行:\n${ready.join('\n')}`);
  return ok(sections.join('\n'));
});

server.registerPrompt('execute-project', {
  title: 'Execute a ProjectFlow graph',
  description: 'Load and execute a ProjectFlow graph using the server-owned workflow protocol',
  argsSchema: {
    file_path: z.string().describe('工程图 JSON 的绝对路径'),
    mode: z.enum(['automatic', 'confirm']).optional().describe('automatic 连续执行；confirm 加载后确认一次'),
  },
}, async ({ file_path, mode }) => ({
  messages: [{
    role: 'user',
    content: { type: 'text', text: buildExecutePrompt(file_path, mode || 'automatic') },
  }],
}));

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('ProjectFlow MCP Server v2.2.1 已启动');
  if (store.filePath) console.error(`项目文件: ${store.filePath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
