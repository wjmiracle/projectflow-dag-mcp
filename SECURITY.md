# Security policy

## Supported versions

Security fixes are provided for the latest released version of ProjectFlow DAG MCP.

## Reporting a vulnerability

Do not publish credentials, private project graphs, local paths, or exploit details in a public issue. Use GitHub's private vulnerability reporting for this repository when available. If that feature is unavailable, open an issue that contains no sensitive details and asks the maintainer for a private contact channel.

Include the affected version, client/agent, operating system, impact, and minimal reproduction steps.

## Local execution boundary

ProjectFlow runs a local stdio MCP server. The MCP tools update graph JSON files, while the connected coding agent may also read and write workspace files and execute commands under the client's permission policy.

- Review untrusted project graphs before execution.
- Keep the graph inside the intended workspace when possible.
- Grant only the file, command, and `mcp(projectflow/*)` permissions required for the project.
- Do not store API keys, passwords, tokens, or private keys in graph JSON files.
- Treat automatic/always-proceed modes as trusted-workspace features.

The static web UI does not itself execute local commands and a GitHub Pages deployment does not provide a remote MCP server.
