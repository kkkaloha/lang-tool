#!/usr/bin/env node
/**
 * Recursively traverse all nodes from a root parent, collect full key paths
 * and locale entries, then export to CSV.
 *
 * Usage:
 *   export LANG_USER_TOKEN="..."
 *   node .agent/skills/language-admin/scripts/dump-all-nodes.js \
 *     --rootParentId 3839 \
 *     --outCsv ./public/locales/language-admin/all-nodes.csv
 */
const fs = require('fs');
const path = require('path');
const { API_BASE, LOCALES, buildHeaders } = require('./lang-config');

const fetchRequest =
  globalThis.fetch || ((...args) => import('node-fetch').then(({ default: fetch }) => fetch(...args)));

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

function csvEscape(v = '') {
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Query all children of a parent node */
async function queryChildren(parentId) {
  const req = {
    type: '',
    match_value: '',
    parent_id: Number(parentId),
    sort_method: 1,
  };
  const res = await fetchRequest(`${API_BASE}/nodes/query`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(req),
  });
  const json = await res.json();
  return Array.isArray(json?.data?.list) ? json.data.list : [];
}

/** Get locale entries for a batch of node IDs (chunked) */
async function getEntriesBatch(ids, chunkSize = 50) {
  const map = new Map();
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const url = `${API_BASE}/nodes/batch/entries?node_ids=${chunk.join(',')}`;
    const res = await fetchRequest(url, { headers: buildHeaders(false) });
    const json = await res.json();
    const list = Array.isArray(json?.data?.list) ? json.data.list : [];
    for (const item of list) {
      map.set(Number(item.node_id), item.entries || {});
    }
    if (i + chunkSize < ids.length) await sleep(200);
  }
  return map;
}

/**
 * BFS traverse from root, collecting { id, name, parentId, depth, fullPath }.
 * Returns flat array of all nodes in tree order.
 */
async function traverseAll(rootParentId) {
  const allNodes = [];
  const queue = [{ parentId: rootParentId, prefix: '', depth: 0 }];

  let totalQueried = 0;
  while (queue.length > 0) {
    const { parentId, prefix, depth } = queue.shift();
    const children = await queryChildren(parentId);
    totalQueried++;

    process.stderr.write(
      `\r[traverse] queried parent=${parentId}, children=${children.length}, total=${allNodes.length}, api-calls=${totalQueried}`
    );

    for (const child of children) {
      const fullPath = prefix ? `${prefix}.${child.name}` : child.name;
      allNodes.push({
        id: Number(child.id),
        name: child.name,
        parentId: Number(parentId),
        depth,
        fullPath,
      });
      // Enqueue children for further traversal
      queue.push({ parentId: child.id, prefix: fullPath, depth: depth + 1 });
    }

    // Small delay to avoid overwhelming the API
    if (queue.length > 0) await sleep(150);
  }

  process.stderr.write('\n');
  return allNodes;
}

async function main() {
  const args = parseArgs(process.argv);
  const rootParentId = Number(args.rootParentId || 3839);
  const outCsv = args.outCsv || '';

  console.error(`[start] Traversing from root parent_id=${rootParentId} ...`);

  const allNodes = await traverseAll(rootParentId);
  console.error(`[done] Total nodes: ${allNodes.length}`);

  if (allNodes.length === 0) {
    console.error('[warn] No nodes found. Check rootParentId and token.');
    process.exit(0);
  }

  // Fetch entries for all nodes
  const allIds = allNodes.map((n) => n.id);
  console.error(`[entries] Fetching locale entries for ${allIds.length} nodes ...`);
  const entriesMap = await getEntriesBatch(allIds);
  console.error(`[entries] Got entries for ${entriesMap.size} nodes`);

  // Build CSV
  const headers = ['id', 'parent_id', 'depth', 'key', 'full_path', ...LOCALES];
  const lines = [headers.join(',')];
  for (const node of allNodes) {
    const rowEntries = entriesMap.get(node.id) || {};
    const vals = [
      node.id,
      node.parentId,
      node.depth,
      node.name,
      node.fullPath,
      ...LOCALES.map((lc) => rowEntries?.[lc]?.content ?? ''),
    ].map(csvEscape);
    lines.push(vals.join(','));
  }

  const csvContent = `\uFEFF${lines.join('\n')}\n`;

  if (outCsv) {
    const dir = path.dirname(outCsv);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outCsv, csvContent);
    console.error(`[output] Written to ${outCsv}`);
    console.log(outCsv);
  } else {
    process.stdout.write(csvContent);
  }

  // Print summary
  const depthCounts = {};
  for (const n of allNodes) depthCounts[n.depth] = (depthCounts[n.depth] || 0) + 1;
  console.error(`\n[summary]`);
  for (const [d, c] of Object.entries(depthCounts).sort((a, b) => a[0] - b[0])) {
    console.error(`  depth ${d}: ${c} nodes`);
  }
  console.error(`  total: ${allNodes.length} nodes`);
  console.error(`  entries: ${entriesMap.size} nodes have locale values`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
