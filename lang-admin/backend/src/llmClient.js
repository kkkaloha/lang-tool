import { languageTemplateHeaders, serverConfig } from './config.js'

const extractJsonString = (value) => {
  const trimmed = value.trim()
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed
  }

  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1)
  }

  throw new Error('LLM 没有返回可解析的 JSON')
}

const normalizeRow = (row) => {
  const nextRow = {}
  languageTemplateHeaders.forEach((header) => {
    nextRow[header] = typeof row?.[header] === 'string' ? row[header] : row?.[header] ? String(row[header]) : ''
  })
  return nextRow
}

const buildCandidateUrls = () => {
  const rawBaseUrl = serverConfig.llmBaseUrl.replace(/\/$/, '')
  if (!rawBaseUrl) {
    return []
  }

  if (serverConfig.llmChatPath) {
    return [`${rawBaseUrl}${serverConfig.llmChatPath.startsWith('/') ? '' : '/'}${serverConfig.llmChatPath}`]
  }

  if (
    rawBaseUrl.endsWith('/chat/completions') ||
    rawBaseUrl.endsWith('/v1/chat/completions')
  ) {
    return [rawBaseUrl]
  }

  return [`${rawBaseUrl}/chat/completions`, `${rawBaseUrl}/v1/chat/completions`]
}

const parseContent = (message) => {
  if (typeof message?.content === 'string') {
    return message.content
  }

  if (Array.isArray(message?.content)) {
    return message.content
      .map((item) => (typeof item?.text === 'string' ? item.text : ''))
      .join('')
  }

  return ''
}

export const normalizeExtractionResult = (payload, fileName) => {
  const rows = Array.isArray(payload?.rows) ? payload.rows.map(normalizeRow) : []
  const mappings = Array.isArray(payload?.mappings)
    ? payload.mappings.map((mapping) => ({
        sourceColumn:
          typeof mapping?.sourceColumn === 'string' ? mapping.sourceColumn : '未命名列',
        targetField:
          typeof mapping?.targetField === 'string' ? mapping.targetField : 'ignored',
        reason: typeof mapping?.reason === 'string' ? mapping.reason : '未提供原因',
      }))
    : []
  const warnings = Array.isArray(payload?.warnings)
    ? payload.warnings.map((warning) => ({
        level:
          warning?.level === 'error' || warning?.level === 'warning' ? warning.level : 'info',
        message: typeof warning?.message === 'string' ? warning.message : '未提供说明',
      }))
    : []

  const lookupItems =
    Array.isArray(payload?.lookupItems) && payload.lookupItems.length > 0
      ? payload.lookupItems.map((item) => ({
          rowNumber: Number(item?.rowNumber) || 0,
          reason: typeof item?.reason === 'string' ? item.reason : '待反查',
          payload: normalizeRow(item?.payload),
        }))
      : rows
          .map((row, index) => ({
            rowNumber: index + 1,
            reason: !row.key ? '缺少 key，需进入 reverse_lookup-be / RAG' : '缺少 id，需继续补齐',
            payload: row,
          }))
          .filter((item) => !item.payload.key || !item.payload.id)

  return {
    fileName,
    fileSummary:
      typeof payload?.fileSummary === 'string'
        ? payload.fileSummary
        : `已提取 ${rows.length} 行标准宽表数据`,
    mappings,
    warnings,
    rows,
    lookupItems,
  }
}

export const extractLanguageAdminRows = async (prompt) => {
  if (!serverConfig.llmBaseUrl || !serverConfig.llmApiKey || !serverConfig.llmModel) {
    const error = new Error(
      '后端未配置 LLM 提取环境变量，请设置 LLM_API_BASE_URL、LLM_API_KEY、LLM_MODEL 后重试',
    )
    error.statusCode = 503
    throw error
  }

  const candidateUrls = buildCandidateUrls()
  let lastError = null

  for (const url of candidateUrls) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serverConfig.llmApiKey}`,
      },
      body: JSON.stringify({
        model: serverConfig.llmModel,
        temperature: 0,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        response_format: { type: 'json_object' },
      }),
    })

    const data = await response.json()

    if (!response.ok) {
      lastError = new Error(`LLM 提取请求失败：${response.status} ${JSON.stringify(data)}`)
      lastError.statusCode = response.status
      continue
    }

    if (data?.success === false || typeof data?.code === 'number') {
      const providerMessage =
        typeof data?.msg === 'string' ? data.msg : 'LLM provider 返回业务错误'
      lastError = new Error(`LLM provider 错误：${providerMessage}`)
      lastError.statusCode = 502
      continue
    }

    const content = parseContent(data?.choices?.[0]?.message)
    if (!content.trim()) {
      lastError = new Error('LLM 返回内容为空')
      lastError.statusCode = 502
      continue
    }

    return JSON.parse(extractJsonString(content))
  }

  throw lastError || new Error('LLM 提取失败')
}
