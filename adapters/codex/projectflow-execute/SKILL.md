---
name: projectflow-execute
description: Execute, resume, inspect, skip, or redo ProjectFlow DAG projects through the projectflow MCP server. Use when the user supplies a ProjectFlow JSON graph, asks to run work by dependency order, wants cross-session progress recovery, or requests ProjectFlow status changes.
---

# Execute ProjectFlow projects

Use the MCP server as the source of truth. Keep this adapter independent of any particular model.

1. Call `projectflow/get_execution_protocol` before the first execution in a task and follow its returned protocol.
2. Load the absolute graph path with `load_project`, then inspect `status`.
3. Use `claim_task` for work. Use `next_task` only for a read-only preview.
4. Perform the claimed task in the returned workspace and verify real artifacts.
5. Call `done_task` only with a summary, output paths, and verification evidence.
6. Use the dedicated fail, block, skip, and reset tools; never bypass MCP by editing the graph JSON.

If the MCP server is unavailable, stop and report the connection problem. Do not silently fall back to unvalidated direct JSON manipulation.
