const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

test('bundled distribution starts without node_modules resolution', async (t) => {
  const bundle = path.resolve(__dirname, '..', 'dist', 'projectflow-mcp.cjs');
  const transport = new StdioClientTransport({ command: process.execPath, args: [bundle], stderr: 'pipe' });
  const client = new Client({ name: 'projectflow-bundle-test', version: '1.0.0' });
  t.after(async () => client.close());
  await client.connect(transport);
  const tools = await client.listTools();
  assert.ok(tools.tools.some((tool) => tool.name === 'get_execution_protocol'));
  const prompts = await client.listPrompts();
  assert.ok(prompts.prompts.some((prompt) => prompt.name === 'execute-project'));
});
