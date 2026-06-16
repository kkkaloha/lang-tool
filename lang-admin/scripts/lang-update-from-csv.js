#!/usr/bin/env node
/**
 * Read language-update-template-shaped CSV: update entries + auto-create leaf by key when id empty.
 *
 * Usage (repo root):
 *   export LANG_USER_TOKEN="..."
 *   node .agents/skills/language-admin/scripts/lang-update-from-csv.js --files "./path.csv"
 *   node .agents/skills/language-admin/scripts/lang-update-from-csv.js --files "./path.csv" --confirm
 *
 * Optional: --rootParentId 3839  (商城文案树根，默认 3839)
 * Optional: --noWriteBack       (confirm 成功后不写回 CSV，默认写回原文件)
 *
 * Rules: see update_csv/SKILL.md — empty id + key triggers auto create + PUT + writeBack.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

const TEMPLATE_HEADERS = ['id', 'key', 'zh-CN', 'en-US', 'zh-TW', 'de-DE', 'ja-JP', 'ko-KR', 'fr-FR', 'es-ES', 'it-IT'];

const LOCALES = TEMPLATE_HEADERS.slice(2);
const DEFAULT_ROOT_PARENT_ID = 3839;

function csvEscape(v = '') {
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function parseCsv(text) {
  const rows = [];
  const lines = text.split(/\n/);
  for (const line of lines) {
    if (line === '') continue;
    const row = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i += 1) {
      const c = line[i];
      if (inQ) {
        if (c === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else {
            inQ = false;
          }
        } else {
          cur += c;
        }
      } else if (c === '"') {
        inQ = true;
      } else if (c === ',') {
        row.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function csvRowsFromFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const stripBom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return parseCsv(stripBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
}

function extractCreatedId(json) {
  const d = json?.data;
  if (d === null || d === undefined) return null;
  if (typeof d.id !== 'undefined' && d.id !== null) return Number(d.id);
  if (typeof d.node_id !== 'undefined' && d.node_id !== null) return Number(d.node_id);
  if (d.node && typeof d.node.id !== 'undefined') return Number(d.node.id);
  return null;
}

async function queryChildrenPage(apiBase, headers, parentId, type, pageNumber, pageSize) {
  const payload = {
    type,
    parent_id: parentId,
    sort_method: 1,
    page_number: pageNumber,
    page_size: pageSize,
  };
  const { status, json } = await callJson(`${apiBase}/nodes/query`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!(status === 200 && json?.code === 0)) {
    throw new Error(`nodes/query failed: ${JSON.stringify(json)}`);
  }
  const list = Array.isArray(json?.data?.list) ? json.data.list : [];
  const totalPage = Number(json?.data?.total_page || 1);
  return { list, totalPage };
}

async function queryAllChildren(apiBase, headers, parentId, type) {
  const pageSize = 100;
  let pageNumber = 1;
  const out = [];
  while (true) {
    const { list, totalPage } = await queryChildrenPage(apiBase, headers, parentId, type, pageNumber, pageSize);
    out.push(...list);
    if (pageNumber >= totalPage) break;
    pageNumber += 1;
  }
  return out;
}

async function postNode(apiBase, headers, parentId, name, nodeType) {
  const body = { name, type: nodeType, parent_id: String(parentId) };
  return callJson(`${apiBase}/nodes`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

const keyToLeafIdCache = new Map();

async function ensureLeafIdForKey(key, rootParentId, apiBase, headers, dryRun) {
  if (keyToLeafIdCache.has(key)) return keyToLeafIdCache.get(key);

  const segments = key.split('.').filter((s) => s.length > 0);
  if (segments.length === 0) throw new Error(`Invalid key: "${key}"`);

  let parentId = rootParentId;

  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    const paths = await queryAllChildren(apiBase, headers, parentId, 'path');
    let node = paths.find((n) => n.name === seg);
    if (!node) {
      if (dryRun) {
        keyToLeafIdCache.set(key, null);
        return null;
      }
      const { status, json } = await postNode(apiBase, headers, parentId, seg, 'path');
      if (!(status === 200 && json?.code === 0)) {
        throw new Error(`Create path "${seg}" under ${parentId} failed: ${JSON.stringify(json)}`);
      }
      const nid = extractCreatedId(json);
      if (!nid || nid <= 0) throw new Error(`Create path missing id: ${JSON.stringify(json)}`);
      node = { id: nid, name: seg };
    }
    parentId = Number(node.id);
  }

  const leafName = segments[segments.length - 1];
  const entries = await queryAllChildren(apiBase, headers, parentId, 'entry');
  let leaf = entries.find((n) => n.name === leafName);
  if (!leaf) {
    if (dryRun) {
      keyToLeafIdCache.set(key, null);
      return null;
    }
    const { status, json } = await postNode(apiBase, headers, parentId, leafName, 'entry');
    if (!(status === 200 && json?.code === 0)) {
      throw new Error(`Create entry "${leafName}" under ${parentId} failed: ${JSON.stringify(json)}`);
    }
    const nid = extractCreatedId(json);
    if (!nid || nid <= 0) throw new Error(`Create entry missing id: ${JSON.stringify(json)}`);
    leaf = { id: nid, name: leafName };
  }

  const leafId = Number(leaf.id);
  keyToLeafIdCache.set(key, leafId);
  return leafId;
}

function validateHeader(rows) {
  if (rows.length < 1) throw new Error('CSV is empty');
  const header = rows[0].map((h) => String(h).trim());
  const missing = TEMPLATE_HEADERS.filter((h) => !header.includes(h));
  if (missing.length) {
    throw new Error(`Missing template columns: ${missing.join(', ')}. Expected: ${TEMPLATE_HEADERS.join(', ')}`);
  }
  return Object.fromEntries(TEMPLATE_HEADERS.map((h) => [h, header.indexOf(h)]));
}

function collectRows(rows, colIndex) {
  const payloadEntries = [];
  const skippedInvalid = [];
  const newKeyRows = [];

  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    if (!cells || cells.every((c) => String(c).trim() === '')) continue;

    const idRaw = String(cells[colIndex.id] ?? '').trim();
    const key = String(cells[colIndex.key] ?? '').trim();
    if (!key) {
      skippedInvalid.push({ line: r + 1, reason: 'empty key' });
      continue;
    }

    const nodeId = idRaw ? Number(idRaw) : NaN;
    const hasId = idRaw && Number.isInteger(nodeId) && nodeId > 0;

    if (!hasId) {
      newKeyRows.push({ rowIndex: r, key, cells });
      continue;
    }

    for (const loc of LOCALES) {
      const content = cells[colIndex[loc]];
      const s = content === undefined || content === null ? '' : String(content);
      if (s.trim() === '') continue;
      payloadEntries.push({
        node_id: nodeId,
        language: loc,
        content: s,
      });
    }
  }

  return { payloadEntries, newKeyRows, skippedInvalid };
}

function padRowsToHeaderWidth(rows, headerLen) {
  for (let r = 0; r < rows.length; r += 1) {
    while (rows[r].length < headerLen) rows[r].push('');
  }
}

async function processFile(abs, args, confirm, rootParentId) {
  keyToLeafIdCache.clear();
  const rows = csvRowsFromFile(abs);
  const colIndex = validateHeader(rows);
  padRowsToHeaderWidth(rows, rows[0].length);

  const { payloadEntries, newKeyRows, skippedInvalid } = collectRows(rows, colIndex);

  const created = [];

  if (newKeyRows.length > 0 && confirm) {
    const { apiBase, headers } = buildApiContext(args);
    for (const item of newKeyRows) {
      const leafId = await ensureLeafIdForKey(item.key, rootParentId, apiBase, headers, false);
      rows[item.rowIndex][colIndex.id] = String(leafId);
      created.push({ key: item.key, id: leafId, line: item.rowIndex + 1 });

      for (const loc of LOCALES) {
        const content = item.cells[colIndex[loc]];
        const s = content === undefined || content === null ? '' : String(content);
        if (s.trim() === '') continue;
        payloadEntries.push({
          node_id: leafId,
          language: loc,
          content: s,
        });
      }
    }
  } else if (newKeyRows.length > 0 && !confirm) {
    for (const item of newKeyRows) {
      created.push({
        key: item.key,
        id: null,
        line: item.rowIndex + 1,
        note: 'would create path/entry then PUT locales',
      });
    }
  }

  return {
    abs,
    rows,
    colIndex,
    payloadEntries,
    newKeyRows,
    skippedInvalid,
    created,
  };
}

function writeCsvFile(abs, rows) {
  const lines = rows.map((cells) => cells.map((c) => csvEscape(c ?? '')).join(','));
  const bom = '\uFEFF';
  fs.writeFileSync(abs, bom + lines.join('\n') + '\n', 'utf8');
}

async function main() {
  const args = parseArgs(process.argv);
  const filesRaw = String(args.files || '').trim();
  if (!filesRaw) throw new Error('Missing --files "./path/to.csv"');

  const files = filesRaw
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);
  const confirm = Boolean(args.confirm);
  const noWriteBack = Boolean(args.noWriteBack);
  const rootParentId = Number(args.rootParentId || DEFAULT_ROOT_PARENT_ID);
  if (!Number.isInteger(rootParentId) || rootParentId <= 0) {
    throw new Error('Invalid --rootParentId');
  }

  const results = [];
  let totalPayload = [];

  for (const file of files) {
    const abs = path.isAbsolute(file) ? file : path.join(process.cwd(), file);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);

    const result = await processFile(abs, args, confirm, rootParentId);
    results.push(result);
    totalPayload = totalPayload.concat(result.payloadEntries);
  }

  const allCreated = results.flatMap((r) => r.created);
  const allSkipped = results.flatMap((r) => r.skippedInvalid);
  const allNewKeys = results.flatMap((r) => r.newKeyRows);

  console.log(
    JSON.stringify(
      {
        mode: confirm ? 'confirm' : 'dry-run',
        rootParentId,
        summary: {
          totalEntryOperations: totalPayload.length,
          newKeyRows: allNewKeys.length,
          skippedInvalidRows: allSkipped.length,
          files: results.map((r) => ({
            path: r.abs,
            entryOps: r.payloadEntries.length,
            newKeys: r.newKeyRows.length,
          })),
        },
        createdOrWouldCreate: allCreated,
        skippedInvalid: allSkipped,
      },
      null,
      2
    )
  );

  if (confirm && totalPayload.length === 0 && allNewKeys.length === 0) {
    console.error('[warn] No entry operations and no new keys.');
    process.exit(0);
  }

  if (!confirm) {
    console.error(
      '[dry-run] No API calls. Re-run with --confirm to create missing nodes + PUT entries + write back ids'
    );
    process.exit(0);
  }

  if (totalPayload.length === 0) {
    console.error('[info] No locale cells to PUT (all empty). Writing back ids only if new keys were created.');
  }

  const { apiBase, headers, projectId } = buildApiContext(args);

  if (totalPayload.length > 0) {
    const payload = { entries: totalPayload };
    const { status, json } = await callJson(`${apiBase}/nodes/batch/entries`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
    });

    console.log(
      JSON.stringify(
        {
          success: status === 200 && json?.code === 0,
          projectId,
          endpoint: `${apiBase}/nodes/batch/entries`,
          entriesCount: totalPayload.length,
          response: json,
        },
        null,
        2
      )
    );

    if (!(status === 200 && json?.code === 0)) process.exit(1);
  }

  if (!noWriteBack && allNewKeys.length > 0) {
    for (const result of results) {
      if (result.newKeyRows.length === 0) continue;
      writeCsvFile(result.abs, result.rows);
      console.error(`[writeBack] ${result.abs}`);
    }
  }

  if (noWriteBack && allNewKeys.length > 0) {
    console.error('[info] --noWriteBack: CSV files not modified');
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
