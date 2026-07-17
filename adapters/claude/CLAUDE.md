# ProjectFlow

When asked to execute or resume a ProjectFlow graph, use the configured `projectflow` MCP server.

1. Request `get_execution_protocol` and follow it as the authoritative workflow.
2. Use the MCP `execute-project` prompt when the client exposes MCP prompts.
3. Never edit the active graph JSON directly or mark unverified work complete.
4. Stop with a clear connection error if the MCP server is unavailable.

This file is only a Claude adapter; workflow behavior belongs to the MCP server.
