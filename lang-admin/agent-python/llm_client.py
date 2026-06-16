import json
import logging
import os
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional

from prompt_builder import TEMPLATE_HEADERS

LOGGER = logging.getLogger(__name__)


def _candidate_urls(base_url: str) -> List[str]:
    base = base_url.rstrip("/")
    if base.endswith("/api/generate"):
        return [base]
    return [f"{base}/api/generate"]


def _normalize_row(row: Optional[Dict[str, Any]]) -> Dict[str, str]:
    source = row or {}
    return {
        header: source.get(header, "")
        if isinstance(source.get(header, ""), str)
        else str(source.get(header, "") or "")
        for header in TEMPLATE_HEADERS
    }


def normalize_extraction_result(payload: Dict[str, Any], file_name: str) -> Dict[str, Any]:
    rows = [_normalize_row(row) for row in payload.get("rows", []) if isinstance(row, dict)]
    mappings = []
    for item in payload.get("mappings", []):
        if not isinstance(item, dict):
            continue
        mappings.append(
            {
                "sourceColumn": item.get("sourceColumn", "未命名列"),
                "targetField": item.get("targetField", "ignored"),
                "reason": item.get("reason", "未提供原因"),
            }
        )

    warnings = []
    for item in payload.get("warnings", []):
        if not isinstance(item, dict):
            continue
        level = item.get("level", "info")
        if level not in {"info", "warning", "error"}:
            level = "info"
        warnings.append({"level": level, "message": item.get("message", "未提供说明")})

    if not rows:
        ignored_count = sum(1 for item in mappings if item["targetField"] == "ignored")
        if mappings and ignored_count == len(mappings):
            zero_row_reason = "未提取出任何标准行：识别到的列均未命中模板字段，请检查表头是否为文案列或别名是否过于异常。"
        elif mappings:
            zero_row_reason = "未提取出任何标准行：虽然识别出部分字段映射，但所有数据行都被模型判定为空行、说明行或非文案行。"
        else:
            zero_row_reason = "未提取出任何标准行：模型未识别出可用表头或返回结果为空，请检查 CSV 是否包含有效表头和文案内容。"

        warnings.append({"level": "error", "message": zero_row_reason})
        payload["fileSummary"] = f"提取结果为 0 条。原因：{zero_row_reason}"

    lookup_items = []
    for item in payload.get("lookupItems", []):
        if not isinstance(item, dict):
            continue
        lookup_items.append(
            {
                "rowNumber": int(item.get("rowNumber", 0) or 0),
                "reason": item.get("reason", "待反查"),
                "payload": _normalize_row(item.get("payload") if isinstance(item.get("payload"), dict) else {}),
            }
        )

    if not lookup_items:
        for index, row in enumerate(rows, start=1):
            if not row["key"] or not row["id"]:
                lookup_items.append(
                    {
                        "rowNumber": index,
                        "reason": "缺少 key 或 id，需进入 reverse_lookup-be / RAG",
                        "payload": row,
                    }
                )

    return {
        "fileName": file_name,
        "fileSummary": payload.get("fileSummary", f"已提取 {len(rows)} 行标准宽表数据"),
        "mappings": mappings,
        "warnings": warnings,
        "rows": rows,
        "lookupItems": lookup_items,
    }


def _extract_json_text(raw_text: str) -> Dict[str, Any]:
    text = raw_text.strip()
    if not text:
        raise RuntimeError("LLM 返回内容为空")

    if text.startswith("```"):
        segments = text.split("```")
        for segment in segments:
            candidate = segment.strip()
            if not candidate:
                continue
            if candidate.startswith("json"):
                candidate = candidate[4:].strip()
            if candidate.startswith("{") and candidate.endswith("}"):
                text = candidate
                break

    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and start < end:
        text = text[start : end + 1]

    return json.loads(text)


def call_ollama(system_prompt: str, user_prompt: str) -> Dict[str, Any]:
    base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    model = os.getenv("OLLAMA_MODEL", "qwen2.5:7b")

    last_error: Optional[Exception] = None
    prompt = f"{system_prompt.strip()}\n\n{user_prompt.strip()}"
    payload = {
        "model": model,
        "prompt": prompt,
        "system": system_prompt,
        "stream": False,
        "format": "json",
        "options": {
            "temperature": 0,
            "num_ctx": 4096,
        },
    }

    for url in _candidate_urls(base_url):
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "content-type": "application/json",
            },
            method="POST",
        )
        try:
            LOGGER.info(
                "Calling Ollama model=%s url=%s prompt_chars=%s",
                model,
                url,
                len(prompt),
            )
            with urllib.request.urlopen(request) as response:
                raw = json.loads(response.read().decode("utf-8"))
                text = str(raw.get("response", "")).strip()
                LOGGER.info(
                    "Ollama response received model=%s response_chars=%s done=%s",
                    model,
                    len(text),
                    raw.get("done"),
                )
                return _extract_json_text(text)
        except urllib.error.HTTPError as error:
            body = error.read().decode("utf-8", errors="ignore")
            LOGGER.exception("Ollama HTTP error model=%s url=%s body=%s", model, url, body[:500])
            last_error = RuntimeError(f"Ollama 调用错误：{error.code} {body}")
        except Exception as error:  # noqa: BLE001
            LOGGER.exception("Ollama call failed model=%s url=%s", model, url)
            last_error = error

    raise last_error or RuntimeError("LLM 调用失败")
