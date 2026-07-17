const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

test('MCP server loads, claims and completes a project', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectflow-mcp-'));
  const file = path.join(dir, 'project.json');
  fs.writeFileSync(file, JSON.stringify({
    name: '集成测试',
    nodes: [{ id: '1', title: '测试任务', description: '运行集成测试', status: 'pending', icon: '🧪', dependencies: [] }],
  }), 'utf8');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(__dirname, 'server.js')],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'projectflow-test', version: '1.0.0' });
  t.after(async () => client.close());
  await client.connect(transport);

  const tools = await client.listTools();
  assert.ok(tools.tools.some((tool) => tool.name === 'claim_task'));
  assert.ok(tools.tools.some((tool) => tool.name === 'reset_task'));
  assert.ok(tools.tools.some((tool) => tool.name === 'get_execution_protocol'));

  const protocol = await client.callTool({ name: 'get_execution_protocol', arguments: {} });
  assert.match(protocol.content[0].text, /claim_task/);
  assert.match(protocol.content[0].text, /verification evidence/i);

  const prompts = await client.listPrompts();
  assert.ok(prompts.prompts.some((prompt) => prompt.name === 'execute-project'));
  const prompt = await client.getPrompt({
    name: 'execute-project',
    arguments: { file_path: file, mode: 'automatic' },
  });
  assert.match(prompt.messages[0].content.text, /Run continuously/);

  const loaded = await client.callTool({ name: 'load_project', arguments: { file_path: file } });
  assert.match(loaded.content[0].text, /已加载: 集成测试/);
  const claimed = await client.callTool({ name: 'claim_task', arguments: {} });
  assert.match(claimed.content[0].text, /已领取/);
  const completed = await client.callTool({
    name: 'done_task',
    arguments: { id: '1', summary: '集成测试完成', outputs: ['result.txt'], verification: 'exit code 0' },
  });
  assert.match(completed.content[0].text, /1\/1/);
  const status = await client.callTool({ name: 'status', arguments: {} });
  assert.match(status.content[0].text, /完成: 1\/1/);

  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.nodes[0].resultSummary, '集成测试完成');
  assert.equal(saved.nodes[0].verificationEvidence, 'exit code 0');
});
