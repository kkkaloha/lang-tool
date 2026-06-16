# 文案节点查询本地联调

## 架构
- `frontend/`: 页面上传 CSV，调用 Java 后端
- `backend-java/`: 前端唯一入口，负责调用 Python Agent
- `agent-python/`: LLM 提取与反查准备

## 启动顺序
1. 启动 Python Agent
2. 启动 Java 后端
3. 启动前端开发服务器

## Python Agent
```bash
cd agent-python
export OLLAMA_BASE_URL="http://127.0.0.1:11434"
export OLLAMA_MODEL="qwen2.5:7b"
python3 server.py
```

默认端口：`8000`
默认接本地 Ollama：`http://127.0.0.1:11434`

## Java 后端
```bash
cd backend-java
chmod +x mvnw
export PYTHON_AGENT_BASE_URL="http://127.0.0.1:8000"
./mvnw spring-boot:run
```

默认端口：`8080`

说明：
- 当前 `backend-java/` 已迁移为 Spring Boot 项目
- 端口通过 `BACKEND_JAVA_PORT` 注入，对应 Spring 的 `server.port`
- 生产打包可使用 `./mvnw clean package`

## 前端
```bash
cd frontend
npm run dev -- --host 127.0.0.1
```

开发代理：
- `/api/* -> http://127.0.0.1:8080`

## 当前接口
### 前端 -> Java
`POST /api/language-admin/csv-extractions`

请求体：
```json
{
  "fileName": "example.csv",
  "csvText": "raw csv text"
}
```

响应体（成功）：
```json
{
  "fileName": "example.csv",
  "fileSummary": "已提取 10 行标准宽表数据",
  "mappings": [],
  "warnings": [],
  "rows": [],
  "lookupItems": []
}
```

常见状态码：
- `200`：提取成功
- `400`：请求参数非法，例如不是 `.csv` 或内容为空
- `500`：Java 后端内部错误
- `502`：调用 Python Agent 失败

### Java -> Python
`POST /agent/csv-extractions`

请求体保持一致。

## OpenAPI YAML
- OpenAPI 文档：`docs/language-admin-copy-node-query.openapi.yaml`
- 推荐在 Cursor / VS Code 里安装以下插件做可视化查看：
  - `Swagger Viewer`
  - `OpenAPI (Swagger) Editor`
  - `Redocly OpenAPI`

常见查看方式：
1. 在编辑器里打开 `language-admin-copy-node-query.openapi.yaml`
2. 使用上述插件的 `Preview` / `Open Preview` 功能
3. 如果你更喜欢网页形式，也可以把这份 YAML 导入 [Swagger Editor](https://editor.swagger.io/)

## RESTful 约定
- 以资源名 `csv-extractions` 表示一次“CSV 提取任务”的创建
- 使用 `POST` 创建提取结果
- 后续若需要支持任务查询，可扩展：
  - `GET /api/language-admin/csv-extractions/{id}`
  - `GET /api/language-admin/csv-extractions`

## 说明
- 前端只校验 `.csv`，不在浏览器本地做标准化提取。
- Python Agent 负责读取模板、skill 规则、拼 prompt，并调用 LLM。
- Java 后端现为 Spring Boot，是后续接 Language 平台查询/更新接口的统一入口。
