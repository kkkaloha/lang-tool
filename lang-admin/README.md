# lang-admin

> **独立 Agent 项目已迁移至 [`../lang-admin-agent`](../lang-admin-agent)**，可直接用 Cursor 打开或 `npm run agent` 运行。本目录保留历史实现与后端扩展。

Language Admin 文案平台 **Agent 工具链**：把「文案提取 → 反查 key → 缺节点创建 → CSV 批量更新」脚本化，封装为可被 Cursor Agent 按 Skill 调用的 **Human-in-the-loop 工作流**。

> **Agent 入口**：[AGENTS.md](./AGENTS.md) · **面试讲述**：[面经/AI应用开发/Lang-admin-Agent项目讲述.md](../面经/AI应用开发/Lang-admin-Agent项目讲述.md)  
> 技术方案：[飞书 Wiki](https://tayas9zuy4x.feishu.cn/wiki/BEiewgUS6idNQXkL3ylcO4IdnSC) · [docs/tech-design.md](./docs/tech-design.md)

## 解决什么问题

| 痛点 | lang-admin 做法 |
|------|----------------|
| 业务 Excel 不规范，手工对齐 9 语种列耗时 | `extract_req`：字段映射 → 标准宽表 + `parse_summary` |
| 不知道文案对应哪个 key | `reverse_lookup` / `query_node`：反查点分 key |
| 平台按单节点操作，跨页面批量更新麻烦 | `language_tree_full` 导出全树 + `update_csv` CLI |
| 直接改生产词条有风险 | **dry-run → confirm**；缺 key 自动创建并回填 `id` |

**标准流水线（可裁剪）**：`extract_req` → `reverse_lookup` / `query_node` → `update_csv`

## 目录结构

```
lang-admin/
├── SKILL.md                 # Agent 总路由 skill
├── extract_req/             # 需求表 → 9 语种宽表
├── query_node/              # 按 path / keyPrefix 查节点
├── language_tree_full/      # 导出全量 entry 叶子树
├── reverse_lookup/          # 无 key 时文案反查
├── update_csv/              # CSV 校验 + dry-run/confirm 写入
├── scripts/                 # Language Admin API CLI 脚本
├── assets/                  # language-update-template.csv
├── examples/                # 对话示例
├── references/              # 需求文档参考样例
├── docs/                    # 技术文档
├── backend-java/            # Spring Boot API（对接 Python Agent）
├── agent-python/            # LLM 抽取 / 反查 Agent
├── backend/                 # Node 备用后端
└── prompts/                 # Prompt 模板
```

## 快速开始

### 1. 配置 Token

```bash
export LANG_USER_TOKEN="<从 language.insta360.cn 开发者工具 Network 复制 X-USER-TOKEN>"
export LANG_PROJECT_ID="f7536a2814f898fd"   # 默认商城文案项目，可覆盖
```

### 2. 常用 CLI（仓库根目录执行）

```bash
# 导出全量 entry 树（供反查）
node scripts/lang-admin-dump-language-tree.js --output ./out/language_tree_full.csv

# 按 CSV 更新（先 dry-run，再 confirm）
node scripts/lang-update-from-csv.js --files "./your-update.csv"
node scripts/lang-update-from-csv.js --files "./your-update.csv" --confirm
```

### 3. 后端服务（Language-Tool 扩展）

```bash
# Python Agent
cd agent-python && pip install -r requirements.txt && python server.py

# Java API
cd backend-java && chmod +x mvnw && ./mvnw spring-boot:run
```

## 子 Skill 对照

| 路径 | 职责 |
|------|------|
| `extract_req/` | 需求表 → 9 语种宽表、`parse_summary`、非文案行明细 |
| `query_node/` | 查节点与文案（接口查询） |
| `language_tree_full/` | 导出 `language_tree_full.csv`，供离线反查 |
| `reverse_lookup/` | 无 key 时九语种 JSON 反查 key，含冲突处理 |
| `update_csv/` | 宽表校验、id 空则创建并回填、dry-run / confirm |

## 设计原则（摘要）

- **SOP → 可执行 skill**：流程固定，减少非技术文案整理时间
- **按需加载子路由**：每个 skill ≤500 行，控制上下文
- **反幻觉**：回填 `id`、反查 `key` 禁止 LLM 编造，写入走 API 脚本
- **Human-in-the-loop**：高风险环节（confirm 写入）需人工确认

## 落地效果

使用 skills 全流程 **<10min**；手工流程 **2h+**（以首次 commit 时间为衡量）。
