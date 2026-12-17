const cloud = require('wx-server-sdk')
const fallbackCatalog = require('./catalog')
const { hasFeishuConfig, loadCatalogFromFeishu, syncFeishuImage, createInquiryRecord } = require('./feishu')
const { validateCustomerName, checkAndRecord } = require('./inquiry-guard')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
  timeout: 150000
})

const CATALOG_CACHE_MS = 15 * 1000
let catalogCache = null
let catalogCacheAt = 0

async function loadCatalog({ syncImages = false } = {}) {
  if (!hasFeishuConfig()) {
    return { items: fallbackCatalog.filter(item => item.active !== false), source: '本地价格库' }
  }
  if (!syncImages && catalogCache && Date.now() - catalogCacheAt < CATALOG_CACHE_MS) {
    return { items: catalogCache, source: '飞书价格库（15秒缓存）' }
  }
  const items = await loadCatalogFromFeishu({ syncImages })
  if (!syncImages) {
    catalogCache = items
    catalogCacheAt = Date.now()
  }
  return { items, source: '飞书实时价格库' }
}

function boxPrice(product) {
  const listed = Number(product && product.boxPrice)
  if (Number.isFinite(listed) && listed >= 0) return listed
  const perJin = Number(product && product.price)
  const boxKg = Number(product && product.boxKg)
  if (Number.isFinite(perJin) && Number.isFinite(boxKg) && boxKg > 0) return perJin * boxKg * 2
  return Number.isFinite(perJin) ? perJin : 0
}

function productByName(name, catalog) {
  const target = String(name || '').trim().toLowerCase()
  return catalog.find(item => [item.name, ...(item.aliases || [])]
    .map(value => String(value).trim().toLowerCase()).includes(target))
}

function parseOffline(message, catalog) {
  const found = []
  catalog.forEach(product => {
    const aliases = [product.name, ...(product.aliases || [])].sort((a, b) => b.length - a.length)
    aliases.forEach(alias => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const patterns = [
        new RegExp('(\\d+(?:\\.\\d+)?)\\s*(?:箱|个|件|台|套|份)?\\s*' + escaped, 'ig'),
        new RegExp(escaped + '\\s*(?:要|需要|数量为|x|×|\\*|[:：=])?\\s*(\\d+(?:\\.\\d+)?)', 'ig')
      ]
      patterns.forEach(pattern => {
        let match
        while ((match = pattern.exec(message))) {
          const quantity = Number(match[1] || match[2])
          if (quantity > 0) found.push({ product, quantity, start: match.index, end: pattern.lastIndex })
        }
      })
    })
  })
  found.sort((a, b) => a.start - b.start)
  const selected = found.filter((item, index) => !found.slice(0, index).some(previous => item.start < previous.end && item.end > previous.start))
  const grouped = Object.create(null)
  selected.forEach(item => {
    grouped[item.product.id] = grouped[item.product.id] || { product: item.product, quantity: 0 }
    grouped[item.product.id].quantity += item.quantity
  })
  const items = Object.values(grouped).map(item => ({ product_name: item.product.name, quantity: item.quantity }))
  return {
    items,
    summary: items.length ? '客户需要' + items.map(item => `${item.quantity}${productByName(item.product_name, catalog).quoteUnit || '箱'}${item.product_name}`).join('、') : '未识别到明确的产品和数量'
  }
}

function fallbackReply(quoteItems, total, warnings) {
  if (!quoteItems.length) {
    return warnings && warnings.length
      ? `${warnings[0]}，请告诉我准确的产品名称和数量。`
      : '我暂时没有识别到明确的产品和数量，请告诉我产品名称及箱数。'
  }
  const details = quoteItems.map(item => `${item.product_name}${item.quantity}${item.unit}`).join('、')
  return `已按当前价格库计算：${details}，合计 ¥${total.toFixed(2)}。`
}

function validateItems(parsed, catalog) {
  const warnings = []
  const items = []
  if (!parsed || !Array.isArray(parsed.items)) throw new Error('规则解析结果缺少产品列表')
  parsed.items.forEach(raw => {
    const product = productByName(raw.product_name || raw.name, catalog)
    if (!product) {
      warnings.push(`产品“${raw.product_name || '未命名'}”不在价格库中，已拒绝报价`)
      return
    }
    const quantity = Number(raw.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      warnings.push(`产品“${product.name}”的数量必须大于 0，已忽略`)
      return
    }
    items.push({ product, quantity })
  })
  return { items, warnings }
}

function buildQuoteResponse(message, quoteItems, warnings, parserMode, summary) {
  const total = Number(quoteItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2))
  const customerReply = fallbackReply(quoteItems, total, warnings)
  return {
    message,
    parser_mode: parserMode,
    ai_result: {
      items: quoteItems.map(item => ({ product_name: item.product_name, quantity: item.quantity })),
      summary: summary || ''
    },
    quote_items: quoteItems,
    total,
    currency: 'CNY',
    ai_enabled: false,
    ai_error: null,
    customer_reply: customerReply,
    reply_mode: '规则回复',
    ai_reply_error: null,
    warnings,
    calculation: '金额由代码根据价格库计算，前端报价不调用 AI'
  }
}

function createQuote(message, catalog) {
  const parsed = parseOffline(message, catalog)
  const validated = validateItems(parsed, catalog)
  const quoteItems = validated.items.map(({ product, quantity }) => ({
    product_id: product.id,
    product_name: product.name,
    quantity,
    unit: product.quoteUnit || '箱',
    unit_price: boxPrice(product),
    amount: Number((quantity * boxPrice(product)).toFixed(2)),
    currency: product.currency || 'CNY'
  }))
  return buildQuoteResponse(message, quoteItems, validated.warnings, '规则解析', parsed.summary)
}

function normalizeInquiryItems(rawItems, catalog) {
  if (!Array.isArray(rawItems) || !rawItems.length) throw new Error('没有可提交的报价产品')
  const grouped = Object.create(null)
  rawItems.forEach(raw => {
    const product = productByName(raw.product_name || raw.productName || raw.name, catalog)
    if (!product) throw new Error(`产品“${raw.product_name || raw.productName || '未命名'}”不在当前价格库中`)
    const quantity = Number(raw.quantity)
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 999999) throw new Error(`产品“${product.name}”的数量必须大于 0`)
    grouped[product.id] = grouped[product.id] || { product, quantity: 0 }
    grouped[product.id].quantity += quantity
  })
  return Object.values(grouped).map(({ product, quantity }) => ({
    product_id: product.id,
    product_name: product.name,
    quantity,
    unit: product.quoteUnit || '箱',
    unit_price: boxPrice(product),
    amount: Number((quantity * boxPrice(product)).toFixed(2)),
    currency: product.currency || 'CNY'
  }))
}

function createQuoteFromItems(message, rawItems, catalog) {
  const quoteItems = normalizeInquiryItems(rawItems, catalog)
  return buildQuoteResponse(message, quoteItems, [], '商品卡选择', inquirySummary(quoteItems))
}

function inquirySummary(quoteItems) {
  return quoteItems.map(item => `${item.product_name}${item.quantity}${item.unit}`).join('、')
}

function inquiryDetails(quoteItems) {
  return quoteItems
    .map(item => `${item.product_name} ${item.quantity}${item.unit} × ¥${Number(item.unit_price).toFixed(2)} = ¥${Number(item.amount).toFixed(2)}`)
    .join('；')
}

function fieldText(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(fieldText).filter(Boolean).join(' ')
  if (typeof value === 'object') {
    for (const key of ['text', 'value', 'name']) {
      if (value[key] !== undefined && value[key] !== null) return fieldText(value[key])
    }
  }
  return ''
}

function inquiryNumberFromFields(fields) {
  const entries = Object.entries(fields || {})
  const normalized = name => String(name).replace(/\s+/g, '')
  const preferred = entries.find(([name]) => normalized(name) === '询盘编号')
  const fallback = entries.find(([name]) => ['自动编号', '编号'].includes(normalized(name)))
  return fieldText((preferred || fallback || [])[1]).trim()
}

async function createInquiry(event, catalog) {
  if (!hasFeishuConfig()) throw new Error('未配置飞书应用，暂时无法保存询盘')
  const customerName = validateCustomerName(event.customer_name || event.customerName)
  const message = String(event.message || '').trim().slice(0, 500) || '用户通过商品卡选择产品'

  // 只接收产品和数量，单价、明细和总额全部在服务端按最新价格库重算。
  const quoteItems = normalizeInquiryItems(event.quote_items || event.quoteItems, catalog)
  const wxContext = cloud.getWXContext ? cloud.getWXContext() : {}
  await checkAndRecord({ openid: String(wxContext.OPENID || ''), quoteItems })
  const total = Number(quoteItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2))
  const fields = {
    客户称呼: customerName || '未填写',
    客户原话: message,
    AI摘要: inquirySummary(quoteItems),
    报价明细: inquiryDetails(quoteItems),
    报价JSON: JSON.stringify({ items: quoteItems, total, currency: 'CNY' }),
    报价总额: total,
    询盘状态: '待跟进',
    来源: '小程序',
    邮件状态: '未配置'
  }
  const record = await createInquiryRecord(fields)
  const recordFields = record.fields || {}
  return {
    inquiry_id: record.record_id || '',
    inquiry_number: inquiryNumberFromFields(recordFields),
    quote_items: quoteItems,
    total,
    currency: 'CNY',
    summary: inquirySummary(quoteItems),
    email_status: '未配置',
    notice: '询盘已写入飞书，邮箱通知尚未配置'
  }
}

exports.main = async event => {
  try {
    if (event.action === 'sync-image') {
      if (!hasFeishuConfig()) return { error: '未配置飞书应用，无法同步图片' }
      const {items} = await loadCatalog()
      const item = items.find(p => p.id === event.record_id && p.imageToken === event.image_token)
      if (!item) return { error: '只有当前商品库中的图片可以同步' }
      const synced = await syncFeishuImage({
        recordId: String(event.record_id || ''),
        token: String(event.image_token || ''),
        name: String(event.image_name || ''),
        type: String(event.image_type || '')
      })
      return { ...synced }
    }
    if (event.action !== 'catalog' && event.action !== 'quote' && event.action !== 'create-inquiry') return { error: '不支持的 action' }
    // 先做不依赖飞书的输入校验，异常提交不触发价格表读取和飞书网络请求。
    if (event.action === 'create-inquiry') {
      validateCustomerName(event.customer_name || event.customerName)
    }
    const catalogResult = await loadCatalog({ syncImages: false })
    const catalog = catalogResult.items
    if (event.action === 'catalog') {
      return { items: catalog, source: catalogResult.source }
    }
    if (event.action === 'create-inquiry') {
      return { ...(await createInquiry(event, catalog)), catalog_source: catalogResult.source }
    }
    const rawQuoteItems = event.quote_items || event.quoteItems
    if (Array.isArray(rawQuoteItems) && rawQuoteItems.length) {
      return { ...(createQuoteFromItems(String(event.message || '').trim(), rawQuoteItems, catalog)), catalog_source: catalogResult.source }
    }
    if (!String(event.message || '').trim()) return { error: '请选择产品或填写询价内容' }
    return { ...(await createQuote(String(event.message), catalog)), catalog_source: catalogResult.source }
  } catch (error) {
    console.error(error)
    return { error: error.message || '报价失败' }
  }
}
