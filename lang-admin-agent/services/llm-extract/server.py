import json
import logging
import os
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from extract import extract_csv_text

LOGGER = logging.getLogger(__name__)


def _json_bytes(payload: dict) -> bytes:
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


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

            normalized = extract_csv_text(file_name, csv_text, request_id=request_id)
            self._send_json(200, normalized)
        except ValueError as error:
            self._send_json(400, {"error": str(error)})
        except Exception as error:  # noqa: BLE001
            LOGGER.exception("Agent extraction failed requestId=%s error=%s", request_id, error)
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
        level=os.getenv("LLM_EXTRACT_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s [llm-extract] %(name)s - %(message)s",
    )
    port = int(os.getenv("LLM_EXTRACT_PORT", os.getenv("PYTHON_AGENT_PORT", "8000")))
    server = ThreadingHTTPServer(("127.0.0.1", port), AgentHandler)
    LOGGER.info("LLM extract server listening on http://127.0.0.1:%s", port)
    server.serve_forever()


if __name__ == "__main__":
    main()
