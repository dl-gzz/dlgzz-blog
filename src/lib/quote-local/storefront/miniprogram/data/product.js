function formatMoney(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  return number.toFixed(2).replace(/\.?0+$/, '')
}

function decorateProduct(item, index) {
  const rawName = String(item.name || '')
  const gradeMatch = rawName.match(/^(.*?)[（(]([^（）()]*)[）)]$/)
  const displayName = gradeMatch ? gradeMatch[1].trim() : rawName
  const grade = gradeMatch ? gradeMatch[2].trim() : ''
  const listedBoxPrice = Number(item.boxPrice)
  const resolvedBoxPrice = Number.isFinite(listedBoxPrice)
    ? listedBoxPrice
    : Number(item.price || 0) * Number(item.boxKg || 0) * 2
  return Object.assign({}, item, {
    icon: String(index + 1).padStart(2, '0'),
    displayName,
    grade,
    priceText: item.price == null ? '' : formatMoney(item.price),
    boxPrice: resolvedBoxPrice,
    boxPriceText: formatMoney(resolvedBoxPrice),
    boxUnit: item.quoteUnit || '箱',
    description: item.description || (item.boxKg ? `${item.boxKg}公斤/箱` : '按箱计价'),
    intro: item.intro || '产品页展示每斤参考价和整箱价格；批发询价按箱选择，系统会根据最新价格库自动计算总价。产地、等级和包装细节以实际业务资料为准。',
    imageUrl: item.imageUrl || item.image_url || ''
  })
}

function findProductById(products, id) {
  return products.find(item => String(item.id) === String(id)) || null
}

function resolveImageUrls(products) {
  const list = Array.isArray(products) ? products : []
  if (!wx.cloud || typeof wx.cloud.getTempFileURL !== 'function') return Promise.resolve(list)
  const fileIds = [...new Set(list.map(item => item.imageFileId || '') .filter(Boolean))]
  if (!fileIds.length) return Promise.resolve(list)
  return wx.cloud.getTempFileURL({ fileList: fileIds }).then(response => {
    const urlMap = {}
    ;(response.fileList || []).forEach(item => {
      if (item.fileID && item.tempFileURL) urlMap[item.fileID] = item.tempFileURL
    })
    return list.map(item => {
      const resolved = urlMap[item.imageFileId]
      return resolved ? Object.assign({}, item, { imageUrl: resolved }) : item
    })
  }).catch(error => {
    console.warn('云存储图片地址转换失败，保留原图片地址', error)
    return list
  })
}

function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  async function run() {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await worker(items[index], index)
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => run())
  return Promise.all(workers).then(() => results)
}

function syncProductImages(products) {
  const list = Array.isArray(products) ? products : []
  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') return Promise.resolve(list)
  const cache = wx.getStorageSync('quotation-image-cache') || {}
  const prepared = list.map(item => {
    const cached = cache[item.id]
    if (cached && cached.token && cached.token === item.imageToken && cached.fileId) {
      return Object.assign({}, item, { imageUrl: cached.fileId, imageFileId: cached.fileId })
    }
    return item
  })
  const targets = prepared
    .map((item, index) => ({ item, index }))
    .filter(entry => entry.item.imageToken && !entry.item.imageFileId)
  return mapWithConcurrency(targets, 4, async entry => {
    try {
      const response = await wx.cloud.callFunction({
        name: 'quotation',
        data: {
          action: 'sync-image',
          record_id: entry.item.id,
          image_token: entry.item.imageToken,
          image_name: entry.item.imageName,
          image_type: entry.item.imageType
        }
      })
      const result = response.result || {}
      if (result.error || !result.imageFileId) throw new Error(result.error || '图片同步未返回 fileID')
      prepared[entry.index] = Object.assign({}, entry.item, {
        imageUrl: result.imageUrl || result.imageFileId,
        imageFileId: result.imageFileId
      })
      cache[entry.item.id] = { token: entry.item.imageToken, fileId: result.imageFileId }
    } catch (error) {
      console.warn(`产品“${entry.item.name}”图片同步失败`, error)
    }
  }).then(() => {
    wx.setStorageSync('quotation-image-cache', cache)
    return resolveImageUrls(prepared)
  })
}

module.exports = { decorateProduct, findProductById, formatMoney, resolveImageUrls, syncProductImages }
