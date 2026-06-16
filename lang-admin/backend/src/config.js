import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentFile = fileURLToPath(import.meta.url)
const currentDir = path.dirname(currentFile)
const repoRoot = path.resolve(currentDir, '..', '..')

export const serverConfig = {
  port: Number(process.env.PORT || 3001),
  repoRoot,
  llmBaseUrl: process.env.LLM_API_BASE_URL || process.env.OPENAI_BASE_URL || '',
  llmApiKey: process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '',
  llmModel: process.env.LLM_MODEL || 'gpt-4.1-mini',
  llmChatPath: process.env.LLM_CHAT_COMPLETIONS_PATH || '',
}

export const skillPaths = {
  main: path.join(repoRoot, '.cursor/skills/language-admin-be/SKILL.md'),
  extractReq: path.join(
    repoRoot,
    '.cursor/skills/language-admin-be/extract_req-be/SKILL.md',
  ),
  reverseLookup: path.join(
    repoRoot,
    '.cursor/skills/language-admin-be/reverse_lookup-be/SKILL.md',
  ),
  template: path.join(
    repoRoot,
    '.cursor/language-admin-be/assets/language-update-template.csv',
  ),
}

export const languageTemplateHeaders = [
  'id',
  'key',
  'zh-CN',
  'en-US',
  'zh-TW',
  'de-DE',
  'ja-JP',
  'ko-KR',
  'fr-FR',
  'es-ES',
  'it-IT',
]
