---
name: language-admin
description: 在本仓库编排 Language Admin 工作流；路由至 extract_req、query_node、language_tree_full、reverse_lookup、update_csv。默认 LANG_PROJECT_ID 为 f7536a2814f898fd，可被覆盖。未登录时引导用户打开 language.insta360.cn 工作台概览（node_id=371737）获取 X-USER-TOKEN。用户提供 token 时默认提示安全事项并协助将 LANG_USER_TOKEN 设为全局（如 shell 配置）。适用于查语言 key、导出多语言、整理文案（9 语种）、解析需求文档、CSV 更新、按文案反查或多步骤编排。强制 REQ_DIR、LANG_USER_TOKEN、查询路径非空；节点缺失时在 language 平台先创建再更新。
---

# Language Admin 技能（总入口）

## 背景说明

本组 skills 用于辅助**多语种文案**在 **language 文案平台**上的整理与批量更新。

- **language**：团队使用的文案/翻译管理端；本仓库脚本通过 **Language Admin** 接口读写数据。
- **树与 key**：文案按**树结构**存储；业务上的 **key** 为点分路径 **`xxx.yyy.zzz`**（与平台上节点的 path 一致），例如 `collections.ACE.faqs.a_4`。
- **entry**：树上的**叶子节点**在 language 里对应一条 **entry**（各语种正文挂在 entry 上）；批量更新脚本按叶子的 **`id`** 写入语种（见 `update_csv`）。

## 定位

`/language-admin` 只做**路由与全局约束**；具体命令、字段规则与示例在**子 skill**（同目录子文件夹内 `SKILL.md`）。

**非程序员 / 产品运营**：可直接看对话里怎么说的极简示例：[examples/README.md](examples/README.md)。

| 对话别名                             | 目录                  | 用途                                                                                                                                |
| ------------------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/language-admin/extract_req`        | `extract_req/`        | 需求表 → 9 语种宽表、`parse_summary`、非文案行明细                                                                                  |
| `/language-admin/query_node`         | `query_node/`         | 按 `path` / `keyPrefix` 查节点与文案                                                                                                |
| `/language-admin/language_tree_full` | `language_tree_full/` | 导出 `language_tree_full.csv`（默认表头同 `assets/language-update-template.csv`，仅 entry 叶子、剪枝遍历；供反查 / 与 update 对齐） |
| `/language-admin/reverse_lookup`     | `reverse_lookup/`     | 无 key 时：九语种 JSON（value→key）→ `language_tree_full.csv` 精准 / 九列模糊                                                       |
| `/language-admin/update_csv`         | `update_csv/`         | 列对齐模板、`key` 必填；`id` 空则按 key 创建并**回填 id**；dry-run / confirm；用户说「更新 `xxx.csv`」须走 Language **写 API**（见子 skill） |

## 全局约束（必须）

1. **仓库根目录**执行命令；`export LANG_USER_TOKEN="<token>"`。**无特殊说明时** `LANG_PROJECT_ID` 默认为 **`f7536a2814f898fd`**（商城文案项目，与 language 后台 URL 中 `projects/<id>/` 一致）；仅当要操作**其它项目**时再显式覆盖（环境变量或 `--projectId`）。
2. **单需求单目录**：定义 `REQ_DIR`，本需求全部 CSV/脚本输出落在 `public/locales/language-admin/${REQ_DIR}/`。
3. **整理/导入用宽表**表头须与 **`assets/language-update-template.csv`** 一致（含 **`id`、`key`** 与 **9 个语种列**）；更新前先做列校验，**`key` 每行非空**，细则见 **`update_csv`**。
4. **查询类**：`--path` / `--keyPrefix` 非空；成功结果须带非空 dotted `path`/`key`，否则写明失败原因（见 `query_node`）。
5. **language 平台**：脚本调用的接口均打向 **Language Admin**；`lang-update-from-csv.js` 按 **叶子 entry 的节点 `id`** 更新。**`id` 为空**表示按 **`key` 新建**叶子节点后再写入；创建成功后须 **回填 `id`**（见 `update_csv`）。

### 获取 `X-USER-TOKEN`（未登录或 token 无效时）

凡依赖 API 的子流程（`query_node`、`update_csv` 等）在**没有**有效的 **`LANG_USER_TOKEN`**，或返回未登录/401/鉴权失败时，**提醒用户**先登录 language 再取 token，不要空跑脚本：

1. 在浏览器打开：<https://language.insta360.cn/workplace/overview?node_id=371737>
2. 按页面完成**登录**（未登录会先进入登录页）。
3. 登录后打开开发者工具 → **Network**，找到请求路径或域名含 **`language-admin`** 的任意请求，在 **Request Headers** 中复制 **`X-USER-TOKEN`**（JWT），作为环境变量 `LANG_USER_TOKEN` 使用。

勿将 token 写入仓库、提交到 Git，或贴在公开聊天记录中。

### 用户提供 token 时（Agent 默认行为）

当用户在对话中**提供** `X-USER-TOKEN` 或 **`LANG_USER_TOKEN` 的值**（粘贴 JWT 等）时，Agent **默认**同时做下面三件事；若用户明确说「只在本终端用一次 / 不要改配置文件」，则仅执行当次 `export`，跳过持久化说明。

1. **安全提醒**：token 具有账号操作能力；不要写入仓库、不要提交 Git；避免留在可被他人看到的聊天记录；若怀疑泄露，应在 language 侧重新登录或让安全流程失效后再取新 token。
2. **说明时效**：仅在当前终端执行一次 `export` 时，**新开终端会丢失**；若用户经常跑本仓库脚本，应把 `LANG_USER_TOKEN` 配进**个人 shell 环境**（全局到本机用户），避免每次重贴。
3. **帮助设为全局（本机用户级）**：给出可复制步骤，默认按 **zsh**（macOS 常见）；**bash** 见下。Agent **不代替用户**擅自写入其主目录文件；应给出命令与路径，由用户确认后在本机执行。

**zsh**（推荐）：编辑 `~/.zshrc`，在末尾增加一行（将整段 JWT 粘入引号内）：

```bash
export LANG_USER_TOKEN="<token>"
```

保存后执行 `source ~/.zshrc`，或**新开终端**，再运行 language-admin 脚本。

**bash**：可将同一行写入 `~/.bash_profile`（macOS）或 `~/.bashrc`（不少 Linux 发行版），再 `source` 对应文件。

**更新已有配置**：若 `~/.zshrc` 里已有 `LANG_USER_TOKEN`，应**手动改那一行**为新 token，不要重复追加多行 `export`。

**可选（团队常用）**：使用 **direnv** 时可在项目 `.envrc` 中 `export LANG_USER_TOKEN=...` 并 `direnv allow`，须保证含 token 的文件**不被提交**（例如仅个人本地 `.envrc` 或已被 Git 忽略）。

### 默认产物目录（强制补充）

用户**没有特殊说明**输出位置时，所有 **CSV** 以及为本次任务生成的 **脚本**（含一次性拉取、合并、校验脚本），**必须**落在：

**`public/locales/language-admin/<子目录>/`**

- **子目录**：与当前需求/页面/查询主题一致；**优先复用**已有目录（例如已有 `Flow集合页更新`）；新主题则**新建**子文件夹（可用中文或短英文 slug，避免与无关需求混放）。
- **脚本**：放在 **`public/locales/language-admin/<子目录>/tools/`**（与 `extract_req` 定制脚本约定一致）。
- **禁止**默认写入：组件目录旁、应用 `src` 下任意路径、仓库根、`/tmp`、或 `public/locales/language-admin/` **以外**的路径。
- **例外**：用户**明确**指定其它路径时，从其指定。

**`REQ_DIR`**：解析/更新类任务与「子目录」对齐时，使用 `REQ_DIR` 作为该文件夹名（与 `public/locales/language-admin/${REQ_DIR}/` 一致）。仅做节点查询、快照导出时，仍须选用或新建上述 **`language-admin` 下子目录**，可记为 `QUERY_DIR` 或与 `REQ_DIR` 同名。

### Skill 稳定性（执行单次需求时）

- **禁止**为完成某次 `extract_req` / `query_node` / `update_csv` 等任务，去**修改** `.agents/skills/language-admin/**` 下的 **`SKILL.md`** 或新增「仅该需求使用」的流程到 skill 内。
- 该次任务的**新增脚本、workflow 说明、dry-run 报告路径、写接口适配**等，一律放在 **`public/locales/language-admin/${REQ_DIR}/`**（含 **`tools/`**、可选 **`README-*.md` / `WORKFLOW.md`**）。
- **通用、跨需求**的约定变更（例如全团队路径规范）才通过 PR **单独**改 skill；与单一需求强绑定的内容留在 `REQ_DIR`。

## 资产与脚本

- 模板：`.agents/skills/language-admin/assets/language-update-template.csv`
- 解析脚本：`.agents/skills/language-admin/scripts/parse-requirement-docs-to-template.js`（勿直接改；需定制则复制到 `${REQ_DIR}/tools/` 再改，见 `extract_req`）
- 其它 CLI：`.agents/skills/language-admin/scripts/`（如 `lang-admin-query-children.js`、`lang-admin-get-entries.js`、`lang-admin-dump-language-tree.js`、`lang-update-from-csv.js` 等；**按需查询见 `query_node` / 全树导出见 `language_tree_full`**）
- 表头样例：`.agents/skills/language-admin/references/需求文档参考1–3.csv`
- 按文档名封装入口：`.agents/skills/language-admin/Scripts/<名称>/script.js`

## 标准流水线（可裁剪）

**提取**（`extract_req`）→ **补 key**（`reverse_lookup` 或接口查询）→ **缺节点则创建**（`add-node` / `lang-admin-create-node.js`，见 `update_csv`）→ **更新**（`update_csv`）。

## Prompt 模板（最小）

```text
/language-admin
目标：<提取 / 查询 / 反查 / 更新 / 编排>
REQ_DIR: <目录名>
输入：<需求 CSV 或已生成宽表路径>
边界：<仅 dry-run | 允许创建节点 | …>
```

## 备注

- 解析后须回报 `parse_summary` 四项统计 + 非文案行明细路径；细则见 **`extract_req`**。
- 空单元格在更新 CSV 中表示跳过该语种；批量更新走 `PUT /nodes/batch/entries`。
- **`/update_csv` 执行后**：按 **`update_csv/SKILL.md`「执行结束汇报」** 向用户说明 **Language 是否写入成功或失败及原因**（可结合 `${REQ_DIR}/compatibility-lang-update-last-run.json` 若已生成）。

**通用**规则以各子 skill 的 `SKILL.md` 为准；**本次需求**的可执行命令与脚本以 **`public/locales/language-admin/${REQ_DIR}/`** 下自维护文档为准。索引见 `docs/language-admin-technical-brief.md`。
