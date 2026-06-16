import json
import logging
import os
import re
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from llm_client import call_ollama, normalize_extraction_result
from prompt_builder import (
    build_column_mapping_prompt,
    build_row_extraction_prompt,
    chunk_document_rows,
    normalize_mapping_payload,
    prepare_csv_document,
)

LOGGER = logging.getLogger(__name__)
OUTPUT_DIRECTORY = (
    Path(__file__).resolve().parent / "output" / "extractions"
)


def _json_bytes(payload: dict) -> bytes:
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


def _safe_file_stem(file_name: str) -> str:
    stem = Path(file_name).stem.strip() or "extraction"
    sanitized = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip("-")
    return sanitized or "extraction"


def _persist_extraction_result(request_id: str, file_name: str, payload: dict) -> str:
    OUTPUT_DIRECTORY.mkdir(parents=True, exist_ok=True)
    output_path = OUTPUT_DIRECTORY / f"{_safe_file_stem(file_name)}-{request_id}.json"
    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return str(output_path)


class AgentHandler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/agent/csv-extractions":
            self._send_json(404, {"error": "未找到对应接口"})
            return

        request_id = self.headers.get("X-Request-Id", str(uuid.uuid4()))
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(content_length).decode("utf-8")
            payload = json.loads(body or "{}")
            file_name = str(payload.get("fileName", "")).strip()
            csv_text = str(payload.get("csvText", ""))

            LOGGER.info(
                "Agent request started requestId=%s fileName=%s csvChars=%s",
                request_id,
                file_name,
                len(csv_text),
            )

            if not file_name.lower().endswith(".csv"):
                LOGGER.warning(
                    "Agent request rejected requestId=%s reason=invalid_extension fileName=%s",
                    request_id,
                    file_name,
                )
                self._send_json(400, {"error": "仅支持 .csv 文件"})
                return

            if not csv_text.strip():
                LOGGER.warning(
                    "Agent request rejected requestId=%s reason=empty_csv fileName=%s",
                    request_id,
                    file_name,
                )
                self._send_json(400, {"error": "CSV 内容不能为空"})
                return

            document = prepare_csv_document(csv_text)
            LOGGER.info(
                "Agent CSV prepared requestId=%s fileName=%s rowCount=%s columnCount=%s chunkSize=%s",
                request_id,
                file_name,
                document["rowCount"],
                len(document["columns"]),
                document["chunkSize"],
            )

            if document["rowCount"] == 0:
                normalized = normalize_extraction_result(
                    {
                        "fileSummary": "提取结果为 0 条。原因：CSV 只有表头或没有有效数据行。",
                        "mappings": [],
                        "warnings": [
                            {
                                "level": "error",
                                "message": "CSV 只有表头或没有有效数据行，无法进入列识别与逐行提取阶段。",
                            }
                        ],
                        "rows": [],
                        "lookupItems": [],
                    },
                    file_name,
                )
                saved_json_path = _persist_extraction_result(
                    request_id, file_name, normalized
                )
                normalized["savedJsonPath"] = saved_json_path
                LOGGER.info(
                    "Agent extraction saved requestId=%s fileName=%s savedJsonPath=%s",
                    request_id,
                    file_name,
                    saved_json_path,
                )
                self._send_json(200, normalized)
                return

            mapping_system_prompt, mapping_user_prompt = build_column_mapping_prompt(
                file_name, document
            )
            LOGGER.info(
                "Agent stage1 mapping started requestId=%s fileName=%s promptChars=%s",
                request_id,
                file_name,
                len(mapping_system_prompt) + len(mapping_user_prompt),
            )
            mapping_payload = call_ollama(mapping_system_prompt, mapping_user_prompt)
            mapping_result = normalize_mapping_payload(mapping_payload, document)
            LOGGER.info(
                "Agent stage1 mapping finished requestId=%s selectedFields=%s warnings=%s",
                request_id,
                {
                    key: value
                    for key, value in mapping_result["fieldSelection"].items()
                    if value
                },
                len(mapping_result["warnings"]),
            )

            chunks = chunk_document_rows(document)
            all_rows = []
            all_warnings = list(mapping_result["warnings"])
            for chunk_index, chunk_rows in enumerate(chunks, start=1):
                chunk_system_prompt, chunk_user_prompt = build_row_extraction_prompt(
                    file_name=file_name,
                    document=document,
                    field_selection=mapping_result["fieldSelection"],
                    mappings=mapping_result["mappings"],
                    chunk_rows=chunk_rows,
                    chunk_index=chunk_index,
                    chunk_count=len(chunks),
                )
                LOGGER.info(
                    "Agent stage2 chunk started requestId=%s chunk=%s/%s rowStart=%s rowEnd=%s promptChars=%s",
                    request_id,
                    chunk_index,
                    len(chunks),
                    chunk_rows[0]["sourceRowNumber"],
                    chunk_rows[-1]["sourceRowNumber"],
                    len(chunk_system_prompt) + len(chunk_user_prompt),
                )
                chunk_payload = call_ollama(chunk_system_prompt, chunk_user_prompt)
                chunk_rows_result = chunk_payload.get("rows", [])
                chunk_warnings = chunk_payload.get("warnings", [])
                if isinstance(chunk_rows_result, list):
                    all_rows.extend(chunk_rows_result)
                if isinstance(chunk_warnings, list):
                    for warning in chunk_warnings:
                        if isinstance(warning, dict):
                            all_warnings.append(warning)
                LOGGER.info(
                    "Agent stage2 chunk finished requestId=%s chunk=%s/%s outputRows=%s warnings=%s",
                    request_id,
                    chunk_index,
                    len(chunks),
                    len(chunk_rows_result) if isinstance(chunk_rows_result, list) else 0,
                    len(chunk_warnings) if isinstance(chunk_warnings, list) else 0,
                )

            raw_result = {
                "fileSummary": f"已完成两阶段提取：共扫描 {document['rowCount']} 行原始数据，产出 {len(all_rows)} 行标准宽表。",
                "mappings": mapping_result["mappings"],
                "warnings": all_warnings,
                "rows": all_rows,
                "lookupItems": [],
            }
            normalized = normalize_extraction_result(raw_result, file_name)
            saved_json_path = _persist_extraction_result(
                request_id, file_name, normalized
            )
            normalized["savedJsonPath"] = saved_json_path

            rows_count = len(normalized.get("rows", []))
            warnings_count = len(normalized.get("warnings", []))
            lookup_count = len(normalized.get("lookupItems", []))

            if rows_count == 0:
                LOGGER.warning(
                    "Agent extraction produced zero rows requestId=%s fileName=%s fileSummary=%s warnings=%s mappings=%s",
                    request_id,
                    file_name,
                    normalized.get("fileSummary", ""),
                    normalized.get("warnings", []),
                    normalized.get("mappings", []),
                )
            else:
                LOGGER.info(
                    "Agent extraction succeeded requestId=%s fileName=%s rows=%s warnings=%s lookups=%s savedJsonPath=%s",
                    request_id,
                    file_name,
                    rows_count,
                    warnings_count,
                    lookup_count,
                    saved_json_path,
                )
            self._send_json(200, normalized)
        except Exception as error:  # noqa: BLE001
            LOGGER.exception(
                "Agent extraction failed requestId=%s path=%s error=%s",
                request_id,
                self.path,
                error,
            )
            self._send_json(500, {"error": str(error)})

    def log_message(self, format: str, *args) -> None:  # noqa: A003
        return

    def _send_json(self, status_code: int, payload: dict) -> None:
        body = _json_bytes(payload)
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")


def main() -> None:
    logging.basicConfig(
        level=os.getenv("PYTHON_AGENT_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s [agent-python] %(name)s - %(message)s",
    )
    port = int(os.getenv("PYTHON_AGENT_PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), AgentHandler)
    LOGGER.info("Python agent listening on http://127.0.0.1:%s", port)
    server.serve_forever()


if __name__ == "__main__":
    main()
