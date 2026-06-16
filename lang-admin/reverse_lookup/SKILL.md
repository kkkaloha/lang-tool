---
name: language-admin-reverse-lookup
description: 无 key 列时按文案反查点分 key：优先在 public/locales（或 packages/locales）九语种 JSON 中 value→key，否则用 language_tree_full.csv 做精准匹配与九语种列模糊相似度。适用于按文案反查 key、补 key、处理 unresolved 行或文案到 path 映射。
---

# Language Admin Reverse Lookup

## 适用场景

- 需求/翻译表没有 key，只给文案。
- 解析后宽表出现大量空 `key`。
- 用户要输出 `unresolved.csv` 并说明原因。

## 九语种 JSON 位置与命名

- **首选目录**：`public/locales/` 下九份 **flat** JSON（`key` 为点分路径，`value` 为对应语种正文）。
- **若目录不存在、未拉取或缺文件**：回退 **`packages/locales/`**（与本仓库 `packages/scripts/fetchLocale.js` 写入、`localeData` 加载路径一致；`npm run fetch-locale` 产物）。
- **文件名**：与语言标签对应，将 BCP47 中的 `-` 换成 `_` 并小写，例如 `zh-CN` → `zh_cn.json`，`en-US` → `en_us.json`，共九份：`zh_cn`、`en_us`、`zh_tw`、`de_de`、`ja_jp`、`ko_kr`、`fr_fr`、`es_es`、`it_it`（与模板列 `zh-CN` … `it-IT` 一一对应）。

## 执行顺序

1. **本地九语种 JSON（优先）**  
   在以上路径读取存在的 JSON。待反查行里出现的某条文案，与各文件中的 **value** 做**精准匹配**（建议先做空白规范化：trim、全角空格、`NBSP` → 普通空格，与 `fetchLocale.js` 校验一致）。命中则取该条 **key**（即点分 path）。可对行内多列文案依次尝试（通常优先 `zh-CN` 或与业务约定列）。

2. **全量树 `language_tree_full.csv`（JSON 无文件、未命中或需 id 时）**  
   使用 **`public/locales/language-admin/language_tree_full.csv`**（表头含 `id`、`key` 与九语种列，与 `language-update-template.csv` 对齐）。
   - **精准匹配**：用待反查文案与各行九语种列做全等（同样先做空白规范化）。
   - **模糊匹配**：若精准无唯一命中，令 **A** = 待反查行（至少有一条非空文案），**B** = 树中一行；对 **A 与 B 的九种文案列**逐列计算相似度——仅当 **两格均非空** 时参与；空对空跳过。将各列相似度**聚合**为综合分（如算术平均或按业务加权），在全部 **B** 中取最高分作为候选；须设**相似度阈值**，低于阈值记为未命中。多行同分或分差过小记为**冲突候选**。

3. **回填与约束**  
   匹配成功则回填 **`key`（= path）** 与 **`id`**（来自 `language_tree_full`）；失败输出 **`unresolved.csv`**。**不可凭空编造 key**；需新建节点时先向用户确认。

**说明（为何不做「代码里搜文案」）**：业务代码中通常**只引用点分 `key`**，不会在源码中写入各语种正文，因此**不能**用「在仓库搜需求表里的某段文案」来反推 key。反查**仅**依赖九语种 JSON 与 `language_tree_full.csv`。若**已经**从 JSON/树得到候选 `key`，可选在仓库中搜索该 **key 字符串** 以确认是否被引用（属于验 key，不是从文案反查）。

### 模糊相似度（实现提示）

- 单列可用：规范化后的编辑距离比率、Jaro-Winkler、token 集合重叠等；**须在结果中记录综合分**，便于标注「低置信度」。
- 九列聚合须可复现（写清公式或脚本参数）。

## 结果要求

- 交付物至少包含：
  - 回填后的 CSV
  - `unresolved.csv`
  - 失败原因分类（无候选 / 低置信度 / 冲突候选）
