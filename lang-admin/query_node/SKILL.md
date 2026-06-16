---
name: language-admin-query-node
description: 通过 Language Admin API 按点分 path 或子树前缀查询节点并返回各语种文案。适用于查节点、查文案、query_node、导出查询结果。强制 path/keyPrefix 非空；成功须返回非空 path；缺少或过期 LANG_USER_TOKEN 时提示配置；未登录时引导打开 language.insta360.cn 工作台概览（node_id=371737）获取 X-USER-TOKEN。下文含两种调用方式；用户未特别声明时默认仅走 API。
---

# Language Admin Query Node

## 默认方式（用户未特别声明）

一律通过 **Language Admin HTTP API** 查询（本目录脚本均走 `lang-admin-api-common`）。**不要**假定本地有离线全量树文件可用。

## 鉴权（必须先满足）

执行前**必须**有有效 **`LANG_USER_TOKEN`**。**`LANG_PROJECT_ID`** 无特殊说明时默认为 **`f7536a2814f898fd`**（与主 skill 一致；可用 `--projectId` 或环境变量覆盖），脚本见 `lang-admin-api-common.js`。

若出现以下任一情况，**停止猜测**，请用户提供 **token**：

- 未配置 token；
- 请求返回鉴权失败、401、`token` / `登录` / `权限` 等相关错误（视为 **token 过期或无效**）。

**用户未登录 / 没有 token 时**：提醒其先在浏览器打开 <https://language.insta360.cn/workplace/overview?node_id=371737>，**登录**后于开发者工具 **Network** 中从 **`language-admin`** 请求的 **Request Headers** 复制 **`X-USER-TOKEN`**（与主 skill「获取 X-USER-TOKEN」一致）。

示例：

```bash
export LANG_USER_TOKEN="<用户提供的 token>"
export LANG_PROJECT_ID="f7536a2814f898fd"   # 可省略：与默认相同时脚本侧也会回落到该值
```

若用户明确要查**非默认项目**，再要求其确认或提供目标 **`LANG_PROJECT_ID`**。

## 两种 API 方法（无特殊说明时二选一即可）

### 方法一：单个叶子 key（单条 entry）

适用于：已知完整 **dotted path**（如 `collections.ACE.faqs.a_4`）或已知 **叶子节点 `id`**，要查各语种正文。

1. **仅有 path**：从业务树根 `parent_id` 起，用 `lang-admin-query-children.js` 按层查 `path` 子节点，逐级拼出路径直至命中**叶子**；或若已持有叶子 `id` 则跳过。
2. 取到叶子 `id` 后，用 **`lang-admin-get-entries.js --nodeIds <id>`** 拉取各语种 entry。

### 方法二：某 path 前缀下「所有叶子」（子树批量）

适用于：某命名空间下全部文案，如 `Test.`、`collections.panorama.faqs.` —— 对应 **该前缀 path 节点的子树根 `parentId`**。

1. 先解析出该 path 节点数字 **`parentId`**（与方法一相同，逐级 `path` 查询或团队提供的 id）。
2. **`lang-admin-query-children.js`**：`--parentId <子树根>`、`--type entry`、`--recursive true`（默认递归收集子树内全部叶子 entry 节点）。
3. 若返回中正文不全，将收集到的 `id` 批量传入 **`lang-admin-get-entries.js --nodeIds id1,id2,...`**（注意接口单次数量上限时可分批）。

## 强制约束

1. 查询前校验用户意图中的 **path / keyPrefix** 非空且非纯空白（语义上对应树上的定位信息）。
2. 用户未给有效 path、又无法从上下文确定子树根时，先追问或走 **`reverse_lookup`**，不得空跑查询。
3. 输出中每条**成功**记录须有非空 **dotted `path`/`key`（或等价可定位 id + 明确说明）**；否则写明失败原因。

## 默认产物路径（强制）

用户**未另行指定**输出位置时：

1. **所有 CSV**（查询结果、快照、key 清单、九语对照等）必须写入 **`public/locales/language-admin/<子目录>/`**。
2. **为本次查询生成的脚本**（例如调用 `render`、批量校验 key、合并多环境结果）必须写入 **`public/locales/language-admin/<子目录>/tools/`**。

**子目录**：与当前页面/需求/查询主题一致；**优先复用**已有同级文件夹；新主题则**新建**文件夹，避免与无关 CSV 混放。**禁止**默认将 CSV/脚本放在：`apps/` 组件旁、`src/` 下非上述路径、仓库根、`/tmp`、`docs/`（除非用户明确要求）。**例外**：用户明确写出其它路径时，从其指定。

## Skill 边界（与单次任务）

为某次查询/导出新增的逻辑（脚本、合并规则、workflow 文档）放在 **`public/locales/language-admin/<子目录>/tools/`** 或同目录 README，**不要**为完成该次任务去修改 `.agents/skills/language-admin/query_node/SKILL.md` 或其它子 skill。

## 与总 skill 的关系

目录命名可与总 skill 的 **`REQ_DIR`** 一致（即 `public/locales/language-admin/${REQ_DIR}/`）。仅查询、无独立需求目录名时，由 Agent 与用户对齐一个**简短、可识别**的子目录名后固定使用。

## 命令示例（仓库根目录；参数以脚本内 `parseArgs` 为准）

**子树叶子（方法二）**：

```bash
node .agents/skills/language-admin/scripts/lang-admin-query-children.js \
  --parentId "<path 子树根节点 id>" \
  --type entry \
  --recursive true
```

**批量正文（方法一 / 二补充）**：

```bash
node .agents/skills/language-admin/scripts/lang-admin-get-entries.js \
  --nodeIds "123,456"
```

## 查询方式补充

- **接口**：以 Language Admin / 各环境文档为准（`X-USER-TOKEN`、`LANG_PROJECT_ID`）。本仓库若未检出可执行 CLI，可暂用与 `packages/scripts/fetchLocale.js` 一致的 **`render`** 拉平 JSON 做 key 级对照（**无节点 `id`** 时需说明差异）。
- **成功标准**：返回非空 path/key 列表；缺 token 时提示配置 `LANG_USER_TOKEN`，并引导从 language 工作台获取。

## 输出 CSV 建议列（可按任务裁剪）

至少包含：`key`、各语种列或 `filled_locale_count` / `missing_locales`、可选 `code_fallback`（来自代码）、可选 `category`（便于筛选）。具体列与 `extract_req` / `update_csv` 模板对齐时，以对应子 skill 为准。
