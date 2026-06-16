---
name: language-admin-update-csv
description: 按 language-update-template.csv 校验 CSV；每行 key 必填；id 为空时经 Language Admin POST /nodes 创建 path 与 entry，再 PUT 批量写入语种，并由 lang-update-from-csv.js 回填 id。适用于更新文案、lang-update-from-csv、dry-run、confirm。未登录时引导打开 language.insta360.cn 工作台概览（node_id=371737）获取 X-USER-TOKEN。
---

# Language Admin Update CSV

## 用户话术 → 行为（强制）

- 当用户表述为 **「更新 `xxx.csv`」**、**「/update_csv 更新 …」**、**「把这份 CSV 同步到 language」** 等，且语义是**对线上词条生效**时，**默认意图 = 调用 Language 文案平台写接口**，将宽表内容写入平台。
- **不是**仅指：只在本地改 CSV、只 dry-run——除非用户**明确**说只要「对比 / dry-run / 不写平台」。
- **Agent**：在 **`public/locales/language-admin/${REQ_DIR}/tools/`** 执行或扩展脚本；鉴权 **`LANG_USER_TOKEN`**（请求头 **`X-USER-TOKEN`**）；项目 **`LANG_PROJECT_ID`**（默认 `f7536a2814f898fd`）。**禁止**把真实 token、个人 JWT 写入 skill、README 或提交 Git。

## 平台前提

脚本与 **Language Admin** 交互：**`POST /projects/.../nodes`** 创建缺失的 `path` / `entry`，**`PUT /projects/.../nodes/batch/entries`** 写入各语种。

## Language Admin · 批量/单条写文案（平台约定）

与浏览器在 **language.insta360.cn** 上保存词条时的请求一致，**批量与单条为同一接口**：单条时 **`entries` 数组仅含 1 个元素**。

- **Method**：`PUT`
- **URL**（`{LANG_PROJECT_ID}` 默认同商城 `fetchLocale` 所用项目 id，可被 `LANG_PROJECT_ID` 覆盖）：

  `https://service-admin-c.insta360.cn/language-admin/projects/{LANG_PROJECT_ID}/nodes/batch/entries`

  可选环境变量 **`LANG_ADMIN_BASE`** 覆盖 host+前缀（默认 `https://service-admin-c.insta360.cn/language-admin`），路径仍为 **`/projects/{id}/nodes/batch/entries`**。

- **Headers（须与浏览器跨站一致）**：
  - `Content-Type: application/json; charset=utf-8`
  - `Accept: application/json`
  - `X-USER-TOKEN: <LANG_USER_TOKEN>`
  - `Origin: https://language.insta360.cn`
  - `Referer: https://language.insta360.cn/`

- **Body（JSON）**（示例字段以平台为准；`node_id` 对应宽表 **`id`** 列）：

```json
{
  "entries": [
    {
      "content": "<写入的新文案>",
      "language": "zh-CN",
      "node_id": 368259,
      "project_id": "f7536a2814f898fd",
      "unchecked": false,
      "originContent": "<当前线上原文案，可与 render 或保存前界面一致>"
    }
  ]
}
```

- **`entries`**：每条对应 **一个 node 的一种语言**；多语言多行同一 `node_id` 可放在**同一批** `entries` 数组中，或按服务端限制**分片**多次 `PUT`（脚本侧常用每批 20～50 条，以接口返回为准）。
- **宽表 `id` 列**：对应上述 **`node_id`**（整数）。**无 `node_id` 则无法通过本接口写该条**；新建节点须走 **`POST /nodes`** 等流程（本仓库由 **`lang-update-from-csv.js --confirm`** 串行处理，见下文）。
- **语种标签**：与平台一致，如 `zh-CN`、`en-US`；若 `${REQ_DIR}/tools/` 内脚本使用下划线列名（如 `zh_cn`），须在脚本中完成与 API `language` 的映射。

## CSV 与模板（更新前必须先校验）

对照模板：`.agents/skills/language-admin/assets/language-update-template.csv`（表头行）。

**表头**：CSV **必须包含**下列全部列（列名一致，建议顺序与模板相同）：

`id`, `key`, `zh-CN`, `en-US`, `zh-TW`, `de-DE`, `ja-JP`, `ko-KR`, `fr-FR`, `es-ES`, `it-IT`

- 若**缺少任一列**：停止 dry-run / confirm，**提醒用户**对照模板修正表头。
- **内容规则**：
  - **`key`**：每行 **非空**（trim 后不能为空）。
  - **语种列**：**允许为空**（该语种跳过不写）。
  - **`id`**：允许为空，语义见下节。

## `id` 列：更新 vs 新增与自动回填

| `id` 列  | 含义                                                                                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **非空** | 对应该叶子 **entry**，直接参与 **`PUT .../batch/entries`**。                                                                                                                       |
| **空**   | **新增词条**：Agent / 自动化脚本须 **`lang-update-from-csv.js --confirm`**，由脚本按 **`key`** 在树上 **自动**查找或 **`POST` 创建** 缺失的 `path` 与叶子 `entry`，得到 **`id`**。 |

### Agent 行为（与手工流程对齐）

- **有 `key`、无 `id`**：**不要**只提醒用户去手工点后台；应 **自动调用创建能力**（本仓库由 **`lang-update-from-csv.js`** 在 `--confirm` 时串行：`nodes/query` → 缺则 `POST /nodes` → 再批量更新文案）。
- **创建并更新成功后**：脚本默认 **把新 `id` 写回原 CSV**（UTF-8 BOM），实现 **回填**；用户可选 **`--noWriteBack`** 跳过写文件。
- **若树上已存在同名的 path/entry**（同父下同 `name`）：脚本 **复用已有节点 `id`**，不会重复创建。

**树根**：默认自商城文案根 **`--rootParentId 3839`**（与 `nodes/query` 常用根一致）；若 key 挂在**别的根**下，须显式传 **`--rootParentId`**，否则路径会对错。

## 执行顺序

1. **列校验**、**每行 `key` 非空**。
2. **`lang-update-from-csv.js`**（无参）：**dry-run**，仅打印将创建/更新的摘要，**不调 API**。
3. **`--confirm`**：对无 `id` 行 **自动创建** → 合并 **PUT** 批量写语种 → **回填 `id`** 到 CSV。

## 常用命令

```bash
node .agents/skills/language-admin/scripts/lang-update-from-csv.js \
  --files "./public/locales/language-admin/<REQ_DIR>/my-language-update.csv"
```

```bash
node .agents/skills/language-admin/scripts/lang-update-from-csv.js \
  --files "./public/locales/language-admin/<REQ_DIR>/my-language-update.csv" \
  --confirm
```

可选：

- **`--rootParentId <数字>`**：dotted `key` 第一段 path 的父节点（默认 **`3839`**）。
- **`--noWriteBack`**：`--confirm` 成功后 **不写回** CSV（仅调 API）。

**手工单步创建**（仅脚本无法覆盖的调试场景）：`lang-admin-create-node.js`（`path` / `entry`）。

## 前置条件

- `export LANG_USER_TOKEN="<X-USER-TOKEN>"`。**未登录**时提醒打开 <https://language.insta360.cn/workplace/overview?node_id=371737> 登录后取 **`X-USER-TOKEN`**（见主 skill）。

## 输出要求

- **dry-run**：`createdOrWouldCreate`（将新建 key）、`totalEntryOperations`（已有 `id` 的 PUT 条数）等。
- **confirm**：创建结果、`PUT` 结果；有新增时 stderr 提示 **`[writeBack]`** 路径。

## Skill 边界（强制）

- **执行某一次需求的更新时，不得修改** `.agents/skills/language-admin/` 下任意 **`SKILL.md`**（含本文件），也不得把「仅本次需求用到的逻辑」写进 skill。
- **需求相关**：分片大小、是否跳过与线上一致的单元格、从 key 反查 `node_id` 的辅助脚本等，放在 **`public/locales/language-admin/${REQ_DIR}/tools/`** 与 **`README-update-csv.md`**（若存在）。

## 默认产物路径（强制）

过程 CSV、报告、脚本均在 **`public/locales/language-admin/${REQ_DIR}/`**（及 **`tools/`**）。

## 宽表与流程原则

- **列**：以 **`language-update-template.csv`** 为准；**`key` 必填**；**`id` 空**时由 `--confirm` 创建并回填。
- **顺序**：先 **dry-run**（与 `render` 对比），再 **`PUT` batch entries**（或通过 `lang-update-from-csv.js --confirm` 统一执行）。
- **空单元格**：不把空字符串当作清空线上的指令（除非需求脚本明确支持）。

## 执行结束汇报（强制）

每次跑完与 **`/update_csv`** 相关的命令或脚本后，**Agent 必须在回复中向用户汇报**（若脚本已输出「执行摘要」块，可引用并补充）：

| 汇报项                       | 说明                                                                                                                                                                                                                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **是否调用 Language 写接口** | 仅 dry-run / 仅转表 → **未调用** `PUT …/nodes/batch/entries`；带 **`--confirm`** 且发出 `PUT` → **已调用**。                                                                                                                                                                                                     |
| **写入结果**                 | **成功**：全部批次 HTTP 2xx（及业务体无失败码，若脚本有校验）；**失败**：任一批非 2xx、网络异常、解析失败；**未写入**：未走 confirm、或 confirm 前置检查失败未发 `PUT`。                                                                                                                                         |
| **失败时须写清**             | **退出码**（建议：`0` 成功，`1` 运行时/HTTP 失败，`2` 前置条件不满足未写）；**原因归类**（至少一种）：缺 `LANG_USER_TOKEN`、CSV 无 `id` 列、**`id`/node_id 全空或非法**、**无可写 `entries`**（与线上一致或 CSV 全空）、**PUT 返回 4xx/5xx**、响应 `msg`/`code`（**脱敏**，勿贴 token）、**render 拉取失败**等。 |
| **产物路径**                 | dry-run 报告、**`last-run` 状态文件**（若 REQ_DIR 脚本写入）的路径。                                                                                                                                                                                                                                             |
| **成功时的行数口径**         | 脚本摘要中的 **「成功更新了 N 行」**：**N = 本次写入的 `entries` 条数**（每个 node×语种 1 条）。Agent 向用户汇报时**优先引用该句式**；若用户关心宽表维度，可补充「涉及 M 个 key」。                                                                                                                              |

**参考脚本**：`${REQ_DIR}/tools/lang-update-from-csv.js` 应在结束时打印 **`======== language-admin /update_csv 执行摘要 ========`** 块，并写入 **`compatibility-lang-update-last-run.json`**（或同目录约定文件名），便于 Agent 与 CI 解析。

## 与 `REQ_DIR` 的衔接

具体命令与脚本参数以 **`public/locales/language-admin/${REQ_DIR}/README-update-csv.md`** 为准（若存在）。

## 与主 skill 的关系

- 全局规则见 `.agents/skills/language-admin/SKILL.md`（`/language-admin`）。
- 仅解析需求表见 `/language-admin/extract_req`；仅反查 key 见 `/language-admin/reverse_lookup`。
