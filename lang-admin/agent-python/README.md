# agent-python

Python agent is responsible for:
- LLM-based CSV extraction
- reverse lookup preparation
- returning structured JSON to the Java backend

Current default LLM runtime:
- local Ollama
- default model: `qwen2.5:7b`

## Run
```bash
cd agent-python
export OLLAMA_BASE_URL="http://127.0.0.1:11434"
export OLLAMA_MODEL="qwen2.5:7b"
python3 server.py
```

Optional env vars:
- `PYTHON_AGENT_PORT` default `8000`
- `OLLAMA_BASE_URL` default `http://127.0.0.1:11434`
- `OLLAMA_MODEL` default `qwen2.5:7b`
