# LLM CSV 两阶段提取（列识别 → 逐行标准化）

支持 **Ollama（本地）** 与 **OpenAI 兼容 API**（云端）。

## 环境变量

| 变量 | 默认 | 说明 |
|------|------|------|
| `LLM_PROVIDER` | `ollama` | `ollama` 或 `openai` |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Ollama 地址 |
| `OLLAMA_MODEL` | `qwen2.5:7b` | 本地模型 |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI 兼容 base |
| `OPENAI_API_KEY` | — | API Key |
| `OPENAI_MODEL` | `gpt-4.1-mini` | 模型名 |
| `LLM_TIMEOUT_SEC` | `600` | 单次请求超时（秒） |
| `CSV_EXTRACTION_CHUNK_SIZE` | `30` | 第二阶段每批行数 |

## CLI（推荐）

```bash
# Ollama
export LLM_PROVIDER=ollama
export OLLAMA_MODEL=qwen2.5:7b
python3 services/llm-extract/cli.py \
  --input ./references/需求文档参考1.csv \
  --req-dir demo \
  --write-csv

# OpenAI 兼容
export LLM_PROVIDER=openai
export OPENAI_API_KEY=sk-...
python3 services/llm-extract/cli.py --input ./foo.csv --req-dir demo --write-csv
```

产物：
- `workspace/<req-dir>/<stem>-llm-extraction.json`
- `workspace/<req-dir>/<stem>-llm-extraction.csv`（加 `--write-csv`）
- `workspace/<req-dir>/<stem>-llm-extraction.parse_summary.json`

## HTTP 服务（可选）

```bash
npm run llm-extract:server
# POST http://127.0.0.1:8000/agent/csv-extractions
# Body: { "fileName": "foo.csv", "csvText": "..." }
```
