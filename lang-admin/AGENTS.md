# Lang-admin Agent

本仓库是一个 **Human-in-the-loop 的 Agent 工具链**，用于多语言文案在 Language 平台上的提取、反查与批量更新。

## Agent 是什么

不是单次 Prompt，而是可被 Cursor / Claude 等 Agent 按 **Skill** 调用的多步工作流：

```text
extract_req → reverse_lookup | query_node → dry-run → confirm → update_csv
```

- **Router**：`SKILL.md` 按用户意图加载子 skill
- **Tools**：`scripts/` 下 Node CLI、Language Admin API
- **State**：`public/locales/language-admin/${REQ_DIR}/`（文件态，非对话 memory）
- **Guardrails**：禁止编造 key/id；生产写入必须 `--confirm`

## 入口

| 资源 | 路径 |
|------|------|
| 总路由 Skill | [SKILL.md](./SKILL.md) |
| 解析 | [extract_req/SKILL.md](./extract_req/SKILL.md) |
| 反查 | [reverse_lookup/SKILL.md](./reverse_lookup/SKILL.md) |
| 查询 | [query_node/SKILL.md](./query_node/SKILL.md) |
| 写回 | [update_csv/SKILL.md](./update_csv/SKILL.md) |
| 对话示例 | [examples/README.md](./examples/README.md) |

## 最小 Prompt

```text
/language-admin
目标：<提取 / 反查 / 更新 / 编排>
REQ_DIR: <目录名>
输入：<需求 CSV 或宽表路径>
边界：<仅 dry-run | 允许创建节点>
```

## 子服务（扩展）

| 服务 | 技术 | 职责 |
|------|------|------|
| `agent-python/` | Python + Ollama | CSV 两阶段 LLM 抽取 |
| `backend-java/` | Spring Boot 3 | 前端 API，调 Python Agent |
| RAG MVP | text2vec + Milvus + Ollama | 语义反查（本地验证） |

## 面试讲述

见 [面经/AI应用开发/Lang-admin-Agent项目讲述.md](../面经/AI应用开发/Lang-admin-Agent项目讲述.md)
