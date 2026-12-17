const https = require('https')
const cloud = require('wx-server-sdk')

const FEISHU_API = 'https://open.feishu.cn/open-apis'
const PRICE_FIELDS = ['文本', '图片', '每斤价格', '箱规（公斤）', '总价']
const DEFAULT_BASE_TOKEN = ''
const DEFAULT_TABLE_ID = ''
const DEFAULT_INQUIRY_TABLE_ID = ''
const requestAgent = new https.Agent({ keepAlive: true })
let tenantAccessTokenCache = { token: '', expiresAt: 0 }
let tenantAccessTokenPromise = null

function hasFeishuConfig() {
  return Boolean(['APP_ID','APP_SECRET','BASE_TOKEN','TABLE_ID','INQUIRY_TABLE_ID'].every(k => process.env['FEISHU_'+k]))
}

function requestJson(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const request = https.request(target, {
      method,
      agent: requestAgent,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers
      }
    }, response => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { text += chunk })
      response.on('end', () => {
        let payload
        try {
          payload = text ? JSON.parse(text) : {}
        } catch (error) {
          reject(new Error(`飞书 API 返回了无法解析的响应（HTTP ${response.statusCode}）`))
          return
        }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`飞书 API 请求失败（HTTP ${response.statusCode}）：${payload.msg || 'unknown error'}`))
          return
        }
        resolve(payload)
      })
    })
    request.on('error', reject)
    request.setTimeout(15000, () => request.destroy(new Error('飞书 API 请求超时')))
    if (body !== undefined) request.write(JSON.stringify(body))
    request.end()
  })
}

function valueText(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(valueText).filter(Boolean).join(' ')
  if (typeof value === 'object') {
    for (const key of ['text', 'value', 'name']) {
      if (value[key] !== undefined && value[key] !== null) return valueText(value[key])
    }
  }
  return ''
}

function valueNumber(value) {
  const text = valueText(value).replace(/,/g, '').trim()
  if (!text) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

function inquiryNumberValue(fields) {
  const entries = Object.entries(fields || {})
  const normalize = name => String(name).replace(/\s+/g, '')
  const preferred = entries.find(([name]) => normalize(name) === '询盘编号')
  const fallback = entries.find(([name]) => ['自动编号', '编号'].includes(normalize(name)))
  return valueText((preferred || fallback || [])[1]).trim()
}

function imageUrl(value) {
  const values = Array.isArray(value) ? value : [value]
  for (const item of values) {
    if (typeof item === 'string' && /^https?:\/\//i.test(item)) return item
    if (!item || typeof item !== 'object') continue
    for (const key of ['tmp_url', 'url', 'full_url', 'download_url']) {
      if (item[key] && /^https?:\/\//i.test(String(item[key]))) return String(item[key])
    }
  }
  return ''
}

function imageAttachment(value) {
  const values = Array.isArray(value) ? value : [value]
  for (const item of values) {
    if (typeof item === 'string' && /^https?:\/\//i.test(item)) {
      return { url: item, tmpUrl: item, token: '', name: '', type: '' }
    }
    if (!item || typeof item !== 'object') continue
    const token = item.file_token || item.fileToken || item.token || ''
    const url = item.url || item.full_url || item.download_url || ''
    const tmpUrl = item.tmp_url || item.tmpUrl || ''
    if (token || /^https?:\/\//i.test(String(url)) || /^https?:\/\//i.test(String(tmpUrl))) {
      return {
        token: String(token || ''),
        url: /^https?:\/\//i.test(String(url)) ? String(url) : '',
        tmpUrl: /^https?:\/\//i.test(String(tmpUrl)) ? String(tmpUrl) : '',
        name: String(item.name || ''),
        type: String(item.type || item.content_type || '')
      }
    }
  }
  return null
}

function isFeishuHost(url) {
  try {
    return /(?:^|\.)feishu\.cn$|(?:^|\.)larksuite\.com$/i.test(new URL(url).hostname)
  } catch (error) {
    return false
  }
}

function requestBinary(url, { headers = {}, redirects = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const requestHeaders = {
      Accept: '*/*',
      'Content-Type': 'application/json; charset=utf-8',
      ...headers
    }
    if (!isFeishuHost(url)) delete requestHeaders.Authorization
    const request = https.request(target, {
      method: 'GET',
      headers: requestHeaders
    }, response => {
      const status = response.statusCode || 0
      const location = response.headers.location
      if ([301, 302, 303, 307, 308].includes(status) && location && redirects < 3) {
        response.resume()
        requestBinary(new URL(location, url).toString(), { headers, redirects: redirects + 1 })
          .then(resolve)
          .catch(reject)
        return
      }
      if (status < 200 || status >= 300) {
        response.resume()
        reject(new Error(`图片下载失败（HTTP ${status}）`))
        return
      }
      const length = Number(response.headers['content-length'] || 0)
      if (length > 15 * 1024 * 1024) {
        response.resume()
        reject(new Error('图片超过 15MB，已跳过云存储同步'))
        return
      }
      const chunks = []
      let total = 0
      response.on('data', chunk => {
        total += chunk.length
        if (total > 15 * 1024 * 1024) {
          response.destroy(new Error('图片超过 15MB，已跳过云存储同步'))
          return
        }
        chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('end', () => resolve({
        buffer: Buffer.concat(chunks),
        contentType: String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      }))
    })
    request.on('error', reject)
    request.setTimeout(15000, () => request.destroy(new Error('图片下载超时')))
    request.end()
  })
}

function imageExtension(attachment, contentType) {
  const knownTypes = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif'
  }
  if (knownTypes[contentType]) return knownTypes[contentType]
  const nameMatch = String(attachment.name || '').toLowerCase().match(/\.([a-z0-9]{2,5})$/)
  if (nameMatch && ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(nameMatch[1])) {
    return nameMatch[1] === 'jpeg' ? 'jpg' : nameMatch[1]
  }
  return 'jpg'
}

async function downloadFeishuImage(attachment, tenantAccessToken) {
  const candidates = []
  if (attachment.url) candidates.push(attachment.url)
  if (attachment.token) candidates.push(`${FEISHU_API}/drive/v1/medias/${encodeURIComponent(attachment.token)}/download`)
  if (attachment.tmpUrl) candidates.push(attachment.tmpUrl)
  let lastError = null
  for (const url of [...new Set(candidates)]) {
    try {
      return await requestBinary(url, {
        headers: { Authorization: `Bearer ${tenantAccessToken}` }
      })
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('飞书图片没有可用的下载地址')
}

async function uploadImageToCloudStorage(attachment, recordId, tenantAccessToken) {
  const downloaded = await downloadFeishuImage(attachment, tenantAccessToken)
  const extension = imageExtension(attachment, downloaded.contentType)
  const cloudPath = `products/${String(recordId).replace(/[^a-zA-Z0-9_-]/g, '_')}.${extension}`
  const uploadResult = await cloud.uploadFile({
    cloudPath,
    fileContent: downloaded.buffer
  })
  return { imageUrl: uploadResult.fileID, imageFileId: uploadResult.fileID }
}

async function syncFeishuImage({ recordId, token, name = '', type = '' }) {
  if (!recordId || !token) throw new Error('缺少商品记录 ID 或飞书图片 token')
  const tenantAccessToken = await getTenantAccessToken()
  return uploadImageToCloudStorage({ token, name, type }, recordId, tenantAccessToken)
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  async function run() {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await worker(items[index], index)
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => run())
  await Promise.all(runners)
  return results
}

function aliasesFor(name) {
  const clean = name.trim()
  const compact = clean.replace(/\s+/g, '')
  return [...new Set([clean, compact].filter(Boolean))]
}

async function getTenantAccessToken() {
  const now = Date.now()
  if (tenantAccessTokenCache.token && tenantAccessTokenCache.expiresAt > now + 60 * 1000) {
    return tenantAccessTokenCache.token
  }
  if (!tenantAccessTokenPromise) {
    tenantAccessTokenPromise = (async () => {
      const payload = await requestJson(`${FEISHU_API}/auth/v3/tenant_access_token/internal`, {
        method: 'POST',
        body: { app_id: process.env.FEISHU_APP_ID, app_secret: process.env.FEISHU_APP_SECRET }
      })
      if (payload.code !== 0 || !payload.tenant_access_token) throw new Error(`获取飞书访问令牌失败：${payload.msg || 'unknown error'}`)
      tenantAccessTokenCache = {
        token: payload.tenant_access_token,
        expiresAt: now + Number(payload.expire || 7200) * 1000
      }
      return payload.tenant_access_token
    })().finally(() => {
      tenantAccessTokenPromise = null
    })
  }
  return tenantAccessTokenPromise
}

async function createInquiryRecord(fields) {
  const token = await getTenantAccessToken()
  const baseToken = encodeURIComponent(process.env.FEISHU_BASE_TOKEN || DEFAULT_BASE_TOKEN)
  const tableId = encodeURIComponent(process.env.FEISHU_INQUIRY_TABLE_ID || DEFAULT_INQUIRY_TABLE_ID)
  const payload = await requestJson(`${FEISHU_API}/bitable/v1/apps/${baseToken}/tables/${tableId}/records`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: { fields }
  })
  if (payload.code !== 0 || !payload.data || !payload.data.record) {
    throw new Error(`写入飞书询盘表失败：${payload.msg || 'unknown error'}`)
  }
  const record = payload.data.record
  if (!record.record_id) return record

  // 自动编号/公式字段有时不会出现在创建接口的即时响应里，
  // 写入后短暂重试回读，确保前端拿到的就是飞书表格里显示的编号。
  for (const waitMs of [0, 450, 900]) {
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs))
    try {
      const latest = await requestJson(`${FEISHU_API}/bitable/v1/apps/${baseToken}/tables/${tableId}/records/${encodeURIComponent(record.record_id)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (latest.code === 0 && latest.data && latest.data.record) {
        const latestRecord = latest.data.record
        if (inquiryNumberValue(latestRecord.fields) || waitMs === 900) return latestRecord
      }
    } catch (error) {
      if (waitMs === 900) console.warn('询盘写入成功，但回读飞书询盘编号失败：', error.message)
    }
  }
  return record
}

async function loadCatalogFromFeishu({ syncImages = false } = {}) {
  const token = await getTenantAccessToken()
  const baseToken = encodeURIComponent(process.env.FEISHU_BASE_TOKEN || DEFAULT_BASE_TOKEN)
  const tableId = encodeURIComponent(process.env.FEISHU_TABLE_ID || DEFAULT_TABLE_ID)
  let pageToken = ''
  const records = []

  do {
    const url = new URL(`${FEISHU_API}/bitable/v1/apps/${baseToken}/tables/${tableId}/records/search`)
    url.searchParams.set('page_size', '500')
    if (process.env.FEISHU_VIEW_ID) url.searchParams.set('view_id', process.env.FEISHU_VIEW_ID)
    PRICE_FIELDS.forEach(field => url.searchParams.append('field_names', field))
    if (pageToken) url.searchParams.set('page_token', pageToken)
    const payload = await requestJson(url.toString(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {}
    })
    if (payload.code !== 0) throw new Error(`查询飞书价格表失败：${payload.msg || 'unknown error'}`)
    const data = payload.data || {}
    records.push(...(data.items || []))
    pageToken = data.has_more ? data.page_token || '' : ''
  } while (pageToken)

  const catalog = (await mapWithConcurrency(records, 3, async record => {
    const fields = record.fields || {}
    const name = valueText(fields['文本']).trim()
    const listedPrice = valueNumber(fields['每斤价格'])
    const boxKg = valueNumber(fields['箱规（公斤）'])
    const listedBoxPrice = valueNumber(fields['总价'])
    const boxPrice = listedBoxPrice !== null
      ? listedBoxPrice
      : (listedPrice !== null && boxKg !== null ? listedPrice * boxKg * 2 : null)
    if (!name || boxPrice === null || boxPrice < 0) return null
    const price = boxKg && boxKg > 0 ? boxPrice / (boxKg * 2) : listedPrice
    if (price === null || price < 0) return null
    const attachment = imageAttachment(fields['图片'])
    const sourceImage = imageUrl(fields['图片'])
    let storedImage = { imageUrl: sourceImage, imageFileId: '' }
    if (syncImages && attachment) {
      try {
        storedImage = await uploadImageToCloudStorage(attachment, record.record_id, token)
      } catch (error) {
        console.warn(`产品“${name}”图片同步到云存储失败：`, error.message)
      }
    }
    return {
      id: record.record_id,
      name,
      aliases: aliasesFor(name),
      unit: '斤',
      quoteUnit: (require('./catalog').find(p => p.name === name) || {}).quoteUnit || '箱',
      imageUrl: storedImage.imageUrl,
      imageFileId: storedImage.imageFileId,
      imageToken: attachment ? attachment.token : '',
      imageName: attachment ? attachment.name : '',
      imageType: attachment ? attachment.type : '',
      price,
      boxKg,
      boxPrice,
      currency: 'CNY',
      active: true
    }
  })).filter(Boolean)

  if (!catalog.length) throw new Error('飞书价格表没有可用的“文本 + 总价”整箱价格记录')
  return catalog
}

module.exports = { hasFeishuConfig, loadCatalogFromFeishu, requestJson, syncFeishuImage, createInquiryRecord }
