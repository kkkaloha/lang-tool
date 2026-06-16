#!/usr/bin/env node
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

async function queryChildrenPaged(apiBase, headers, parentId, type, sortMethod, pageSize) {
  const list = [];
  let pageNumber = 1;
  while (true) {
    const payload = {
      type,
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

async function main() {
  const args = parseArgs(process.argv);
  const parentId = Number(args.parentId);
  const pageSize = Number(args.pageSize || 50);
  const sortMethod = Number(args.sortMethod || 1);
  const typeArg = String(args.type || '')
    .trim()
    .toLowerCase();
  // Default query scope follows skill rule: entry first.
  const type = !typeArg ? 'entry' : typeArg === 'all' ? '' : typeArg;
  const recursiveArg = String(args.recursive || '')
    .trim()
    .toLowerCase();
  // Skill rule: querying directory entries should recurse to leaf entries by default.
  const recursive = recursiveArg === 'false' ? false : recursiveArg === 'true' ? true : type === 'entry';

  if (!Number.isInteger(parentId) || parentId <= 0) throw new Error('Invalid --parentId');

  const { apiBase, headers, projectId } = buildApiContext(args);
  let result = null;

  if (!recursive) {
    const list = await queryChildrenPaged(apiBase, headers, parentId, type, sortMethod, pageSize);
    result = {
      recursive: false,
      parentId,
      type: type || 'all',
      total: list.length,
      list,
    };
  } else if (type === 'entry') {
    const entries = [];
    const visited = new Set();
    const queue = [parentId];
    while (queue.length) {
      const currentParentId = queue.shift();
      if (visited.has(currentParentId)) continue;
      visited.add(currentParentId);

      const directEntries = await queryChildrenPaged(apiBase, headers, currentParentId, 'entry', sortMethod, pageSize);
      for (const item of directEntries) {
        entries.push({ ...item, _from_parent_id: currentParentId });
      }

      const subPaths = await queryChildrenPaged(apiBase, headers, currentParentId, 'path', sortMethod, pageSize);
      for (const pathNode of subPaths) {
        const nextId = Number(pathNode?.id || 0);
        if (nextId > 0 && !visited.has(nextId)) queue.push(nextId);
      }
    }
    result = {
      recursive: true,
      parentId,
      type: 'entry',
      total: entries.length,
      list: entries,
    };
  } else {
    const list = await queryChildrenPaged(apiBase, headers, parentId, type, sortMethod, pageSize);
    result = {
      recursive: true,
      parentId,
      type: type || 'all',
      total: list.length,
      list,
      note: 'recursive mode currently targets entry traversal; non-entry type keeps direct query',
    };
  }

  console.log(
    JSON.stringify(
      {
        success: true,
        projectId,
        endpoint: `${apiBase}/nodes/query`,
        mode: {
          recursive,
          type: type || 'all',
          pageSize,
          sortMethod,
        },
        response: result,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
