#!/usr/bin/env python3
"""命令行：对需求 CSV 执行 LLM 两阶段提取。"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
from pathlib import Path

from extract import extract_csv_file

REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def _default_out_json(req_dir: str, input_path: Path) -> Path:
    return REPO_ROOT / "workspace" / req_dir / f"{input_path.stem}-llm-extraction.json"


def main() -> None:
    parser = argparse.ArgumentParser(description="LLM 两阶段 CSV 文案提取")
    parser.add_argument("--input", required=True, help="输入需求 CSV 路径")
    parser.add_argument("--req-dir", required=True, help="workspace 子目录名（REQ_DIR）")
    parser.add_argument(
        "--out-json",
        help="输出 JSON 路径（默认 workspace/<req-dir>/<stem>-llm-extraction.json）",
    )
    parser.add_argument(
        "--write-csv",
        action="store_true",
        help="同时写出标准宽表 CSV（调用 scripts/extraction-json-to-csv.js）",
    )
    args = parser.parse_args()

    logging.basicConfig(
        level=os.getenv("LLM_EXTRACT_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s [llm-extract] %(message)s",
    )

    input_path = Path(args.input).expanduser().resolve()
    if not input_path.is_file():
        print(f"输入文件不存在: {input_path}", file=sys.stderr)
        sys.exit(1)

    req_dir = args.req_dir.strip()
    out_dir = REPO_ROOT / "workspace" / req_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    out_json = Path(args.out_json).expanduser() if args.out_json else _default_out_json(req_dir, input_path)
    out_json.parent.mkdir(parents=True, exist_ok=True)

    print(f"提取中: {input_path.name} (LLM_PROVIDER={os.getenv('LLM_PROVIDER', 'ollama')})")
    result = extract_csv_file(input_path)
    out_json.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"JSON: {out_json}")

    rows = len(result.get("rows", []))
    warnings = len(result.get("warnings", []))
    print(f"完成: {rows} 行, {warnings} 条 warnings")
    print(result.get("fileSummary", ""))

    if args.write_csv:
        out_csv = out_dir / f"{input_path.stem}-llm-extraction.csv"
        import subprocess

        subprocess.run(
            [
                "node",
                str(REPO_ROOT / "scripts" / "extraction-json-to-csv.js"),
                "--json",
                str(out_json),
                "--out",
                str(out_csv),
            ],
            check=True,
        )
        print(f"CSV: {out_csv}")

    if rows == 0:
        sys.exit(2)


if __name__ == "__main__":
    main()
