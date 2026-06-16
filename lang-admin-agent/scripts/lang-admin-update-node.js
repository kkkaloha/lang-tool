#!/usr/bin/env node
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

async function main() {
  const args = parseArgs(process.argv);
  const nodeId = Number(args.nodeId);
  const name = String(args.name || '').trim();
  const description = String(args.description || '').trim();
  const tagIdsRaw = String(args.tagIds || '').trim();
  const tagIds = tagIdsRaw
    ? tagIdsRaw
        .split(',')
        .map((x) => Number(String(x).trim()))
        .filter((x) => Number.isInteger(x) && x > 0)
    : [];

  if (!Number.isInteger(nodeId) || nodeId <= 0) throw new Error('Invalid --nodeId');
  if (!name) throw new Error('Missing --name');

  const { apiBase, headers, projectId } = buildApiContext(args);
  const payload = {
    id: nodeId,
    name,
    description,
    tag_ids: tagIds,
  };

  const { status, json } = await callJson(`${apiBase}/nodes/${nodeId}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });

  console.log(
    JSON.stringify(
      {
        success: status === 200 && json?.code === 0,
        projectId,
        endpoint: `${apiBase}/nodes/${nodeId}`,
        payload,
        response: json,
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
