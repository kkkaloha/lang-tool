# lang-admin-agent

本仓库是一个**可独立运行**的 Human-in-the-loop Agent 项目，用于多语言文案在 Language 平台上的提取、反查与批量更新。

## Agent 是什么

不是单次 Prompt，而是可被 Cursor（或 `npm run agent` + Cursor SDK）按 **Skill** 调用的多步工作流：

```text
extract_req → reverse_lookup | query_node → dry-run → confirm → update_csv
```

- **Router**：`.cursor/skills/language-admin/SKILL.md` 按用户意图加载子 skill
- **Tools**：`scripts/` 下 Node CLI、Language Admin HTTP API；`services/llm-extract/` LLM 文案提取
- **State**：`workspace/${REQ_DIR}/`（文件态，非对话 memory）
- **Guardrails**：禁止编造 key/id；生产写入必须 `--confirm`

## 入口

| 资源 | 路径 |
|------|------|
| 总路由 Skill | [.cursor/skills/language-admin/SKILL.md](./.cursor/skills/language-admin/SKILL.md) |
| 解析 | [extract_req/SKILL.md](./.cursor/skills/language-admin/extract_req/SKILL.md) |
| 反查 | [reverse_lookup/SKILL.md](./.cursor/skills/language-admin/reverse_lookup/SKILL.md) |
| 查询 | [query_node/SKILL.md](./.cursor/skills/language-admin/query_node/SKILL.md) |
| 全树导出 | [language_tree_full/SKILL.md](./.cursor/skills/language-admin/language_tree_full/SKILL.md) |
| 写回 | [update_csv/SKILL.md](./.cursor/skills/language-admin/update_csv/SKILL.md) |
| 对话示例 | [examples/README.md](./examples/README.md) |
| SDK 启动器 | [bin/run.mjs](./bin/run.mjs) |
| LLM 提取 | [services/llm-extract/](./services/llm-extract/) |

## 运行方式

### 在 Cursor IDE 中（推荐）

1. 用 Cursor 打开本仓库根目录
2. 配置 `LANG_USER_TOKEN`（见主 skill「获取 X-USER-TOKEN」）
3. 在对话发送最小 Prompt（见下）

### 命令行（Cursor SDK）

```bash
npm install
export CURSOR_API_KEY="cursor_..."
export LANG_USER_TOKEN="..."
npm run agent -- "/language-admin 目标：编排 REQ_DIR: demo 输入：./references/需求文档参考1.csv"
```

## 最小 Prompt

```text
/language-admin
目标：<提取 / 反查 / 更新 / 编排>
REQ_DIR: <目录名>
输入：<需求 CSV 或宽表路径>
边界：<仅 dry-run | 允许创建节点>
```

## 环境变量

| 变量 | 必填 | 说明 |
|------|------|------|
| `LANG_USER_TOKEN` | 调 API 时 | Language Admin `X-USER-TOKEN` |
| `LANG_PROJECT_ID` | 否 | 默认 `f7536a2814f898fd` |
| `CURSOR_API_KEY` | `npm run agent` | Cursor SDK API Key |
| `LLM_PROVIDER` | `npm run llm-extract` | `ollama`（默认）或 `openai` |
| `OLLAMA_MODEL` | Ollama 提取 | 默认 `qwen2.5:7b` |
| `OPENAI_API_KEY` | OpenAI 提取 | 云端 API Key |

详见 [.env.example](./.env.example)。
