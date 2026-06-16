# lang-admin-agent

Language Admin 文案平台的**可独立运行 Agent 项目**：把「文案提取 → 反查 key → 缺节点创建 → CSV 批量更新」封装为 Cursor Agent 可调用的 Human-in-the-loop 工作流。

## 目录结构

```
lang-admin-agent/
├── AGENTS.md                          # Agent 总入口（Cursor 自动加载）
├── .cursor/skills/language-admin/     # Skill 路由与子 skill
├── scripts/                           # Language Admin API CLI
├── assets/                            # CSV 模板
├── references/                        # 需求文档样例
├── workspace/                         # 任务产物（CSV、tools/、报告）
├── locales/                           # 可选：九语种 flat JSON（反查用）
├── bin/run.mjs                        # Cursor SDK 启动器
├── services/llm-extract/              # LLM 两阶段 CSV 提取（Ollama / OpenAI）
└── examples/                          # 对话示例
```

## 快速开始

### 1. 安装依赖

```bash
cd lang-admin-agent
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env，填入 LANG_USER_TOKEN 与 CURSOR_API_KEY
export $(grep -v '^#' .env | xargs)
```

`LANG_USER_TOKEN` 获取方式：登录 [language.insta360.cn](https://language.insta360.cn/workplace/overview?node_id=371737) → 开发者工具 Network → 复制含 `language-admin` 请求的 `X-USER-TOKEN`。

### 3. 在 Cursor 中使用（推荐）

用 Cursor 打开本目录，在对话中发送：

```text
/language-admin
目标：<提取 / 反查 / 更新 / 编排>
REQ_DIR: <目录名>
输入：<需求 CSV 或宽表路径>
边界：<仅 dry-run | 允许创建节点>
```

Agent 会按 `AGENTS.md` 路由到对应子 skill，并在 `workspace/${REQ_DIR}/` 下产出文件。

### 4. 命令行运行 Agent（Cursor SDK）

```bash
npm run agent -- "目标：导出全树，REQ_DIR: snapshot"
```

### 5. LLM 文案提取（非标需求表）

```bash
# 本地 Ollama
ollama pull qwen2.5:7b
export LLM_PROVIDER=ollama

npm run llm-extract -- \
  --input ./references/需求文档参考1.csv \
  --req-dir demo \
  --write-csv
# → workspace/demo/*-llm-extraction.csv

# 云端 OpenAI 兼容 API
export LLM_PROVIDER=openai
export OPENAI_API_KEY="sk-..."
npm run llm-extract -- --input ./foo.csv --req-dir demo --write-csv
```

### 6. 直接调用 CLI 脚本

```bash
# 导出全量 entry 树（供反查）
npm run dump-tree -- --output ./workspace/language_tree_full.csv

# 解析需求 CSV → 宽表
npm run parse-req -- --doc2 --ace "./references/需求文档参考2.csv" \
  --out "./workspace/demo/out.csv"

# 按 CSV 更新（先 dry-run，再 confirm）
npm run update-csv -- --files "./workspace/demo/update.csv"
npm run update-csv -- --files "./workspace/demo/update.csv" --confirm
```

## 标准流水线

```text
extract_req → reverse_lookup | query_node → dry-run → confirm → update_csv
```

| 子 skill | 路径 |
|----------|------|
| 解析需求 | `.cursor/skills/language-admin/extract_req/` |
| 反查 key | `.cursor/skills/language-admin/reverse_lookup/` |
| 查询节点 | `.cursor/skills/language-admin/query_node/` |
| 导出全树 | `.cursor/skills/language-admin/language_tree_full/` |
| CSV 写回 | `.cursor/skills/language-admin/update_csv/` |

## 设计原则

- **SOP → 可执行 skill**：流程固定，减少手工整理时间
- **反幻觉**：`id` / `key` 禁止 LLM 编造，写入走 API 脚本
- **Human-in-the-loop**：生产写入必须 `--confirm`
- **产物隔离**：单次需求脚本与 CSV 落在 `workspace/${REQ_DIR}/`，不污染 skill 源码
