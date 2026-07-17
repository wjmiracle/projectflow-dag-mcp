# ProjectFlow agent adapters

The MCP server owns the execution protocol. Adapters only teach a client when to request that protocol and how to start.

| Client | Adapter artifact | Installation target |
|--------|------------------|---------------------|
| Antigravity | `antigravity/auto-execute/SKILL.md` | Antigravity skills directory |
| Gemini CLI | root `gemini-extension.json`, `GEMINI.md`, `commands/` | Install/link the repository as an extension |
| Codex | `codex/projectflow-execute/` | Copy to the Codex skills directory |
| Claude Code/local Claude client | `claude/CLAUDE.md` plus MCP config example | Project instructions and client MCP config |
| GitHub Copilot | `copilot/projectflow.agent.md` | `.github/agents/` in the target repository |
| Other MCP clients | `generic/PROJECTFLOW.md` | Client system/project instructions |

Do not copy the full protocol into adapters. Update `projectflow-mcp/execution-protocol.js`, rebuild `dist/projectflow-mcp.cjs`, and keep adapters thin.
