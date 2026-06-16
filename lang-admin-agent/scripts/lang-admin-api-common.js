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

/** 商城文案 Language Admin 项目 id；与 skill「无特殊说明」约定一致，可用 LANG_PROJECT_ID / --projectId 覆盖 */
const DEFAULT_LANG_PROJECT_ID = 'f7536a2814f898fd';

function buildApiContext(args) {
  const token = args.token || process.env.LANG_USER_TOKEN || '';
  const projectId = args.projectId || process.env.LANG_PROJECT_ID || DEFAULT_LANG_PROJECT_ID;
  const apiHost = args.apiHost || process.env.LANG_API_HOST || 'https://service-admin-c.insta360.cn/language-admin';

  if (!token) {
    throw new Error('Missing token. Use --token or export LANG_USER_TOKEN');
  }
  const apiBase = `${apiHost}/projects/${projectId}`;
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json; charset=utf-8',
    Origin: 'https://language.insta360.cn',
    Referer: 'https://language.insta360.cn/',
    'X-USER-TOKEN': token,
  };
  return { token, projectId, apiHost, apiBase, headers };
}

async function callJson(url, options = {}) {
  const res = await fetchRequest(url, options);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error(`Non-JSON response (${res.status}): ${text.slice(0, 200)}`);
  }
  return { status: res.status, ok: res.ok, json };
}

module.exports = {
  parseArgs,
  buildApiContext,
  callJson,
};
