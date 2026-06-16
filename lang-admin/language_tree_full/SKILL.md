---
name: language-admin-language-tree-full
description: 将 Language Admin 项目树导出为 language_tree_full.csv（默认仅 entry 叶子、剪枝遍历，表头与 update_csv 模板对齐）。适用于导出全树、反查离线数据源。需 LANG_USER_TOKEN；默认 LANG_PROJECT_ID 为 f7536a2814f898fd；未登录时引导打开 language.insta360.cn 工作台概览（node_id=371737）获取 X-USER-TOKEN。
---

# Language Admin 全树导出（language_tree_full）

## 用途

通过 **`lang-admin-dump-language-tree.js`** 从 Language Admin 拉取树并写出 **`language_tree_full.csv`**（默认仅 **entry 叶子**、剪枝遍历），供 **`reverse_lookup`** 与批量对齐；默认表头与 **`assets/language-update-template.csv`** 一致（`id`、`key`、9 语种）。

## 鉴权

与 **`query_node`** 相同：须配置 **`LANG_USER_TOKEN`**；**`LANG_PROJECT_ID`** 默认 **`f7536a2814f898fd`**。无 token 或 401 时，请用户从 <https://language.insta360.cn/workplace/overview?node_id=371737> 登录后在 Network 中复制 **`X-USER-TOKEN`**。

## 命令（仓库根目录）

```bash
export LANG_USER_TOKEN="<token>"
node .agents/skills/language-admin/scripts/lang-admin-dump-language-tree.js
```

默认输出：**`public/locales/language-admin/language_tree_full.csv`**（脚本会创建父目录）。

常用参数（以脚本 `parseArgs` 为准）：`--rootParentId`、`--nodes`（`leaves` | `all`）、`--withTreeColumns`、`--withEntries`、`--outCsv`。

## 约束

导出为只读快照；更新线上文案仍走 **`update_csv`**。
