#!/usr/bin/env node
/**
 * Parse 需求文档1 / 2 / 3（分别对应 GO 线 / ACE / 会议线）requirement CSVs into language-update-template shape:
 * id, key, zh-CN, en-US, zh-TW, de-DE, ja-JP, ko-KR, fr-FR, es-ES, it-IT
 *
 * 编号对照：需求文档1 = GO 线；需求文档2 = ACE；需求文档3 = 会议线（与 SKILL.md「编号对照」一致）。
 *
 * - Multiple keys in one cell (newline-separated) ↔ same line count in each locale column (paired by index).
 * - 需求文档1（GO）: collections.* keys + node id from file.
 * - 需求文档2（ACE）: current doc has no 词条KEY column → key/id empty; split rows by EN line count when multi-line.
 * - 需求文档3（会议线）: key/id empty; zh-CN not in source → empty; optional DE SEO column ignored (use DE).
 * - **H tag**：需求文档1 用 `H tag`，需求文档2 用 `H Tag for 开发`，需求文档3 无该列则空；多 key 拆行时与 key 行对齐或单行复用到各行。
 * - **同一单元格多行**：`词条 Key` 用换行写 N 行时，输出 N 条记录；`词条 ID`、各语种、H tag 均按**行号**与第 i 个 key 对齐（需求文档2 则以 EN 列非空行数 N 拆 N 条）。
 * - **source**：`需求文档简称|源 CSV 文件名|R{表行号}[#{同表拆行序号}]`（表行号与解析后 CSV 行一致：R1=表头，R2=首条数据；同一源表行拆成多条输出时带 #1/#2…）。
 *
 * Usage (from repo root):
 *   node .agent/skills/language-admin/scripts/parse-requirement-docs-to-template.js \
 *     --go "./path/to/doc1.csv" \
 *     --ace "./path/to/doc2.csv" \
 *     --meeting "./path/to/doc3.csv" \
 *     --out "./public/locales/language-admin/需求文档汇总/education_pages_lang_admin_template.csv"
 *
 * Default --out (if omitted): public/locales/language-admin/需求文档汇总/education_pages_lang_admin_template.csv
 * (intermediate artifact dir; created if missing).
 *
 * 仅解析需求文档2（ACE）：
 *   --doc2 --ace "./path/to/doc2.csv"
 * 默认 --out（仅传 --doc2 时）：public/locales/language-admin/需求文档2/ace_action_camera_lang_admin_template.csv
 */
const fs = require('fs');
const path = require('path');

const LOCALES = ['zh-CN', 'en-US', 'zh-TW', 'de-DE', 'ja-JP', 'ko-KR', 'fr-FR', 'es-ES', 'it-IT'];

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const t = argv[i];
    if (!t.startsWith('--')) continue;
    const key = t.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) args[key] = true;
    else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function normNewlines(s) {
  return String(s ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function splitLines(s) {
  return normNewlines(s)
    .split('\n')
    .map((ln) => ln.trim())
    .filter((ln) => ln.length > 0);
}

function normalizeHeaderName(s) {
  return normNewlines(s ?? '')
    .toLowerCase()
    .replace(/[（(].*?[)）]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
}

function isDottedKeyPath(s) {
  return /^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+){2,}$/.test(String(s ?? '').trim());
}

function isNumericId(s) {
  return /^\d+$/.test(String(s ?? '').trim());
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function parseCsv(content) {
  const rows = [];
  let i = 0;
  let field = '';
  let row = [];
  let inQuotes = false;
  while (i < content.length) {
    const c = content[i];
    if (inQuotes) {
      if (c === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && content[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

/** Align H tag to n output rows: same line count as keys, or one value repeated, or empty. */
function expandHtag(hTagCell, n) {
  if (n < 1) return [];
  const t = normNewlines(hTagCell ?? '').trim();
  if (!t) return Array(n).fill('');
  const lines = splitLines(t);
  if (lines.length === n) return lines;
  if (lines.length === 1) return Array(n).fill(lines[0]);
  if (lines.length > n) return lines.slice(0, n);
  const out = lines.slice();
  while (out.length < n) out.push('');
  return out;
}

function expandGo(keys, ids, langCells, hTagCell) {
  const keyLineCount = keys.length;
  const pairs = keys
    .map((key, i) => ({ key: String(key ?? '').trim(), id: ids[i] || '', orig: i }))
    .filter((p) => p.key.startsWith('collections.'));
  const k = pairs.map((p) => p.key);
  const idAligned = pairs.map((p) => p.id);
  if (k.length === 0) return [];

  if (k.length === 1) {
    const origIdx = pairs[0].orig;
    const row = {
      key: k[0],
      id: idAligned[0] || '',
      h_tag: normNewlines(hTagCell ?? '').trim(),
      align_note: '',
    };
    for (const lc of LOCALES) {
      const lines = splitLines(langCells[lc] ?? '');
      row[lc] = keyLineCount > 1 ? (lines[origIdx] ?? '') : normNewlines(langCells[lc] ?? '').trim();
    }
    return [row];
  }

  const n = k.length;
  const hTags = expandHtag(hTagCell, n);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const origIdx = pairs[i].orig;
    const row = { key: k[i], id: idAligned[i] || '', h_tag: hTags[i] ?? '', align_note: '' };
    const notes = [];
    for (const lc of LOCALES) {
      const lines = splitLines(langCells[lc] ?? '');
      row[lc] = lines[origIdx] ?? '';
      if (lines.length > 0 && lines.length !== keyLineCount) notes.push(`${lc}:${lines.length}`);
    }
    if (notes.length) row.align_note = `多语行数不一致:${notes.join(',')};预期:${keyLineCount}`;
    out.push(row);
  }
  return out;
}

function expandAce(langCells, hTagCell) {
  const en = normNewlines(langCells['en-US'] ?? '').trim();
  if (!en) return [];
  const enLines = splitLines(langCells['en-US']);
  const n = Math.max(1, enLines.length);
  const hTags = expandHtag(hTagCell, n);
  const per = {};
  for (const lc of LOCALES) {
    per[lc] = splitLines(langCells[lc] ?? '');
  }
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const row = {
      key: '',
      id: '',
      h_tag: hTags[i] ?? '',
      align_note: '缺少key：请在代码仓库或Language Admin反查补全',
    };
    const notes = [];
    for (const lc of LOCALES) {
      const lines = per[lc];
      if (n === 1) row[lc] = normNewlines(langCells[lc] ?? '').trim();
      else row[lc] = lines[i] ?? '';
      if (n > 1 && lines.length > 0 && lines.length !== n) notes.push(`${lc}:${lines.length}`);
    }
    if (notes.length) row.align_note += `;多语行数不一致:${notes.join(',')};预期:${n}`;
    if (n > 1) row.align_note += ';根据多行单元格推测为多条文案';
    out.push(row);
  }
  return out;
}

function expandAceWithKeys(keys, ids, langCells, hTagCell) {
  const n = keys.length;
  if (n === 0) return [];
  const hTags = expandHtag(hTagCell, n);
  const per = {};
  for (const lc of LOCALES) {
    per[lc] = splitLines(langCells[lc] ?? '');
  }
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const row = {
      key: keys[i] || '',
      id: ids[i] || '',
      h_tag: hTags[i] ?? '',
      align_note: '',
    };
    const notes = [];
    for (const lc of LOCALES) {
      const lines = per[lc];
      row[lc] = n === 1 ? normNewlines(langCells[lc] ?? '').trim() : (lines[i] ?? '');
      if (n > 1 && lines.length > 0 && lines.length !== n) notes.push(`${lc}:${lines.length}`);
    }
    if (notes.length) row.align_note = `多语行数不一致:${notes.join(',')};预期:${n}`;
    out.push(row);
  }
  return out;
}

function looksLikeNonCopyForAce(category, enText) {
  const c = normNewlines(category ?? '')
    .trim()
    .toLowerCase();
  const e = normNewlines(enText ?? '').trim();
  // URL slug / pure URL are routing assets, not copy rows.
  if (c.includes('url slug')) return true;
  if (c.includes('meta title')) return true;
  if (c.includes('meta description')) return true;
  if (/^https?:\/\//i.test(e)) return true;
  if (/^store\.insta360\.com\//i.test(e)) return true;
  return false;
}

function readFile(p) {
  return fs.readFileSync(p, 'utf8');
}

function resolveInputPath(root, argValue) {
  if (!argValue || argValue === true) return '';
  if (path.isAbsolute(argValue)) return argValue;
  return path.resolve(root, String(argValue).replace(/^\.\//, ''));
}

function assertFileExists(filePath, flagName) {
  if (!filePath) {
    throw new Error(`Missing required argument --${flagName}`);
  }
  if (!fs.existsSync(filePath)) {
    throw new Error(`Input file not found for --${flagName}: ${filePath}`);
  }
}

/** source：文档-行，便于回溯源表。同表行拆多条时 totalSubs>1 则带 #子序号 */
function buildSource(docLabel, filePath, csvRowIndex, totalSubs, subIndex) {
  const base = path.basename(filePath);
  const r = csvRowIndex + 1;
  let ref = `${docLabel}|${base}|R${r}`;
  if (totalSubs > 1) ref += `#${subIndex}`;
  return ref;
}

function firstHeaderIndex(headers, candidates) {
  for (const c of candidates) {
    const idx = headers.indexOf(c);
    if (idx >= 0) return idx;
  }
  return -1;
}

function firstHeaderByIncludes(headers, keywords) {
  const normalizedKeywords = keywords.map((k) => normalizeHeaderName(k));
  for (let i = 0; i < headers.length; i += 1) {
    const h = normalizeHeaderName(headers[i]);
    if (!h) continue;
    for (const kw of normalizedKeywords) {
      if (!kw) continue;
      if (h.includes(kw)) return i;
    }
  }
  return -1;
}

function detectLocaleColumn(headers, locale) {
  const byLocale = {
    'zh-CN': {
      exact: [/\bzh[\s_-]*cn\b/i],
      aliases: [/\bcn\b/i, /中文|简体|簡體/i],
    },
    'en-US': {
      exact: [/\ben[\s_-]*us\b/i],
      aliases: [/\ben\b/i, /英文/i],
    },
    'zh-TW': {
      exact: [/\bzh[\s_-]*tw\b/i],
      aliases: [/\btw\b/i, /\bcht\b/i, /繁体|繁體|台灣|台湾/i],
    },
    'de-DE': {
      exact: [/\bde[\s_-]*de\b/i],
      aliases: [/\bde\b/i, /德语|德文|german/i],
    },
    'ja-JP': {
      exact: [/\bja[\s_-]*jp\b/i],
      aliases: [/\bjp\b/i, /\bja\b/i, /日语|日文|japanese/i],
    },
    'ko-KR': {
      exact: [/\bko[\s_-]*kr\b/i],
      aliases: [/\bkr\b/i, /\bko\b/i, /韩语|韓語|korean/i],
    },
    'fr-FR': {
      exact: [/\bfr[\s_-]*fr\b/i],
      aliases: [/\bfr\b/i, /法语|法文|french/i],
    },
    'es-ES': {
      exact: [/\bes[\s_-]*es\b/i],
      aliases: [/\bes\b/i, /西语|西文|spanish/i],
    },
    'it-IT': {
      exact: [/\bit[\s_-]*it\b/i],
      aliases: [/\bit\b/i, /意语|意大利语|意大利文|italian/i],
    },
  };
  const conf = byLocale[locale];
  if (!conf) return { idx: -1, ambiguous: false };

  const qualityFinal = /proofread|final|终稿|最終|最终|定稿|上线|上線/i;
  const qualityDraft = /draft|草稿|初稿|待润色|待潤色/i;

  let best = { idx: -1, score: -999 };
  let second = { idx: -1, score: -999 };

  for (let i = 0; i < headers.length; i += 1) {
    const raw = String(headers[i] ?? '').trim();
    if (!raw) continue;
    let score = -999;

    const exactHit = conf.exact.some((re) => re.test(raw));
    const aliasHit = conf.aliases.some((re) => re.test(raw));
    if (exactHit) score = 100;
    else if (aliasHit) score = 60;
    else continue;

    if (qualityFinal.test(raw)) score += 30;
    if (qualityDraft.test(raw)) score -= 25;

    // Prefer plain locale columns over SEO/meta helper columns.
    if (/seo|meta|slug|url/i.test(raw)) score -= 12;
    // Prefer locale owner/reviewer columns with clear ownership labels.
    if (/@|writer|proofread/i.test(raw)) score += 4;

    if (score > best.score) {
      second = best;
      best = { idx: i, score };
    } else if (score > second.score) {
      second = { idx: i, score };
    }
  }

  if (best.idx < 0) return { idx: -1, ambiguous: false };
  const ambiguous = second.idx >= 0 && best.score - second.score <= 5;
  return { idx: best.idx, ambiguous };
}

function inferColumnIndex(rows, matcher, startRow = 1) {
  if (!rows || rows.length <= startRow) return -1;
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  let best = { idx: -1, ratio: 0, match: 0 };
  for (let c = 0; c < maxCols; c += 1) {
    let nonEmpty = 0;
    let match = 0;
    for (let r = startRow; r < rows.length; r += 1) {
      const cell = rows[r]?.[c];
      const lines = splitLines(cell ?? '');
      if (lines.length === 0) continue;
      nonEmpty += 1;
      if (lines.some((ln) => matcher(ln))) match += 1;
    }
    if (nonEmpty === 0) continue;
    const ratio = match / nonEmpty;
    if (match >= 3 && ratio >= 0.45 && (ratio > best.ratio || (ratio === best.ratio && match > best.match))) {
      best = { idx: c, ratio, match };
    }
  }
  return best.idx;
}

function createDocStats(docLabel, csvRows) {
  return {
    doc: docLabel,
    original_csv_rows: csvRows.length,
    original_data_rows: Math.max(csvRows.length - 1, 0),
    non_copy_rows: 0,
    extracted_node_rows: 0,
    no_key_rows: 0,
  };
}

function trackExtractedRow(stats, row) {
  stats.extracted_node_rows += 1;
  if (!String(row.key ?? '').trim()) stats.no_key_rows += 1;
}

function trackNonCopyRow(stats, sink, payload) {
  stats.non_copy_rows += 1;
  sink.push(payload);
}

function buildRowPreview(row, maxCells = 8) {
  if (!Array.isArray(row) || row.length === 0) return '';
  return row
    .slice(0, maxCells)
    .map((c) => String(c ?? '').trim())
    .join(' | ');
}

function main() {
  const args = parseArgs(process.argv);
  const root = path.resolve(__dirname, '../../../../');
  const doc2Only = args.doc2 === true || args.doc2 === 'true';
  const defaultOutAll = path.join(
    root,
    'public/locales/language-admin/需求文档汇总/education_pages_lang_admin_template.csv'
  );
  const defaultOutAce = path.join(
    root,
    'public/locales/language-admin/需求文档2/ace_action_camera_lang_admin_template.csv'
  );
  const defaultOut = doc2Only ? defaultOutAce : defaultOutAll;
  const outPath = args.out
    ? path.isAbsolute(args.out)
      ? args.out
      : path.resolve(root, args.out.replace(/^\.\//, ''))
    : defaultOut;

  // 需求文档1（GO 线） / 需求文档2（ACE） / 需求文档3（会议线）
  const goPath = resolveInputPath(root, args.go);
  const acePath = resolveInputPath(root, args.ace);
  const mtgPath = resolveInputPath(root, args.meeting);

  if (doc2Only) {
    assertFileExists(acePath, 'ace');
  } else {
    assertFileExists(goPath, 'go');
    assertFileExists(acePath, 'ace');
    assertFileExists(mtgPath, 'meeting');
  }

  const outRows = [];
  const perDocStats = [];
  const nonCopyRows = [];

  if (!doc2Only) {
    const goText = readFile(goPath);
    const goRows = parseCsv(goText.replace(/^\uFEFF/, ''));
    const goStats = createDocStats('需求文档1（GO线）', goRows);
    perDocStats.push(goStats);
    const gh = goRows[0];
    const gIdx = {
      key: firstHeaderByIncludes(gh, ['词条key', '词条 key', '词条路径', '词条path']),
      id: firstHeaderByIncludes(gh, ['词条id', '词条 id', '节点id', 'nodeid']),
      hTag: gh.indexOf('H tag'),
      section: gh.indexOf('Section'),
      cat: gh.indexOf('Category'),
      'zh-CN': gh.indexOf('SC（无blog）'),
      'en-US': gh.indexOf('EN Proofread (终稿）'),
      'zh-TW': gh.indexOf('TW （无blog）'),
      'de-DE': gh.indexOf('DE'),
      'ja-JP': gh.indexOf('JP'),
      'ko-KR': gh.indexOf('KR （无blog）'),
      'fr-FR': gh.indexOf('FR'),
      'es-ES': gh.indexOf('ES （无blog）'),
      'it-IT': gh.indexOf('IT （无blog）'),
    };

    for (let r = 1; r < goRows.length; r += 1) {
      const row = goRows[r];
      if (!row || row.length < 20) {
        trackNonCopyRow(goStats, nonCopyRows, {
          source: buildSource('需求文档1（GO线）', goPath, r, 1, 1),
          doc: '需求文档1（GO线）',
          reason: '空行或列数不足',
          section: row?.[gIdx.section] || '',
          category: row?.[gIdx.cat] || '',
          key_candidate: row?.[gIdx.key] || '',
          id_candidate: row?.[gIdx.id] || '',
          row_preview: buildRowPreview(row),
        });
        continue;
      }
      const keyCell = row[gIdx.key] || '';
      const keys = splitLines(keyCell);
      if (keys.length === 0) {
        trackNonCopyRow(goStats, nonCopyRows, {
          source: buildSource('需求文档1（GO线）', goPath, r, 1, 1),
          doc: '需求文档1（GO线）',
          reason: '缺少可解析key',
          section: row[gIdx.section] || '',
          category: row[gIdx.cat] || '',
          key_candidate: keyCell,
          id_candidate: row[gIdx.id] || '',
          row_preview: buildRowPreview(row),
        });
        continue;
      }
      const idLines = splitLines(row[gIdx.id] || '');
      const ids = keys.map((_, i) => idLines[i] || '');
      const langCells = {};
      for (const lc of LOCALES) langCells[lc] = row[gIdx[lc]] ?? '';
      const hTagCell = gIdx.hTag >= 0 ? (row[gIdx.hTag] ?? '') : '';
      const blocks = expandGo(keys, ids, langCells, hTagCell);
      if (blocks.length === 0) {
        trackNonCopyRow(goStats, nonCopyRows, {
          source: buildSource('需求文档1（GO线）', goPath, r, 1, 1),
          doc: '需求文档1（GO线）',
          reason: 'key存在但不满足输出规则',
          section: row[gIdx.section] || '',
          category: row[gIdx.cat] || '',
          key_candidate: keyCell,
          id_candidate: row[gIdx.id] || '',
          row_preview: buildRowPreview(row),
        });
        continue;
      }
      let sub = 1;
      for (const b of blocks) {
        const outRow = {
          source: buildSource('需求文档1（GO线）', goPath, r, blocks.length, sub),
          section: row[gIdx.section] || '',
          category: row[gIdx.cat] || '',
          ...b,
        };
        outRows.push(outRow);
        trackExtractedRow(goStats, outRow);
        sub += 1;
      }
    }
  }

  const aceText = readFile(acePath);
  const aceRows = parseCsv(aceText.replace(/^\uFEFF/, ''));
  const aceStats = createDocStats('需求文档2（ACE）', aceRows);
  perDocStats.push(aceStats);
  const ah = aceRows[0];
  const aKeyByHeader = firstHeaderByIncludes(ah, ['词条key', '词条 key', '词条路径', '词条path']);
  const aIdByHeader = firstHeaderByIncludes(ah, ['词条id', '词条 id', '节点id', 'nodeid']);
  const aKeyInferred = aKeyByHeader < 0 ? inferColumnIndex(aceRows, isDottedKeyPath, 1) : -1;
  const aIdInferred = aIdByHeader < 0 ? inferColumnIndex(aceRows, isNumericId, 1) : -1;
  const localeDetect = {};
  for (const lc of LOCALES) localeDetect[lc] = detectLocaleColumn(ah, lc);
  const ambiguousLocaleCols = LOCALES.filter((lc) => localeDetect[lc].ambiguous);
  const aIdx = {
    section: 0,
    cat: ah.indexOf('Category'),
    key: aKeyByHeader >= 0 ? aKeyByHeader : aKeyInferred,
    id: aIdByHeader >= 0 ? aIdByHeader : aIdInferred,
    hTag: firstHeaderByIncludes(ah, ['h tag for 开发', 'h tag', 'htag']),
    'en-US': localeDetect['en-US'].idx,
    'zh-CN': localeDetect['zh-CN'].idx,
    'zh-TW': localeDetect['zh-TW'].idx,
    'de-DE': localeDetect['de-DE'].idx,
    'ja-JP': localeDetect['ja-JP'].idx,
    'ko-KR': localeDetect['ko-KR'].idx,
    'fr-FR': localeDetect['fr-FR'].idx,
    'es-ES': localeDetect['es-ES'].idx,
    'it-IT': localeDetect['it-IT'].idx,
  };
  const missingLocaleCols = LOCALES.filter((lc) => aIdx[lc] < 0);
  const missingLocaleNote = missingLocaleCols.length
    ? `缺少语种列:${missingLocaleCols.join('|')}（请确认这些语种列是否存在）`
    : '';
  const ambiguousLocaleNote = ambiguousLocaleCols.length
    ? `语种列候选不唯一:${ambiguousLocaleCols.join('|')}（请确认是否为最终版本列）`
    : '';
  const aMeta = {
    keyInferred: aKeyByHeader < 0 && aIdx.key >= 0,
    idInferred: aIdByHeader < 0 && aIdx.id >= 0,
  };

  for (let r = 1; r < aceRows.length; r += 1) {
    const row = aceRows[r];
    if (!row || row.length < 20) {
      trackNonCopyRow(aceStats, nonCopyRows, {
        source: buildSource('需求文档2（ACE）', acePath, r, 1, 1),
        doc: '需求文档2（ACE）',
        reason: '空行或列数不足',
        section: row?.[aIdx.section] || '',
        category: row?.[aIdx.cat] || '',
        key_candidate: row?.[aIdx.key] || '',
        id_candidate: row?.[aIdx.id] || '',
        row_preview: buildRowPreview(row),
      });
      continue;
    }
    const categoryCell = row[aIdx.cat] || '';
    const enCell = row[aIdx['en-US']] || '';
    if (looksLikeNonCopyForAce(categoryCell, enCell)) {
      trackNonCopyRow(aceStats, nonCopyRows, {
        source: buildSource('需求文档2（ACE）', acePath, r, 1, 1),
        doc: '需求文档2（ACE）',
        reason: '命中非正文规则（URL/Meta/纯链接）',
        section: row[aIdx.section] || '',
        category: categoryCell,
        key_candidate: row[aIdx.key] || '',
        id_candidate: row[aIdx.id] || '',
        row_preview: buildRowPreview(row),
      });
      continue;
    }
    const langCells = {};
    for (const lc of LOCALES) langCells[lc] = row[aIdx[lc]] ?? '';
    const hasAny = LOCALES.some((lc) => normNewlines(langCells[lc]).trim());
    if (!hasAny) {
      trackNonCopyRow(aceStats, nonCopyRows, {
        source: buildSource('需求文档2（ACE）', acePath, r, 1, 1),
        doc: '需求文档2（ACE）',
        reason: '语种列均为空',
        section: row[aIdx.section] || '',
        category: row[aIdx.cat] || '',
        key_candidate: row[aIdx.key] || '',
        id_candidate: row[aIdx.id] || '',
        row_preview: buildRowPreview(row),
      });
      continue;
    }
    const hTagCell = aIdx.hTag >= 0 ? (row[aIdx.hTag] ?? '') : '';
    const rawKeyLines = aIdx.key >= 0 ? splitLines(row[aIdx.key] ?? '') : [];
    const keyLines = rawKeyLines.filter((k) => isDottedKeyPath(k));
    const idLines = aIdx.id >= 0 ? splitLines(row[aIdx.id] ?? '') : [];
    const ids = keyLines.map((_, i) => (isNumericId(idLines[i]) ? idLines[i] : ''));
    const blocks =
      keyLines.length > 0 ? expandAceWithKeys(keyLines, ids, langCells, hTagCell) : expandAce(langCells, hTagCell);
    if (blocks.length === 0) {
      trackNonCopyRow(aceStats, nonCopyRows, {
        source: buildSource('需求文档2（ACE）', acePath, r, 1, 1),
        doc: '需求文档2（ACE）',
        reason: '拆分结果为空',
        section: row[aIdx.section] || '',
        category: row[aIdx.cat] || '',
        key_candidate: row[aIdx.key] || '',
        id_candidate: row[aIdx.id] || '',
        row_preview: buildRowPreview(row),
      });
      continue;
    }
    let sub = 1;
    for (const b of blocks) {
      const outRow = {
        source: buildSource('需求文档2（ACE）', acePath, r, blocks.length, sub),
        section: row[aIdx.section] || '',
        category: row[aIdx.cat] || '',
        ...b,
      };
      const inferredNotes = [];
      if (aMeta.keyInferred) inferredNotes.push(`推测key列:C${aIdx.key + 1}`);
      if (aMeta.idInferred) inferredNotes.push(`推测id列:C${aIdx.id + 1}`);
      if (inferredNotes.length) {
        outRow.align_note = outRow.align_note
          ? `${outRow.align_note};${inferredNotes.join(',')}`
          : inferredNotes.join(',');
      }
      if (missingLocaleNote) {
        outRow.align_note = outRow.align_note ? `${outRow.align_note};${missingLocaleNote}` : missingLocaleNote;
      }
      if (ambiguousLocaleNote) {
        outRow.align_note = outRow.align_note ? `${outRow.align_note};${ambiguousLocaleNote}` : ambiguousLocaleNote;
      }
      outRows.push(outRow);
      trackExtractedRow(aceStats, outRow);
      sub += 1;
    }
  }

  if (!doc2Only) {
    const mtgText = readFile(mtgPath);
    const mtgRows = parseCsv(mtgText.replace(/^\uFEFF/, ''));
    const mtgStats = createDocStats('需求文档3（会议线）', mtgRows);
    perDocStats.push(mtgStats);
    const mh = mtgRows[0];
    const mKeyIdx = firstHeaderIndex(mh, ['key', 'Key', '词条 Key', '词条KEY']);
    const mIdx = {
      blk: 0,
      cat: mh.indexOf('Category'),
      'en-US': mh.indexOf('EN Final (以此列为准送翻多语言）'),
      'es-ES': mh.indexOf('ES'),
      'ja-JP': mh.indexOf('JP'),
      'ko-KR': mh.indexOf('KR'),
      'fr-FR': mh.indexOf('FR'),
      'it-IT': mh.indexOf('IT'),
      'de-DE': mh.indexOf('DE'),
      'zh-TW': mh.indexOf('TW '),
    };

    for (let r = 1; r < mtgRows.length; r += 1) {
      const row = mtgRows[r];
      if (!row || row.length === 0) {
        trackNonCopyRow(mtgStats, nonCopyRows, {
          source: buildSource('需求文档3（会议线）', mtgPath, r, 1, 1),
          doc: '需求文档3（会议线）',
          reason: '空行',
          section: '',
          category: '',
          key_candidate: '',
          id_candidate: '',
          row_preview: buildRowPreview(row),
        });
        continue;
      }
      const keyCell = mKeyIdx >= 0 ? row[mKeyIdx] || '' : '';
      const keyLines = splitLines(keyCell).filter((k) => String(k).trim().length > 0);
      const langCells = {
        'zh-CN': '',
        'en-US': row[mIdx['en-US']] ?? '',
        'zh-TW': row[mIdx['zh-TW']] ?? '',
        'de-DE': row[mIdx['de-DE']] ?? '',
        'ja-JP': row[mIdx['ja-JP']] ?? '',
        'ko-KR': row[mIdx['ko-KR']] ?? '',
        'fr-FR': row[mIdx['fr-FR']] ?? '',
        'es-ES': row[mIdx['es-ES']] ?? '',
        'it-IT': row[mIdx['it-IT']] ?? '',
      };
      const hasAny = LOCALES.some((lc) => normNewlines(langCells[lc]).trim());
      if (!hasAny) {
        trackNonCopyRow(mtgStats, nonCopyRows, {
          source: buildSource('需求文档3（会议线）', mtgPath, r, 1, 1),
          doc: '需求文档3（会议线）',
          reason: '语种列均为空',
          section: row[mIdx.blk] || '',
          category: row[mIdx.cat] || '',
          key_candidate: keyCell,
          id_candidate: '',
          row_preview: buildRowPreview(row),
        });
        continue;
      }
      const en0 = normNewlines(langCells['en-US']).trim();
      if (en0.startsWith('SEO Brief:') || en0 === '-------------' || en0 === '-') {
        trackNonCopyRow(mtgStats, nonCopyRows, {
          source: buildSource('需求文档3（会议线）', mtgPath, r, 1, 1),
          doc: '需求文档3（会议线）',
          reason: '命中会议文档非正文规则',
          section: row[mIdx.blk] || '',
          category: row[mIdx.cat] || '',
          key_candidate: keyCell,
          id_candidate: '',
          row_preview: buildRowPreview(row),
        });
        continue;
      }
      if (keyLines.length > 0) {
        const n = keyLines.length;
        const per = {};
        for (const lc of LOCALES) per[lc] = splitLines(langCells[lc] ?? '');
        for (let i = 0; i < n; i += 1) {
          const lineOut = {
            source: buildSource('需求文档3（会议线）', mtgPath, r, n, i + 1),
            section: row[mIdx.blk] || '',
            category: row[mIdx.cat] || '',
            id: '',
            key: keyLines[i] || '',
            h_tag: '',
            align_note: '',
          };
          const notes = [];
          for (const lc of LOCALES) {
            const lines = per[lc];
            lineOut[lc] = n === 1 ? normNewlines(langCells[lc] ?? '').trim() : (lines[i] ?? '');
            if (n > 1 && lines.length > 0 && lines.length !== n) notes.push(`${lc}:${lines.length}`);
          }
          if (notes.length) lineOut.align_note = `会议文档多语行数不一致:${notes.join(',')};预期:${n}`;
          outRows.push(lineOut);
          trackExtractedRow(mtgStats, lineOut);
        }
        continue;
      }
      const outRow = {
        source: buildSource('需求文档3（会议线）', mtgPath, r, 1, 1),
        section: row[mIdx.blk] || '',
        category: row[mIdx.cat] || '',
        id: '',
        key: '',
        h_tag: '',
        align_note: '源表无可用key：已保留此行，待后续反查或人工绑定',
        ...langCells,
      };
      outRows.push(outRow);
      trackExtractedRow(mtgStats, outRow);
    }
  }

  const headers = ['source', 'align_note', 'section', 'category', 'id', 'key', 'h_tag', ...LOCALES];
  const lines = [headers.join(',')];
  for (const o of outRows) {
    lines.push(headers.map((h) => csvEscape(o[h] ?? '')).join(','));
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `\uFEFF${lines.join('\n')}\n`, 'utf8');
  const nonCopyPath = outPath.replace(/\.csv$/i, '_non_copy_rows.csv');
  const nonCopyHeaders = [
    'source',
    'doc',
    'reason',
    'section',
    'category',
    'key_candidate',
    'id_candidate',
    'row_preview',
  ];
  const nonCopyLines = [nonCopyHeaders.join(',')];
  for (const row of nonCopyRows) {
    nonCopyLines.push(nonCopyHeaders.map((h) => csvEscape(row[h] ?? '')).join(','));
  }
  fs.writeFileSync(nonCopyPath, `\uFEFF${nonCopyLines.join('\n')}\n`, 'utf8');
  const totals = perDocStats.reduce(
    (acc, s) => {
      acc.original_csv_rows += s.original_csv_rows;
      acc.original_data_rows += s.original_data_rows;
      acc.non_copy_rows += s.non_copy_rows;
      acc.extracted_node_rows += s.extracted_node_rows;
      acc.no_key_rows += s.no_key_rows;
      return acc;
    },
    {
      original_csv_rows: 0,
      original_data_rows: 0,
      non_copy_rows: 0,
      extracted_node_rows: 0,
      no_key_rows: 0,
    }
  );
  console.log(
    JSON.stringify(
      {
        success: true,
        outPath,
        nonCopyRowsPath: nonCopyPath,
        rowCount: outRows.length,
        parse_summary: {
          documents: perDocStats,
          totals,
        },
      },
      null,
      2
    )
  );
}

main();
