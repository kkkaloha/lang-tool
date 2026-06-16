#!/usr/bin/env node
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

async function main() {
  const args = parseArgs(process.argv);
  const name = String(args.name || '').trim();
  const type = String(args.type || '').trim();
  const parentId = Number(args.parentId);
  const description = String(args.description || '').trim();

  if (!name) throw new Error('Missing --name');
  if (!['path', 'entry'].includes(type)) throw new Error('Invalid --type, use path|entry');
  if (!Number.isInteger(parentId) || parentId <= 0) throw new Error('Invalid --parentId');

  const { apiBase, headers, projectId } = buildApiContext(args);
  const payload = { name, type, parent_id: String(parentId) };
  if (description) payload.description = description;

  const { status, json } = await callJson(`${apiBase}/nodes`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  console.log(
    JSON.stringify(
      {
        success: status === 200 && json?.code === 0,
        projectId,
        endpoint: `${apiBase}/nodes`,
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
