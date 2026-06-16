#!/usr/bin/env node
/**
 * 导出 Language Admin 树为 CSV（reverse_lookup 用 `language_tree_full`）。
 *
 * 默认 `--nodes leaves`：只收集 **entry 词条行**；遍历只沿 **path** 下钻，**不对 entry 再查子节点**（叶即剪枝）。
 * 每层用一次 `nodes/query`（type 空串）拉全量子节点，再分为 path / entry；若子节点列表为空，该分支结束（剪枝）。
 * `--nodes all`：全节点 BFS（含 path），请求量更大。
 *
 *   export LANG_USER_TOKEN="..."
 *   node .agents/skills/language-admin/scripts/lang-admin-dump-language-tree.js
 *   node ... --nodes all --withEntries false
 */
const fs = require('fs');
const path = require('path');
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

const LOCALES = ['zh-CN', 'en-US', 'zh-TW', 'de-DE', 'ja-JP', 'ko-KR', 'fr-FR', 'es-ES', 'it-IT'];
const DEFAULT_ROOT_PARENT_ID = 3839;

async function queryChildrenPaged(apiBase, headers, parentId, type, sortMethod, pageSize) {
  const list = [];
  let pageNumber = 1;
  while (true) {
    const payload = {
      type: type || '',
      parent_id: parentId,
      sort_method: sortMethod,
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
    const pageList = Array.isArray(json?.data?.list) ? json.data.list : [];
    list.push(...pageList);
    const totalPage = Number(json?.data?.total_page || 1);
    if (pageNumber >= totalPage) break;
    pageNumber += 1;
  }
  return list;
}

async function getEntriesChunks(apiBase, headers, ids, chunkSize) {
  const map = new Map();
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const url = `${apiBase}/nodes/batch/entries?node_ids=${chunk.join(',')}`;
    const { status, json } = await callJson(url, { headers });
    if (!(status === 200 && json?.code === 0)) {
      throw new Error(`batch/entries failed: ${JSON.stringify(json)}`);
    }
    const list = Array.isArray(json?.data?.list) ? json.data.list : [];
    for (const item of list) {
      map.set(Number(item.node_id), item.entries || {});
    }
  }
  return map;
}

function csvEscape(v = '') {
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function keyDepth(key) {
  if (!key) return 0;
  return Math.max(0, String(key).split('.').length - 1);
}

/**
 * 仅词条叶子：与 lang-admin-query-children 递归 entry 语义一致。
 * - 每层 **一次** nodes/query（type 空）取子节点，按 type 分为 entry / path，减少请求。
 * - **entry** 只写入结果，不再向下（叶剪枝）。
 * - **path** 继续入队；若子列表为空，该支结束（无子剪枝）。
 * - 若某 path 子树下始终无 entry，则表现为仅沿 path 下钻直至无子 —— 与「子树只有目录没有词条」一致。
 */
async function traverseEntriesOnly(apiBase, headers, rootParentId, pageSize, sortMethod, sleepMs) {
  const rows = [];
  const visited = new Set();
  const queue = [{ parentId: rootParentId, prefix: '' }];
  let apiCalls = 0;

  while (queue.length) {
    const { parentId, prefix } = queue.shift();
    if (visited.has(parentId)) continue;
    visited.add(parentId);

    const children = await queryChildrenPaged(apiBase, headers, parentId, '', sortMethod, pageSize);
    apiCalls += 1;

    const directEntries = [];
    const subPaths = [];
    for (const c of children) {
      const t = String(c.type || '').toLowerCase();
      if (t === 'entry') directEntries.push(c);
      else if (t === 'path') subPaths.push(c);
    }

    process.stderr.write(
      `\r[traverse/leaves] parent=${parentId} children=${children.length} entries=${directEntries.length} paths=${subPaths.length} collected=${rows.length} apiCalls=${apiCalls}    `
    );

    for (const item of directEntries) {
      const name = item.name || '';
      const key = prefix ? `${prefix}.${name}` : name;
      rows.push({
        id: Number(item.id),
        parent_id: parentId,
        depth: keyDepth(key),
        type: 'entry',
        key,
      });
    }

    for (const pathNode of subPaths) {
      const nextId = Number(pathNode?.id || 0);
      if (nextId <= 0 || visited.has(nextId)) continue;
      const seg = pathNode.name || '';
      const nextPrefix = prefix ? `${prefix}.${seg}` : seg;
      queue.push({ parentId: nextId, prefix: nextPrefix });
    }

    if (queue.length && sleepMs > 0) {
      await new Promise((r) => setTimeout(r, sleepMs));
    }
  }
  process.stderr.write('\n');
  return { rows, apiCalls };
}

/** 全节点 BFS（含 path），用于排查或需目录行时 */
async function traverseAllNodes(apiBase, headers, rootParentId, pageSize, sortMethod, sleepMs) {
  const allNodes = [];
  const queue = [{ parentId: rootParentId, prefix: '' }];
  let apiCalls = 0;
  while (queue.length) {
    const { parentId, prefix } = queue.shift();
    const children = await queryChildrenPaged(apiBase, headers, parentId, '', sortMethod, pageSize);
    apiCalls += 1;
    process.stderr.write(
      `\r[traverse/all] parent=${parentId} children=${children.length} total=${allNodes.length} apiCalls=${apiCalls}    `
    );
    for (const child of children) {
      const name = child.name || '';
      const fullPath = prefix ? `${prefix}.${name}` : name;
      const typ = String(child.type || '').toLowerCase();
      allNodes.push({
        id: Number(child.id),
        parent_id: parentId,
        depth: keyDepth(fullPath),
        type: typ,
        key: fullPath,
      });
      queue.push({ parentId: Number(child.id), prefix: fullPath });
    }
    if (queue.length && sleepMs > 0) {
      await new Promise((r) => setTimeout(r, sleepMs));
    }
  }
  process.stderr.write('\n');
  return { rows: allNodes, apiCalls };
}

async function main() {
  const args = parseArgs(process.argv);
  const rootParentId = Number(args.rootParentId || DEFAULT_ROOT_PARENT_ID);
  if (!Number.isInteger(rootParentId) || rootParentId <= 0) throw new Error('Invalid --rootParentId');

  const includePathNodes = String(args.includePathNodes || '')
    .trim()
    .toLowerCase();
  let nodesMode = String(args.nodes || '')
    .trim()
    .toLowerCase();
  if (!nodesMode) {
    nodesMode = includePathNodes === 'true' ? 'all' : 'leaves';
  }
  if (nodesMode !== 'leaves' && nodesMode !== 'all') {
    throw new Error('Invalid --nodes (use leaves | all), or --includePathNodes true for all');
  }

  const withTreeColumns =
    String(args.withTreeColumns || '')
      .trim()
      .toLowerCase() === 'true';

  const withEntries = String(args.withEntries || 'true').toLowerCase() !== 'false';
  const outCsv = String(args.outCsv || path.join('public/locales/language-admin/language_tree_full.csv')).replace(
    /^\.\//,
    ''
  );
  const pageSize = Number(args.pageSize || 50);
  const sortMethod = Number(args.sortMethod || 1);
  const sleepMs = Number(args.sleepMs !== undefined ? args.sleepMs : 80);
  const chunkSize = Number(args.chunkSize || 50);

  const { apiBase, headers, projectId } = buildApiContext(args);

  process.stderr.write(
    `[dump-language-tree] projectId=${projectId} rootParentId=${rootParentId} nodes=${nodesMode} withTreeColumns=${withTreeColumns} withEntries=${withEntries}\n`
  );

  let rows;
  let apiCalls = 0;
  if (nodesMode === 'leaves') {
    const out = await traverseEntriesOnly(apiBase, headers, rootParentId, pageSize, sortMethod, sleepMs);
    rows = out.rows;
    apiCalls = out.apiCalls;
  } else {
    const out = await traverseAllNodes(apiBase, headers, rootParentId, pageSize, sortMethod, sleepMs);
    rows = out.rows;
    apiCalls = out.apiCalls;
  }
  process.stderr.write(`[dump-language-tree] rows=${rows.length} apiCalls≈${apiCalls}\n`);

  let entriesMap = new Map();
  if (withEntries && rows.length > 0) {
    const ids = rows.map((n) => n.id);
    process.stderr.write(`[dump-language-tree] fetching entries for ${ids.length} nodes (chunk=${chunkSize})...\n`);
    entriesMap = await getEntriesChunks(apiBase, headers, ids, chunkSize);
    process.stderr.write(`[dump-language-tree] nodesWithEntryPayload=${entriesMap.size}\n`);
  }

  const headerRow = withTreeColumns
    ? ['id', 'parent_id', 'depth', 'type', 'key', ...LOCALES]
    : ['id', 'key', ...LOCALES];
  const lines = [headerRow.join(',')];
  for (const node of rows) {
    const ent = entriesMap.get(node.id) || {};
    const localeCells = LOCALES.map((lc) => {
      const content = ent[lc]?.content;
      return content !== undefined && content !== null ? String(content) : '';
    });
    const core = withTreeColumns
      ? [node.id, node.parent_id, node.depth, node.type, node.key, ...localeCells]
      : [node.id, node.key, ...localeCells];
    lines.push(core.map(csvEscape).join(','));
  }
  const csvContent = `\uFEFF${lines.join('\n')}\n`;
  const absOut = path.isAbsolute(outCsv) ? outCsv : path.resolve(process.cwd(), outCsv);
  const dir = path.dirname(absOut);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(absOut, csvContent);
  process.stderr.write(`[dump-language-tree] wrote ${absOut}\n`);
  console.log(
    JSON.stringify(
      {
        success: true,
        projectId,
        rootParentId,
        nodes: nodesMode,
        withTreeColumns,
        withEntries,
        rowCount: rows.length,
        apiCalls,
        outCsv: absOut,
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
