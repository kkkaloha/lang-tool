#!/usr/bin/env node
/**
 * 将 LLM 提取 JSON（services/llm-extract 输出）转为标准宽表 CSV。
 *
 *   node scripts/extraction-json-to-csv.js \
 *     --json ./workspace/demo/foo-llm-extraction.json \
 *     --out ./workspace/demo/foo-llm-extraction.csv
 */
const fs = require('fs');
const path = require('path');

const TEMPLATE_HEADERS = [
  'id', 'key', 'zh-CN', 'en-US', 'zh-TW', 'de-DE', 'ja-JP', 'ko-KR', 'fr-FR', 'es-ES', 'it-IT',
];

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (!key.startsWith('--')) continue;
    const k = key.slice(2);
    if (!next || next.startsWith('--')) args[k] = true;
    else {
      args[k] = next;
      i += 1;
    }
  }
  return args;
}

function escapeCsvCell(value) {
  const text = value == null ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function main() {
  const args = parseArgs(process.argv);
  const jsonPath = args.json;
  const outPath = args.out;
  if (!jsonPath || !outPath) {
    console.error('Usage: node extraction-json-to-csv.js --json <path> --out <path>');
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const rows = Array.isArray(payload.rows) ? payload.rows : [];

  const lines = [TEMPLATE_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(TEMPLATE_HEADERS.map((h) => escapeCsvCell(row[h] || '')).join(','));
  }

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');

  const summaryPath = outPath.replace(/\.csv$/i, '.parse_summary.json');
  const summary = {
    fileName: payload.fileName || path.basename(jsonPath),
    fileSummary: payload.fileSummary || '',
    rowCount: rows.length,
    mappings: payload.mappings || [],
    warnings: payload.warnings || [],
    lookupItemCount: Array.isArray(payload.lookupItems) ? payload.lookupItems.length : 0,
    sourceJson: path.resolve(jsonPath),
  };
  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({ outCsv: path.resolve(outPath), parseSummary: path.resolve(summaryPath), rows: rows.length }));
}

main();
