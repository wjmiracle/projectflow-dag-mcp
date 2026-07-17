# ProjectFlow MCP Server 2.2.1

ProjectFlow 的模型无关执行核心。它负责工程图校验、依赖选择、原子任务领取、状态转换、并发锁、原子写回和执行协议分发；任务本身仍由连接它的 Agent 执行。

## 开发

```powershell
git clone https://github.com/wjmiracle/projectflow-dag-mcp.git
cd projectflow-dag-mcp/projectflow-mcp
npm install
npm run check
npm test
npm run build
```

构建产物是 `..\dist\projectflow-mcp.cjs`，运行时只要求 Node.js 20 或更高版本。

## 状态机

```text
pending → progress → done
                   → failed
pending/progress → blocked
pending → skipped
failed/blocked/skipped/done → reset_task → pending
```

`claim_task` 使用文件锁和状态重读来避免多个 MCP 进程领取同一任务。状态更新通过同目录临时文件替换，减少 JSON 半写入风险。

## Tools

| Tool | 输入 | 功能 |
|---|---|---|
| `get_execution_protocol` | `mode?` | 返回服务器维护的完整 Agent 执行协议 |
| `load_project` | `file_path` | 加载并完整校验工程图 |
| `validate_project` | 无 | 重新校验当前工程图 |
| `status` | 无 | 返回进度、异常和可执行节点 |
| `next_task` | 无 | 预览下一可执行节点，不改变状态 |
| `claim_task` | 无 | 原子领取下一节点并改为 `progress` |
| `start_task` | `id` | 开始指定节点，兼容旧客户端 |
| `done_task` | `id, summary?, outputs?, verification?` | 保存结果与证据并完成节点 |
| `fail_task` | `id, reason` | 标记失败并记录原因 |
| `block_task` | `id, reason` | 标记外部阻塞 |
| `skip_task` | `id, reason?` | 显式跳过并记录原因 |
| `reset_task` | `id, cascade?` | 重置节点，可级联重置后续节点 |

MCP prompt `execute-project` 接收 `file_path` 和 `mode`，适合支持 prompts 的客户端。只支持 tools 的客户端调用 `get_execution_protocol` 即可。

## 安全边界

- 加载时检查重复 ID、缺失/重复依赖、自依赖、非法状态和循环依赖。
- 只有校验成功后才切换当前工程图。
- 所有状态转换由状态机检查；跳过和重做必须调用专用 tool。
- 完成记录支持摘要、产出路径和验证证据，但 Server 不会代替 Agent 判断业务代码是否真的正确。
- 这是本地 `stdio` Server；远程部署需要另外实现认证、授权、租户隔离和网络传输。
