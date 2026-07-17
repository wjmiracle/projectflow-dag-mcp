# Generic MCP client instructions

Connect the bundled `dist/projectflow-mcp.cjs` server over stdio with Node.js 20 or newer.

When a user supplies a ProjectFlow JSON graph:

1. Call `get_execution_protocol`.
2. Follow the returned protocol rather than instructions copied into this file.
3. Use the `execute-project` MCP prompt if the client supports prompts.
4. Treat MCP errors as authoritative and never edit the active graph directly.

Required client capabilities for execution are MCP tools, filesystem access, file editing and command execution. Clients with read-only tools can still use `load_project`, `validate_project`, `status` and `next_task` for monitoring.
