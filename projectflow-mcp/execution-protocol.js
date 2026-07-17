const PROTOCOL_VERSION = '1.0';

const SERVER_INSTRUCTIONS = [
  'ProjectFlow coordinates validated DAG tasks for coding agents.',
  'Before executing a project, call get_execution_protocol unless your client adapter already supplied the protocol.',
  'Use claim_task for execution; use next_task only for preview.',
  'Never mark a task done without verification evidence.',
  'Do not edit the project graph JSON directly while MCP is managing it.',
].join(' ');

const EXECUTION_PROTOCOL = `# ProjectFlow execution protocol v${PROTOCOL_VERSION}

Follow this protocol whenever the user asks to run a ProjectFlow graph.

1. Call load_project with the absolute graph path, then call status.
2. If the user asked for automatic execution, do not request confirmation again. Otherwise show the overview and wait once.
3. Call claim_task to atomically select and start work. Use next_task only when the user asks to preview.
4. Work inside the workspace returned by load_project. Treat the claimed title, description, acceptance criteria and suggested verification as the task contract.
5. Inspect only the files needed for the current node. Do not edit the graph JSON directly.
6. Execute the task, then verify it. Prefer the node's verification command; otherwise choose a proportionate build, test, lint, syntax or artifact check.
7. If verification fails, diagnose, repair and rerun it up to three times. Never call done_task while verification is failing.
8. On success call done_task with a concise summary, every material output path, and the verification command/result.
9. After success immediately claim the next task in automatic mode. Stop only when all nodes are done, the user pauses, or work needs external input.
10. After three failed repair attempts call fail_task with the useful error summary. For accounts, payment, credentials, approvals or unavailable assets call block_task with concrete user actions.
11. Call skip_task only after an explicit user request. Call reset_task for rework; use cascade only after explaining which downstream nodes will reset.
12. Treat MCP transition errors as authoritative. Refresh status and recover instead of bypassing the state machine.

The graph state is a coordination record, not proof by itself. Completion requires real project artifacts and verification evidence.`;

function buildExecutePrompt(filePath, mode = 'automatic') {
  const behavior = mode === 'automatic'
    ? 'Run continuously without asking whether to continue after each node.'
    : 'Load the project, show its status, and wait once for confirmation before claiming work.';
  return `${EXECUTION_PROTOCOL}\n\nProject graph: ${filePath}\nMode: ${mode}\n${behavior}`;
}

module.exports = { PROTOCOL_VERSION, SERVER_INSTRUCTIONS, EXECUTION_PROTOCOL, buildExecutePrompt };
