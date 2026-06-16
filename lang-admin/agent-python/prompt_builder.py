import csv
import io
import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List

TEMPLATE_HEADERS = [
    "id",
    "key",
    "zh-CN",
    "en-US",
    "zh-TW",
    "de-DE",
    "ja-JP",
    "ko-KR",
    "fr-FR",
    "es-ES",
    "it-IT",
]

TARGET_FIELDS = "id|key|zh-CN|en-US|zh-TW|de-DE|ja-JP|ko-KR|fr-FR|es-ES|it-IT|ignored"
MAPPED_TARGET_FIELDS = TEMPLATE_HEADERS[:]
COLUMN_SAMPLE_LIMIT = int(os.getenv("CSV_COLUMN_SAMPLE_LIMIT", "8"))
ROW_CHUNK_SIZE = int(os.getenv("CSV_EXTRACTION_CHUNK_SIZE", "30"))
KEY_PATTERN = re.compile(r"^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$")
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{4,}$")


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def _read_text(relative_path: str) -> str:
    return (_repo_root() / relative_path).read_text(encoding="utf-8")


def _shorten(content: str) -> str:
    lines = [line for line in content.splitlines() if line.strip()]
    return "\n".join(lines[:80])


def _json_row_template(indent: str = "  ") -> str:
    return ",\n".join(f'{indent}"{header}": "string"' for header in TEMPLATE_HEADERS)


def _safe_cell(value: str) -> str:
    return value.replace("\ufeff", "").strip()


def _contains_chinese(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text))


def _contains_japanese(text: str) -> bool:
    return bool(re.search(r"[\u3040-\u30ff]", text))


def _contains_korean(text: str) -> bool:
    return bool(re.search(r"[\uac00-\ud7af]", text))


def _contains_latin(text: str) -> bool:
    return bool(re.search(r"[A-Za-z]", text))


def _column_hints(samples: List[str]) -> List[str]:
    non_empty = [sample for sample in samples if sample]
    if not non_empty:
        return ["all_empty_samples"]

    hints: List[str] = []
    chinese_count = sum(1 for sample in non_empty if _contains_chinese(sample))
    japanese_count = sum(1 for sample in non_empty if _contains_japanese(sample))
    korean_count = sum(1 for sample in non_empty if _contains_korean(sample))
    latin_count = sum(1 for sample in non_empty if _contains_latin(sample))
    key_like_count = sum(1 for sample in non_empty if KEY_PATTERN.match(sample))
    id_like_count = sum(1 for sample in non_empty if ID_PATTERN.match(sample))
    long_text_count = sum(1 for sample in non_empty if len(sample) >= 16)

    if key_like_count >= max(2, len(non_empty) // 2):
        hints.append("looks_like_dotted_key")
    if id_like_count >= max(2, len(non_empty) // 2):
        hints.append("looks_like_identifier")
    if chinese_count >= max(2, len(non_empty) // 2):
        hints.append("contains_chinese_text")
    if japanese_count >= max(2, len(non_empty) // 2):
        hints.append("contains_japanese_text")
    if korean_count >= max(2, len(non_empty) // 2):
        hints.append("contains_korean_text")
    if latin_count >= max(2, len(non_empty) // 2):
        hints.append("contains_latin_text")
    if long_text_count >= max(2, len(non_empty) // 2):
        hints.append("contains_sentence_like_values")

    return hints or ["mixed_or_unclear"]


def prepare_csv_document(csv_text: str) -> Dict[str, Any]:
    reader = csv.reader(io.StringIO(csv_text))
    parsed_rows = [row for row in reader]
    if not parsed_rows:
        return {
            "headers": [],
            "columns": [],
            "rows": [],
            "rowCount": 0,
            "chunkSize": ROW_CHUNK_SIZE,
        }

    max_columns = max(len(row) for row in parsed_rows)
    raw_headers = parsed_rows[0] + [""] * (max_columns - len(parsed_rows[0]))
    data_rows = parsed_rows[1:]

    columns: List[Dict[str, Any]] = []
    for index in range(max_columns):
        raw_header = _safe_cell(raw_headers[index]) if index < len(raw_headers) else ""
        display_header = raw_header or f"未命名列{index + 1}"
        column_id = f"col_{index + 1}"

        samples: List[str] = []
        non_empty_count = 0
        for row in data_rows:
            value = _safe_cell(row[index]) if index < len(row) else ""
            if value:
                non_empty_count += 1
                if len(samples) < COLUMN_SAMPLE_LIMIT:
                    samples.append(value)

        columns.append(
            {
                "columnId": column_id,
                "columnIndex": index + 1,
                "header": display_header,
                "rawHeader": raw_header,
                "nonEmptyCount": non_empty_count,
                "sampleValues": samples,
                "hints": _column_hints(samples),
            }
        )

    rows: List[Dict[str, Any]] = []
    for row_index, row in enumerate(data_rows, start=2):
        values = {
            column["columnId"]: _safe_cell(row[column["columnIndex"] - 1])
            if column["columnIndex"] - 1 < len(row)
            else ""
            for column in columns
        }
        rows.append({"sourceRowNumber": row_index, "values": values})

    return {
        "headers": [column["header"] for column in columns],
        "columns": columns,
        "rows": rows,
        "rowCount": len(rows),
        "chunkSize": ROW_CHUNK_SIZE,
    }


def _mapping_system_prompt() -> str:
    return f"""你是 Language Admin 的“列识别器”。

你的任务不是提取整张表，而是先根据“列名 + 列样本 + 列提示”判断原始 CSV 每一列最应该映射到哪个标准字段。
标准字段只有：
{",".join(TEMPLATE_HEADERS)}

返回必须是合法 JSON，结构必须为：
{{
  "fieldSelection": {{
    "id": "col_x 或空字符串",
    "key": "col_x 或空字符串",
    "zh-CN": "col_x 或空字符串",
    "en-US": "col_x 或空字符串",
    "zh-TW": "col_x 或空字符串",
    "de-DE": "col_x 或空字符串",
    "ja-JP": "col_x 或空字符串",
    "ko-KR": "col_x 或空字符串",
    "fr-FR": "col_x 或空字符串",
    "es-ES": "col_x 或空字符串",
    "it-IT": "col_x 或空字符串"
  }},
  "mappings": [
    {{"sourceColumn": "必须为 col_x", "targetField": "{TARGET_FIELDS}", "reason": "string"}}
  ],
  "warnings": [
    {{"level": "info|warning|error", "message": "string"}}
  ]
}}

规则：
1. 每个 sourceColumn 都要出现在 mappings 中。
2. 每个标准字段最多选择一个主列；未被选中的候选列应映射为 ignored，并在 reason 中说明是次优列、草稿列或冲突列。
3. 可以根据列名、样本值和 hints 综合判断，不能只看表头。
4. zh-CN 别名优先级：zh-CN / zhcn > CN / 中文 / 简体；SC 只能在内容明显是简体中文时才映射到 zh-CN。
5. en-US 优先级：含“终稿”最高；其次是 Proofreading 且不含“终稿”；草稿/初稿/待润色降权。
6. 不确定时可以留空，不要乱猜。
7. 不要输出 Markdown、解释文字或代码块。"""


def build_column_mapping_prompt(file_name: str, document: Dict[str, Any]) -> tuple[str, str]:
    template_csv = _read_text(".cursor/language-admin-be/assets/language-update-template.csv")
    column_profiles = json.dumps(document["columns"], ensure_ascii=False, indent=2)

    user_prompt = f"""文件名：{file_name}

标准模板示例：
{template_csv}

本次只做第一阶段：列识别，不做逐行提取。

CSV 基本信息：
- 数据行数：{document["rowCount"]}
- 列数：{len(document["columns"])}

列画像（请重点参考 sampleValues 与 hints，而不是只看 header）：
{column_profiles}
"""

    return _mapping_system_prompt(), user_prompt


def _chunk_system_prompt() -> str:
    return f"""你是 Language Admin 的“逐行标准化器”。

你会收到：
1. 已确认的字段映射 fieldSelection
2. 当前批次的原始行数据

你要把当前批次里真正的文案数据行转成标准 rows。

输出必须是合法 JSON，结构必须为：
{{
  "rows": [
    {{
{_json_row_template("      ")}
    }}
  ],
  "warnings": [
    {{"level": "info|warning|error", "message": "string"}}
  ]
}}

规则：
1. 每个输出 row 必须包含全部标准字段，缺失值填空字符串。
2. 严格优先使用给定的 fieldSelection，不要重新发明新的映射关系。
3. 空行、分组行、标题行、说明行、统计行不要输出到 rows。
4. 如果某一行被跳过，可在 warnings 中记录原因，但 warnings 不要重复刷屏。
5. 不要编造 key、id 或翻译内容。
6. 输出行顺序必须与输入 chunk 中的原始顺序一致。
7. 不要输出 Markdown、解释文字或代码块。"""


def build_row_extraction_prompt(
    file_name: str,
    document: Dict[str, Any],
    field_selection: Dict[str, str],
    mappings: List[Dict[str, Any]],
    chunk_rows: List[Dict[str, Any]],
    chunk_index: int,
    chunk_count: int,
) -> tuple[str, str]:
    selected_ids = sorted({column_id for column_id in field_selection.values() if column_id})
    selected_columns = [
        column for column in document["columns"] if column["columnId"] in selected_ids
    ]
    selected_column_ids = {column["columnId"] for column in selected_columns}
    selected_rows = []
    for row in chunk_rows:
        selected_rows.append(
            {
                "sourceRowNumber": row["sourceRowNumber"],
                "values": {
                    key: value
                    for key, value in row["values"].items()
                    if key in selected_column_ids
                },
            }
        )

    user_prompt = f"""文件名：{file_name}
当前为第 {chunk_index}/{chunk_count} 批。

已确认字段映射 fieldSelection：
{json.dumps(field_selection, ensure_ascii=False, indent=2)}

映射摘要：
{json.dumps(mappings, ensure_ascii=False, indent=2)}

本批次会用到的源列：
{json.dumps(selected_columns, ensure_ascii=False, indent=2)}

待标准化的原始行：
{json.dumps(selected_rows, ensure_ascii=False, indent=2)}
"""

    return _chunk_system_prompt(), user_prompt


def normalize_mapping_payload(
    payload: Dict[str, Any], document: Dict[str, Any]
) -> Dict[str, Any]:
    columns = document["columns"]
    alias_to_column: Dict[str, Dict[str, Any]] = {}
    for column in columns:
        aliases = {
            column["columnId"],
            column["header"],
            column["rawHeader"],
            f"col_{column['columnIndex']}",
        }
        for alias in aliases:
            normalized_alias = alias.strip()
            if normalized_alias:
                alias_to_column[normalized_alias] = column

    raw_mappings = payload.get("mappings", [])
    mapping_by_column_id: Dict[str, Dict[str, Any]] = {}
    normalized_warnings: List[Dict[str, str]] = []
    for item in payload.get("warnings", []):
        if not isinstance(item, dict):
            continue
        level = item.get("level", "info")
        if level not in {"info", "warning", "error"}:
            level = "info"
        normalized_warnings.append({"level": level, "message": str(item.get("message", ""))})

    for item in raw_mappings:
        if not isinstance(item, dict):
            continue
        source_name = str(item.get("sourceColumn", "")).strip()
        column = alias_to_column.get(source_name)
        if not column:
            continue
        target_field = str(item.get("targetField", "ignored")).strip()
        if target_field not in TEMPLATE_HEADERS and target_field != "ignored":
            target_field = "ignored"
        mapping_by_column_id[column["columnId"]] = {
            "sourceColumnId": column["columnId"],
            "sourceColumn": f"{column['columnId']}（{column['header']}）",
            "targetField": target_field,
            "reason": str(item.get("reason", "未提供原因")).strip() or "未提供原因",
        }

    for column in columns:
        if column["columnId"] not in mapping_by_column_id:
            mapping_by_column_id[column["columnId"]] = {
                "sourceColumnId": column["columnId"],
                "sourceColumn": f"{column['columnId']}（{column['header']}）",
                "targetField": "ignored",
                "reason": "模型未返回该列映射，默认忽略",
            }

    field_selection = {field: "" for field in TEMPLATE_HEADERS}
    raw_selection = payload.get("fieldSelection", {})
    if isinstance(raw_selection, dict):
        for field in TEMPLATE_HEADERS:
            candidate = str(raw_selection.get(field, "")).strip()
            if candidate in alias_to_column:
                field_selection[field] = alias_to_column[candidate]["columnId"]

    for mapping in mapping_by_column_id.values():
        target_field = mapping["targetField"]
        if target_field in TEMPLATE_HEADERS and not field_selection[target_field]:
            field_selection[target_field] = mapping["sourceColumnId"]

    return {
        "fieldSelection": field_selection,
        "mappings": [mapping_by_column_id[column["columnId"]] for column in columns],
        "warnings": normalized_warnings,
    }


def chunk_document_rows(document: Dict[str, Any]) -> List[List[Dict[str, Any]]]:
    rows = document["rows"]
    chunk_size = max(1, int(document.get("chunkSize", ROW_CHUNK_SIZE)))
    return [rows[index : index + chunk_size] for index in range(0, len(rows), chunk_size)]
