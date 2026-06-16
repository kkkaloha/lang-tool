#!/usr/bin/env node
/**
 * 通过 Cursor SDK 本地运行 lang-admin-agent。
 *
 * 用法：
 *   npm run agent -- "目标：反查 key，REQ_DIR: demo，输入：./workspace/demo/out.csv"
 *   npm run agent                    # 使用 prompts/init.txt 或默认提示
 *
 * 环境变量：CURSOR_API_KEY（必填）、CURSOR_MODEL（可选）、LANG_USER_TOKEN（Agent 调脚本时需要）
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Agent, CursorAgentError } from '@cursor/sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

function loadPrompt() {
  const fromArgv = process.argv.slice(2).join(' ').trim();
  if (fromArgv) return fromArgv;

  const initPath = resolve(root, 'prompts/init.txt');
  try {
    const text = readFileSync(initPath, 'utf8').trim();
    if (text) return text;
  } catch {
    // fall through
  }

  return [
    '/language-admin',
    '目标：编排',
    '请阅读 AGENTS.md 与 .cursor/skills/language-admin/ 下的 skills，引导完成 Language Admin 文案工作流。',
  ].join('\n');
}

async function main() {
  const apiKey = process.env.CURSOR_API_KEY?.trim();
  if (!apiKey) {
    console.error('缺少 CURSOR_API_KEY。请复制 .env.example 为 .env 并填入 API Key。');
    process.exit(1);
  }

  const prompt = loadPrompt();
  const modelId = process.env.CURSOR_MODEL?.trim() || 'composer-2.5';

  try {
    const result = await Agent.prompt(prompt, {
      apiKey,
      model: { id: modelId },
      local: { cwd: root },
    });

    if (result.result) {
      process.stdout.write(String(result.result));
      if (!String(result.result).endsWith('\n')) process.stdout.write('\n');
    }

    if (result.status === 'error') {
      console.error(`Agent 运行失败: ${result.id ?? 'unknown run'}`);
      process.exit(2);
    }
  } catch (err) {
    if (err instanceof CursorAgentError) {
      console.error(`启动失败: ${err.message} (retryable=${err.isRetryable})`);
      process.exit(1);
    }
    throw err;
  }
}

main();
