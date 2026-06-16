#!/usr/bin/env node
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

async function main() {
  const args = parseArgs(process.argv);
  const nodeIdsRaw = String(args.nodeIds || '').trim();
  if (!nodeIdsRaw) throw new Error('Missing --nodeIds, e.g. --nodeIds 347402,347374');

  const nodeIds = nodeIdsRaw
    .split(',')
    .map((x) => Number(String(x).trim()))
    .filter((x) => Number.isInteger(x) && x > 0);
  if (nodeIds.length === 0) throw new Error('Invalid --nodeIds');

  const { apiBase, headers, projectId } = buildApiContext(args);
  const url = `${apiBase}/nodes/batch/entries?node_ids=${nodeIds.join(',')}`;
  const { status, json } = await callJson(url, { headers });

  console.log(
    JSON.stringify(
      {
        success: status === 200 && json?.code === 0,
        projectId,
        endpoint: url,
        nodeIds,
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
