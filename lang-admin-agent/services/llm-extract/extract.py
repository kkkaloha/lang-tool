"""两阶段 LLM CSV 提取：列识别 → 逐行标准化。"""

from __future__ import annotations

import logging
import re
import uuid
from pathlib import Path
from typing import Any, Dict

from llm_client import call_llm, normalize_extraction_result
from prompt_builder import (
    build_column_mapping_prompt,
    build_row_extraction_prompt,
    chunk_document_rows,
    normalize_mapping_payload,
    prepare_csv_document,
)

LOGGER = logging.getLogger(__name__)
OUTPUT_DIRECTORY = Path(__file__).resolve().parent / "output" / "extractions"


def _safe_file_stem(file_name: str) -> str:
    stem = Path(file_name).stem.strip() or "extraction"
    sanitized = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip("-")
    return sanitized or "extraction"


def persist_extraction_result(request_id: str, file_name: str, payload: dict) -> str:
    OUTPUT_DIRECTORY.mkdir(parents=True, exist_ok=True)
    output_path = OUTPUT_DIRECTORY / f"{_safe_file_stem(file_name)}-{request_id}.json"
    output_path.write_text(
        __import__("json").dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return str(output_path)


def extract_csv_text(file_name: str, csv_text: str, *, request_id: str | None = None) -> Dict[str, Any]:
    request_id = request_id or str(uuid.uuid4())

    if not file_name.lower().endswith(".csv"):
        raise ValueError("仅支持 .csv 文件")
    if not csv_text.strip():
        raise ValueError("CSV 内容不能为空")

    document = prepare_csv_document(csv_text)
    LOGGER.info(
        "CSV prepared fileName=%s rowCount=%s columnCount=%s chunkSize=%s",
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
        saved_json_path = persist_extraction_result(request_id, file_name, normalized)
        normalized["savedJsonPath"] = saved_json_path
        return normalized

    mapping_system_prompt, mapping_user_prompt = build_column_mapping_prompt(file_name, document)
    LOGGER.info("stage1 mapping started fileName=%s", file_name)
    mapping_payload = call_llm(mapping_system_prompt, mapping_user_prompt)
    mapping_result = normalize_mapping_payload(mapping_payload, document)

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
            "stage2 chunk %s/%s rows %s-%s",
            chunk_index,
            len(chunks),
            chunk_rows[0]["sourceRowNumber"],
            chunk_rows[-1]["sourceRowNumber"],
        )
        chunk_payload = call_llm(chunk_system_prompt, chunk_user_prompt)
        chunk_rows_result = chunk_payload.get("rows", [])
        chunk_warnings = chunk_payload.get("warnings", [])
        if isinstance(chunk_rows_result, list):
            all_rows.extend(chunk_rows_result)
        if isinstance(chunk_warnings, list):
            for warning in chunk_warnings:
                if isinstance(warning, dict):
                    all_warnings.append(warning)

    raw_result = {
        "fileSummary": (
            f"已完成两阶段提取：共扫描 {document['rowCount']} 行原始数据，产出 {len(all_rows)} 行标准宽表。"
        ),
        "mappings": mapping_result["mappings"],
        "warnings": all_warnings,
        "rows": all_rows,
        "lookupItems": [],
    }
    normalized = normalize_extraction_result(raw_result, file_name)
    saved_json_path = persist_extraction_result(request_id, file_name, normalized)
    normalized["savedJsonPath"] = saved_json_path
    return normalized


def extract_csv_file(input_path: str | Path, *, request_id: str | None = None) -> Dict[str, Any]:
    path = Path(input_path)
    csv_text = path.read_text(encoding="utf-8-sig")
    return extract_csv_text(path.name, csv_text, request_id=request_id)
