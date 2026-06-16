---
name: language-admin-extract-req
description: 将需求 CSV 解析为对齐 9 语种模板的行，保留 source 可追溯、parse_summary 与非文案行明细。适用于解析或提取需求文档、生成宽表、LLM 两阶段提取、--doc2、多行单元格对齐。
---

# `/language-admin/extract_req`

**触发**：提取/解析需求文档、生成宽表、`--doc2`、`parse_summary`。

**必须**：`REQ_DIR` + 产物进 `workspace/${REQ_DIR}/`（与总 skill **`/language-admin`** 一致：无特殊说明时，**所有 CSV 与任务脚本**均须在 `workspace/` 下选用或新建子目录，**禁止**默认写到组件目录、仓库根或 `/tmp`）；默认只解析不更新线上；输出宽表 + `parse_summary`（含列映射与统计）+ 非文案行明细 CSV；无 key 行保留且 `align_note`，不合并续行；`source` 含文档|文件|行号（拆多条时 `#i`）。**改解析逻辑**：复制 `parse-requirement-docs-to-template.js` 到 **`workspace/${REQ_DIR}/tools/`** 再改，勿改仓库内原文件。

## 英文（en-US）列选取规则（需求表常见「多轮英文」）

表头可能同时存在 **EN draft / EN SEO / Proofreading / 终稿** 等多列。**必须**按表头文字动态识别，**禁止**写死「第几列」而不看表头（导出 CSV 首列空单元格会导致与 Excel 列号肉眼不一致）。

**优先级（高 → 低）**：

1. **表头含「终稿」** 的列（常见为 Excel **J** 列，如 `EN Proofreading@CW-终稿`）— **最优先**；同一表多列含「终稿」时，按列索引 **从左到右** 依次尝试，取首个非空。
2. **表头含 Proofreading（英文校对）且不含「终稿」** 的列 — 作为终稿为空时的次优先（不依赖具体人名、不写死某一列）。

取值时对单元格 **`trim()`**；终稿列为空再依次回退。`align_note` 中注明采用的是终稿还是回退优先级

## 中文（zh-CN）

**表头含「润色」** 的列优先于 **「初稿」** 列；均按表头匹配索引，避免与数据行首列空错位。

## 命令示例（仓库根目录）

### 方式 A：LLM 提取（推荐，非标/复杂表头）

两阶段：**列识别** → **逐行标准化**。支持本地 Ollama 或 OpenAI 兼容 API。

```bash
# 1. 启动 Ollama 并拉取模型（首次）
ollama pull qwen2.5:7b

# 2. 提取
export LLM_PROVIDER=ollama
REQ_DIR="需求文档_2026_04_xxx"
npm run llm-extract -- \
  --input "./references/需求文档参考1.csv" \
  --req-dir "${REQ_DIR}" \
  --write-csv
```

产物：`workspace/${REQ_DIR}/<文件名>-llm-extraction.csv` + `.json` + `.parse_summary.json`。

云端模型示例：

```bash
export LLM_PROVIDER=openai
export OPENAI_API_KEY="sk-..."
npm run llm-extract -- --input "./foo.csv" --req-dir demo --write-csv
```

详见 [`services/llm-extract/README.md`](../../../services/llm-extract/README.md)。

### 方式 B：规则脚本（固定格式需求表）

适用于已对齐 `references/` 样例格式的表，**不依赖 LLM**：

```bash
# 三份输入
REQ_DIR="需求文档_2026_04_xxx"
node scripts/parse-requirement-docs-to-template.js \
  --go "./path/to/1.csv" --ace "./path/to/2.csv" --meeting "./path/to/3.csv" \
  --out "./workspace/${REQ_DIR}/out.csv"

# 仅第二份（--doc2）
node scripts/parse-requirement-docs-to-template.js \
  --doc2 --ace "./path/to/2.csv" \
  --out "./workspace/${REQ_DIR}/out.csv"
```

## 项目内已落地的定制示例

云台 Flow 集合页 **`collections.gimbals.Principle.item_*`** 六条提取（含上述 en-US 规则、保留已有 `id`）：

```bash
node "workspace/Flow集合页更新/tools/extract-principle-items.js"
```

列映射与 9 语种等细节以 `references/` 样例与 `parse-requirement-docs-to-template.js` 为准；跨步编排见 **`/language-admin`**。
