import http from 'node:http'
import { serverConfig } from './config.js'
import { extractLanguageAdminRows, normalizeExtractionResult } from './llmClient.js'
import { buildExtractionPrompt } from './promptBuilder.js'

const json = (response, statusCode, payload) => {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  })
  response.end(JSON.stringify(payload))
}

const readJsonBody = async (request) => {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(chunk)
  }

  if (chunks.length === 0) {
    return {}
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const server = http.createServer(async (request, response) => {
  if (!request.url) {
    json(response, 404, { error: '未找到请求地址' })
    return
  }

  if (request.method === 'OPTIONS') {
    json(response, 204, {})
    return
  }

  if (request.method === 'POST' && request.url === '/api/language-admin/extract-csv') {
    try {
      const body = await readJsonBody(request)
      const fileName =
        typeof body?.fileName === 'string' && body.fileName.trim() ? body.fileName.trim() : ''
      const csvText =
        typeof body?.csvText === 'string' && body.csvText.trim() ? body.csvText : ''

      if (!fileName.toLowerCase().endsWith('.csv')) {
        json(response, 400, { error: '仅支持 .csv 文件' })
        return
      }

      if (!csvText) {
        json(response, 400, { error: 'CSV 内容不能为空' })
        return
      }

      const prompt = await buildExtractionPrompt({ fileName, csvText })
      const rawResult = await extractLanguageAdminRows(prompt)
      const normalizedResult = normalizeExtractionResult(rawResult, fileName)

      json(response, 200, normalizedResult)
    } catch (error) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500
      json(response, statusCode, {
        error: error instanceof Error ? error.message : '文案 CSV 提取失败',
      })
    }
    return
  }

  json(response, 404, { error: '未找到对应接口' })
})

server.listen(serverConfig.port, () => {
  console.log(`Language Admin extraction server listening on http://127.0.0.1:${serverConfig.port}`)
})
