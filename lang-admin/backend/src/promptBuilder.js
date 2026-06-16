import { readFile } from 'node:fs/promises'
import { languageTemplateHeaders, skillPaths } from './config.js'

const shortenSkill = (content) =>
  content
    .split('\n')
    .filter((line) => line.trim())
    .slice(0, 80)
    .join('\n')

export const buildExtractionPrompt = async ({ fileName, csvText }) => {
  const [templateCsv, mainSkill, extractSkill, reverseLookupSkill] = await Promise.all([
    readFile(skillPaths.template, 'utf8'),
    readFile(skillPaths.main, 'utf8'),
    readFile(skillPaths.extractReq, 'utf8'),
    readFile(skillPaths.reverseLookup, 'utf8'),
  ])

  return {
    system: `你是一个严格的 Language Admin CSV 提取器。

你要把一个列名不规范、顺序不固定的 CSV，提取成标准宽表 JSON。
只能返回 JSON，不要返回解释文字、Markdown 或代码块。

标准模板表头：
${languageTemplateHeaders.join(',')}

返回 JSON 结构必须为：
{
  "fileSummary": "string",
  "mappings": [
    { "sourceColumn": "string", "targetField": "id|key|zh-CN|en-US|zh-TW|de-DE|ja-JP|ko-KR|fr-FR|es-ES|it-IT|ignored", "reason": "string" }
  ],
  "warnings": [
    { "level": "info|warning|error", "message": "string" }
  ],
  "rows": [
    {
      "id": "string",
      "key": "string",
      "zh-CN": "string",
      "en-US": "string",
      "zh-TW": "string",
      "de-DE": "string",
      "ja-JP": "string",
      "ko-KR": "string",
      "fr-FR": "string",
      "es-ES": "string",
      "it-IT": "string"
    }
  ],
  "lookupItems": [
    {
      "rowNumber": 1,
      "reason": "string",
      "payload": {
        "id": "string",
        "key": "string",
        "zh-CN": "string",
        "en-US": "string",
        "zh-TW": "string",
        "de-DE": "string",
        "ja-JP": "string",
        "ko-KR": "string",
        "fr-FR": "string",
        "es-ES": "string",
        "it-IT": "string"
      }
    }
  ]
}

规则：
1. 输出 rows 里的每一行都必须包含全部标准字段，缺失值填空字符串。
2. 尽可能根据列名、内容语义、常见别名识别语言列。
3. 无法识别的原始列要进入 mappings，targetField 设为 ignored。
4. 缺少 key 或 id 的行要进入 lookupItems，便于后续 reverse lookup / RAG。
5. 不要编造业务 key；如果 CSV 没提供，就留空并进入 lookupItems。
6. 输出必须是合法 JSON。`,
    user: `文件名：${fileName}

标准模板示例：
${templateCsv}

language-admin-be 主规则摘要：
${shortenSkill(mainSkill)}

extract_req-be 摘要：
${shortenSkill(extractSkill)}

reverse_lookup-be 摘要：
${shortenSkill(reverseLookupSkill)}

待提取 CSV 原文：
${csvText}`,
  }
}
