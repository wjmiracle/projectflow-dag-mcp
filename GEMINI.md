# ProjectFlow adapter

Use the `projectflow` MCP server when the user asks to run, resume, inspect, skip or redo a ProjectFlow JSON graph.

- Call `get_execution_protocol` before the first execution in a session and follow the returned server-owned protocol.
- Prefer the MCP `execute-project` prompt or the `/projectflow:run` command when available.
- Treat MCP validation and state-transition errors as authoritative.
- Do not edit a loaded graph JSON directly.
- Do not claim ProjectFlow itself proves task completion; produce real artifacts and verification evidence.

Keep this adapter thin. The MCP protocol is the source of truth.
