# Lang-admin Skills 技术方案

> 来源：[飞书 Wiki · Lang-admin skills 技术方案（持续更新）](https://tayas9zuy4x.feishu.cn/wiki/BEiewgUS6idNQXkL3ylcO4IdnSC)

---

## 一、需求痛点与背景

### 痛点

- **职责不清**：业务 Excel → 开发从代码/平台定位 key 回填，沟通成本高
- **平台不熟**：运营不熟悉 language 平台，词条查询交互有 bug，单条查询无法满足需求
- **开发隐性 SOP**：文案提取 → 反查/查询 → 缺节点创建 → CSV 更新，每需求都重复
- **无测试环境**：直接改生产词条有风险（如 row_index 表格改行影响线上）
- **富文本维护**：业务改 HTML 词条易出 bug，开发需代劳

### 总结

核心矛盾：**平台能力按平级单节点组织**，业务需求往往**多节点 / 不规则文档 / 批量 key**；中间缺少「需求识别 + 规范化」的工程化缓冲层。

---

## 二、Lang-admin 解决什么

把开发者在 language 的高频步骤 **脚本化 + 文档化 + 可被 Agent 按 skill 调用**。

### 2.1 从不规范需求表提取为规范宽表

| 项 | 说明 |
|----|------|
| 实现效果 | 对齐 `language-update-template.csv`（9 语种 + `id`/`key`），输出 `parse_summary`、非文案行明细 |
| 子 skill | `extract_req` |
| 亮点 | 解析层字段映射，统一内部 schema；AI 做**抽取**而非**生成**，降低幻觉 |

### 2.2 导出全量节点树并支持反查 key

| 项 | 说明 |
|----|------|
| 实现效果 | 导出 `language_tree_full.csv`（entry 叶子、剪枝遍历），按中/英文案反查点分 key |
| 子 skill | `language_tree_full`、`reverse_lookup`；按需查询 `query_node` |
| 亮点 | 冲突处理 + 相似度匹配 |

### 2.3 免浏览器批量上传下载

| 项 | 说明 |
|----|------|
| 实现效果 | CLI `lang-update-from-csv.js`：dry-run / confirm；缺 key 自动创建路径与叶子 entry，回填 `id` |
| 子 skill | `update_csv` |

**标准流水线**：`extract_req` → `reverse_lookup` / `query_node` → `update_csv`

---

## 三、技术实现

### 3.1 AI 范式

```
router Agent        → 任务类型分发子路由
Human-in-the-loop   → 高风险环节人工参与（如 confirm 写入）
Reflection loop     → 解析 CSV 自我检查 + source 标注
fixed workflow      → parse → validate → reverse_lookup → dry-run → confirm
Plan-and-execute    → 更新前输出计划（校验 token → 校验 schema → dry-run → 确认 → 写入）
```

### 3.2 设计原则

| 原则 | 要点 |
|------|------|
| SOP → skills | 流程不变，减少非技术文案整理时间 |
| 上下文 / memory | 按需加载 skill；规则写入 skill 而非依赖对话 memory |
| 反幻觉 | 回填 id、反查 key **禁止 LLM 自动生成** |
| 安全阀 | 重要环节必有 summary + dry-run |

### 3.3 子 skill 与职责对照

| 对话别名 / 路径 | 职责摘要 |
|----------------|----------|
| `extract_req/` | 需求表 → 9 语种宽表、`parse_summary`、非文案行明细 |
| `query_node/` | 查节点与文案（接口查询） |
| `language_tree_full/` | 导出 `language_tree_full.csv`，供离线反查与对齐 |
| `reverse_lookup/` | 无 key 时以九语种 JSON 与全树 CSV 反查 key，有冲突处理 |
| `update_csv/` | 宽表校验、id 空则创建并回填、dry-run / confirm |

---

## 四、技术亮点

### 4.1 意图识别

500 行以内的 description + 流程梳理 + 强约束（见各子 skill `SKILL.md`）。

### 4.2 降低幻觉

- 每行标注 **source** / 无 key 声明原因 / 单元格拆行理由
- 更新环节走**脚本 API**，不用 AI 直接写平台
- 回填 `id` 必须来自 API 返回值

### 4.3 上下文爆炸

拆分子路由，每个 skill ≤500 行，按需加载。

### 4.4 保证同事使用效果

核心规则（仓库路径、CSV 输出目录、鉴权方式）写入 skill memory，不依赖当前对话 context。

---

## 五、落地效果

| 方式 | 耗时 |
|------|------|
| 使用 skills | **<10 min** |
| 手工流程 | **2h+** |

---

## 六、扩展 Language-Tool

### 6.1 应用方向

- 增强 skill/CLI，给开发者快速整理文档 / 创建 / 定位节点
- 作为 language 平台增强能力 / 飞书小工具，减少运营沟通成本

### 6.2 富文本转换

Excel 富文本 → HTML 词条，见 `backend/`、`agent-python/` 与前端原型文档。

### 6.3 RAG + Agent（规划）

```
流程：prompt → 查外部资料（向量库）→ LLM
```

| 环节 | 方案 |
|------|------|
| 向量库 | 每 entry 一行 chunk：`path + 9 语种文案` → embedding → Milvus |
| 召回 | top-k 语义最近邻 |
| Rerank | 9 语种相似度 + 页面 path 相关性（与 `reverse_lookup` 思路一致） |

### 6.4 其他工程问题

| 问题 | 思路 |
|------|------|
| 上下文过多 | 拒绝读整表；轻样本列识别 + chunk 抽取 |
| 列头定位弱 | 列内容作强信号 |
| Token 不够 | 切 chunk |
| 微调 | 备选方案 |

---

## 七、相关本地文档

| 文件 | 说明 |
|------|------|
| [language-admin-copy-node-query-local-run.md](./language-admin-copy-node-query-local-run.md) | 本地运行说明 |
| [language-admin-copy-node-query.openapi.yaml](./language-admin-copy-node-query.openapi.yaml) | OpenAPI 定义 |
| [retrospectives/2026-04-22-csv-llm-timeout-retro.md](./retrospectives/2026-04-22-csv-llm-timeout-retro.md) | CSV LLM 超时复盘 |

---

*整理自飞书 Wiki，2026-05-27*
