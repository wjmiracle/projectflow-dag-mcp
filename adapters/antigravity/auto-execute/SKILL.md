---
name: auto-execute
description: "通过 ProjectFlow MCP 自动执行、恢复、跳过或重做工程图任务。用户提供 ProjectFlow JSON、要求按工程图执行或查看工程图状态时使用。"
risk: safe
source: projectflow
version: 2.2.1
tags: [automation, project-flow, mcp, agent-loop]
---

# ProjectFlow 自动执行适配器

本 Skill 只负责触发和适配。ProjectFlow MCP 返回的执行协议是唯一权威来源。

1. 首次执行时调用 `projectflow/get_execution_protocol` 并严格遵守返回内容。
2. 调用 `load_project` 加载用户给出的绝对路径，再调用 `status`。
3. 用户已说“开始、全自动、继续、不要停”时直接进入自动模式；否则只确认一次。
4. 自动执行使用 `claim_task`，不要用 `next_task` 后自行抢占。
5. 真实执行任务并验证，通过后用 `done_task` 写入摘要、产出路径和验证证据。
6. 失败、人工阻塞、跳过和重做分别使用 `fail_task`、`block_task`、`skip_task`、`reset_task`。

不要直接编辑已加载的工程图 JSON，也不要在验证失败时标记完成。

如果 MCP 暂时不可用，停止执行并报告连接问题；不要退化成不受状态机保护的文件替换流程。
