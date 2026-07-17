const fs = require('node:fs');
const path = require('node:path');
const { validateProject } = require('../projectflow-mcp/project-store.js');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const parse = (relative) => JSON.parse(read(relative));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const manifest = parse('gemini-extension.json');
const antigravityManifest = parse('plugin.json');
const antigravityMcp = parse('mcp_config.json');
const rootPackage = parse('package.json');
const mcpPackage = parse('projectflow-mcp/package.json');
assert(manifest.name === 'projectflow-dag-mcp', 'Gemini extension name must be projectflow-dag-mcp');
assert(antigravityManifest.name === 'projectflow-dag-mcp', 'Antigravity plugin name must be projectflow-dag-mcp');
assert(manifest.version === rootPackage.version, 'Root and extension versions differ');
assert(manifest.version === mcpPackage.version, 'MCP and extension versions differ');
assert(rootPackage.name === 'projectflow-dag-mcp', 'Root package name must match the public repository');
assert(rootPackage.license === 'MIT' && mcpPackage.license === 'MIT', 'Packages must declare the MIT license');
assert(read('LICENSE').includes('MIT License'), 'MIT LICENSE file is missing');
assert(fs.existsSync(path.join(root, '.github', 'workflows', 'ci.yml')), 'GitHub Actions CI workflow is missing');
assert(manifest.mcpServers?.projectflow, 'Gemini manifest is missing the MCP server');
assert(manifest.mcpServers.projectflow.args.includes('${extensionPath}${/}dist${/}projectflow-mcp.cjs'), 'Gemini manifest must use the portable bundled server path');
assert(antigravityMcp.mcpServers?.projectflow, 'Antigravity plugin is missing the MCP server');
assert(antigravityMcp.mcpServers.projectflow.args.includes('${extensionPath}${/}dist${/}projectflow-mcp.cjs'), 'Antigravity MCP config must use the portable bundled server path');

const bundle = path.join(root, 'dist', 'projectflow-mcp.cjs');
assert(fs.existsSync(bundle) && fs.statSync(bundle).size > 100000, 'Bundled MCP server is missing or unexpectedly small');

const protocol = read('projectflow-mcp/execution-protocol.js');
for (const required of ['claim_task', 'done_task', 'fail_task', 'block_task', 'skip_task', 'reset_task']) {
  assert(protocol.includes(required), `Execution protocol does not mention ${required}`);
}

const adapters = [
  'GEMINI.md',
  'skills/auto-execute/SKILL.md',
  'adapters/antigravity/auto-execute/SKILL.md',
  'adapters/codex/projectflow-execute/SKILL.md',
  'adapters/claude/CLAUDE.md',
  'adapters/copilot/projectflow.agent.md',
  'adapters/generic/PROJECTFLOW.md',
];
for (const adapter of adapters) {
  const content = read(adapter);
  assert(content.includes('get_execution_protocol'), `${adapter} does not delegate to the server-owned protocol`);
  assert(!/[A-Z]:\\Desktop\\ClaudeAboutAntigravity/i.test(content), `${adapter} contains a machine-specific path`);
}

assert(read('skills/auto-execute/SKILL.md') === read('adapters/antigravity/auto-execute/SKILL.md'), 'Packaged and standalone Antigravity skills differ');

for (const command of ['commands/projectflow/run.toml', 'commands/projectflow/status.toml']) {
  assert(read(command).includes('{{args}}'), `${command} does not accept a graph path argument`);
}

const promptMarkdown = read('projectflow-prompt-template.md');
const promptMatch = promptMarkdown.match(/## Prompt（直接复制使用）\s*\r?\n```[^\r\n]*\r?\n([\s\S]*?)\r?\n```/);
const html = read('index.html');
const embeddedMatch = html.match(/<script type="text\/plain" id="prompt-template-source">([\s\S]*?)<\/script>/);
assert(promptMatch, 'Could not extract the canonical prompt from projectflow-prompt-template.md');
assert(embeddedMatch, 'The web prompt builder is missing its embedded template');
const normalizePrompt = value => value.replace(/\r\n/g, '\n').trim();
assert(normalizePrompt(promptMatch[1]) === normalizePrompt(embeddedMatch[1]), 'The web prompt and Markdown prompt template differ');
for (const id of ['btn-create-prompt', 'btn-empty-create-prompt', 'prompt-project-name', 'prompt-workspace', 'prompt-requirement', 'btn-copy-filled-prompt']) {
  assert(html.includes(`id="${id}"`), `Prompt builder element is missing: ${id}`);
}

const tutorial = parse('examples/todo-tutorial.projectflow.json');
validateProject(tutorial);
assert(tutorial.schemaVersion === 2, 'Tutorial graph must use schema version 2');
assert(/^[A-Za-z]:[\\/]/.test(tutorial.workspace), 'Windows tutorial graph must use an absolute workspace path');
assert(tutorial.nodes.length >= 10, 'Tutorial graph is too small to demonstrate a real workflow');
assert(tutorial.nodes.every(node => Array.isArray(node.acceptanceCriteria) && node.acceptanceCriteria.length), 'Every tutorial node needs acceptance criteria');
assert(tutorial.nodes.every(node => node.verification?.command), 'Every tutorial node needs a verification command');

console.log(`ProjectFlow ${manifest.version} release layout is valid.`);
console.log(`Adapters: ${adapters.length}; bundled server: ${Math.round(fs.statSync(bundle).size / 1024)} KiB.`);
