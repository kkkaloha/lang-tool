#!/usr/bin/env node
const fs = require('fs');
const { parseArgs, buildApiContext, callJson } = require('./lang-admin-api-common');

async function main() {
  const args = parseArgs(process.argv);
  const entriesFile = String(args.entriesFile || '').trim();
  const entriesJson = String(args.entriesJson || '').trim();

  if (!entriesFile && !entriesJson) {
    throw new Error('Missing entries source. Use --entriesFile or --entriesJson');
  }

  let entries = [];
  if (entriesFile) {
    const raw = fs.readFileSync(entriesFile, 'utf8');
    entries = JSON.parse(raw);
  } else {
    entries = JSON.parse(entriesJson);
  }
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('entries must be a non-empty array');
  }

  const { apiBase, headers, projectId } = buildApiContext(args);
  const payload = { entries };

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
        entriesCount: entries.length,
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
