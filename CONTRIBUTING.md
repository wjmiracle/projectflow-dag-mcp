# Contributing

Thanks for improving ProjectFlow DAG MCP.

## Development setup

Requires Node.js 20 or newer.

```bash
git clone https://github.com/wjmiracle/projectflow-dag-mcp.git
cd projectflow-dag-mcp
npm --prefix projectflow-mcp ci
npm run build
npm test
```

## Change guidelines

- Add or update tests for MCP state-machine and persistence changes.
- Keep platform adapters thin; the server-owned protocol in `projectflow-mcp/execution-protocol.js` is the source of truth.
- Keep the embedded web prompt synchronized with `projectflow-prompt-template.md`; release validation enforces this.
- Do not edit `dist/projectflow-mcp.cjs` directly. Run `npm run build`.
- Do not commit local project graphs containing private paths, credentials, or customer data.
- Preserve backward-compatible graph fields unless the change is documented as breaking.

Before opening a pull request:

```bash
npm run check
npm test
npm --prefix projectflow-mcp audit --audit-level=high
```

Describe the user-visible change, verification performed, and any compatibility impact.
