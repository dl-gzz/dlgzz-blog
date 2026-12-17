const shop = require('../../data/store')
const live = Boolean(shop.cloudEnvId && wx.cloud)
const LOCAL_CATALOG = require('../../data/catalog')
const { decorateProduct, formatMoney, syncProductImages } = require('../../data/product')

function priceText(value) {
  return formatMoney(value)
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(value).replace(/0+$/, '').replace(/\.$/, '')
}

function findProduct(name, catalog) {
  const normalized = String(name || '').trim().toLowerCase().replace(/\s+/g, '')
  return catalog.find(product => [product.name].concat(product.aliases || [])
    .map(item => String(item).trim().toLowerCase().replace(/\s+/g, '')).includes(normalized))
}

function splitProductName(name) {
  const rawName = String(name || '')
  const gradeMatch = rawName.match(/^(.*?)[（(]([^（）()]*)[）)]$/)
  return {
    displayName: gradeMatch ? gradeMatch[1].trim() : rawName,
    grade: gradeMatch ? gradeMatch[2].trim() : ''
  }
}

function makeLocalQuoteFromItems(selectedItems, catalog) {
  const quoteItems = (selectedItems || []).map(item => {
    const product = findProduct(item.productName || item.product_name, catalog)
    if (!product) return null
    const quantity = Number(item.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) return null
    const boxPrice = Number(product.boxPrice || 0)
    const amount = Number((quantity * boxPrice).toFixed(2))
    const nameParts = splitProductName(product.name)
    return {
      productId: product.id,
      productName: product.name,
      productDisplayName: nameParts.displayName,
      productGrade: nameParts.grade,
      quantity,
      unit: product.boxUnit || product.quoteUnit || '箱',
      unitPrice: boxPrice,
      unitPriceText: priceText(boxPrice),
      amount,
      amountText: priceText(amount),
      currency: product.currency || 'CNY'
    }
  }).filter(Boolean)
  const total = Number(quoteItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2))
  return {
    quoteItems,
    total,
    totalText: priceText(total),
    currency: 'CNY',
    parserMode: '商品卡选择',
    customerReply: quoteItems.length
      ? `已按当前价格库计算：${quoteItems.map(item => `${item.productName}${formatNumber(item.quantity)}${item.unit}`).join('、')}，合计 ¥${priceText(total)}。`
      : '请先选择产品和数量。',
    replyMode: '规则回复',
    warnings: [],
    json: JSON.stringify({ items: selectedItems || [], total }, null, 2)
  }
}

function quoteDate() {
  const now = new Date()
  const pad = value => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function wrapCanvasText(text, maxChars) {
  const chars = String(text || '').split('')
  const lines = []
  let line = ''
  chars.forEach(char => {
    if ((line + char).length > maxChars) {
      if (line) lines.push(line)
      line = char
    } else {
      line += char
    }
  })
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

function textValue(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(' ')
  if (typeof value === 'object') {
    for (const key of ['text', 'value', 'name']) {
      if (value[key] !== undefined && value[key] !== null) return textValue(value[key])
    }
  }
  return ''
}

function drawCanvasRight(context, value, right, y) {
  const text = String(value || '')
  const metrics = typeof context.measureText === 'function' ? context.measureText(text) : null
  const textWidth = metrics && Number.isFinite(Number(metrics.width)) ? Number(metrics.width) : text.length * 20
  context.fillText(text, right - textWidth, y)
}

function drawCanvasCenter(context, value, center, y) {
  const text = String(value || '')
  const metrics = typeof context.measureText === 'function' ? context.measureText(text) : null
  const textWidth = metrics && Number.isFinite(Number(metrics.width)) ? Number(metrics.width) : text.length * 20
  context.fillText(text, center - textWidth / 2, y)
}

function fitCanvasFontSize(context, value, maxWidth, maxSize, minSize) {
  const text = String(value || '')
  let size = maxSize
  const widthOf = () => {
    const metrics = typeof context.measureText === 'function' ? context.measureText(text) : null
    return metrics && Number.isFinite(Number(metrics.width)) ? Number(metrics.width) : text.length * size
  }
  context.setFontSize(size)
  while (size > minSize && widthOf() > maxWidth) {
    size -= 1
    context.setFontSize(size)
  }
  return size
}

Page({
  data: {
    shop, live,
    message: '',
    answers: shop.fields.map(() => ''),
    catalog: LOCAL_CATALOG.map(item => Object.assign({}, decorateProduct(item), { selectedQuantity: 0 })),
    catalogSource: '本地示例价格',
    selectedItems: [],
    selectedCount: 0,
    selectedTotalText: '0',
    canQuote: false,
    result: null,
    loading: false,
    customerName: '',
    inquirySubmitted: false,
    inquiryNumber: '',
    inquiryError: '',
    quoteImagePath: '',
    quoteCanvasHeight: 1200,
    imageGenerating: false,
    pendingProductName: ''
  },

  onLoad(options) {
    if (options && options.product) {
      this.setData({ pendingProductName: decodeURIComponent(options.product) }, () => this.applyPendingProduct(this.data.catalog))
    }
    this.refreshSelection(this.data.catalog)
    this.loadCatalog()
  },

  onShow() {
    if (wx.showShareMenu) {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      })
    }
  },

  onShareAppMessage() {
    return {
      title: shop.brand + '｜选择产品计算批发报价',
      path: '/pages/index/index'
    }
  },

  onShareTimeline() {
    return {
      title: shop.brand + '｜选择产品计算批发报价'
    }
  },

  applyPendingProduct(catalog) {
    const product = findProduct(this.data.pendingProductName, catalog || [])
    if (!product) return
    const nextCatalog = (catalog || []).map(item => item.id === product.id
      ? Object.assign({}, item, { selectedQuantity: Math.max(1, Number(item.selectedQuantity || 0)) })
      : item)
    this.setData(Object.assign({ pendingProductName: '' }, this.refreshSelection(nextCatalog)))
  },

  preserveQuantities(products) {
    const previous = {}
    ;(this.data.catalog || []).forEach(item => {
      previous[item.id] = Number(item.selectedQuantity || 0)
    })
    return products.map(item => Object.assign({}, item, { selectedQuantity: previous[item.id] || 0 }))
  },

  refreshSelection(catalog) {
    const selectedItems = (catalog || []).filter(item => Number(item.selectedQuantity || 0) > 0).map(item => ({
      productName: item.name,
      quantity: Number(item.selectedQuantity)
    }))
    const total = selectedItems.reduce((sum, item) => {
      const product = findProduct(item.productName, catalog)
      return sum + (product ? item.quantity * Number(product.boxPrice || 0) : 0)
    }, 0)
    return {
      catalog,
      selectedItems,
      selectedCount: selectedItems.length,
      selectedTotalText: priceText(total),
      canQuote: selectedItems.length > 0
    }
  },

  changeQuantity(event) {
    if (this.data.loading || this.data.imageGenerating) return
    const id = String(event.currentTarget.dataset.id || '')
    const delta = Number(event.currentTarget.dataset.delta || 0)
    const catalog = (this.data.catalog || []).map(item => {
      if (String(item.id) !== id) return item
      return Object.assign({}, item, { selectedQuantity: Math.min(999999, Math.max(0, Number(item.selectedQuantity || 0) + delta)) })
    })
    this.setData(Object.assign({ result: null, inquirySubmitted: false, inquiryNumber: '', inquiryError: '', quoteImagePath: '' }, this.refreshSelection(catalog)))
  },

  backToIntro() {
    wx.navigateBack()
  },

  loadCatalog() {
    if (!live) return
    wx.cloud.callFunction({ name: 'quotation', data: { action: 'catalog' } }).then(response => {
      if (response.result && response.result.items && response.result.items.length) {
        const products = response.result.items.map(decorateProduct)
        syncProductImages(products).then(resolvedProducts => {
          const catalog = this.preserveQuantities(resolvedProducts)
          this.setData(Object.assign({
            catalogSource: response.result.source || '飞书价格库'
          }, this.refreshSelection(catalog)), () => this.applyPendingProduct(this.data.catalog))
        })
      }
    }).catch(error => {
      console.warn('云端价格库暂不可用，使用本地 Demo 价格库', error)
    })
  },

  createQuote() {
    const selectedItems = this.data.selectedItems || []
    if (!selectedItems.length) {
      wx.showToast({ title: '请先选择产品和数量', icon: 'none' })
      return
    }
    this.setData({ loading: true, result: null, inquirySubmitted: false, inquiryNumber: '', inquiryError: '', quoteImagePath: '' })
    const message = this.orderMessage()
    if (!live) {
      const result = makeLocalQuoteFromItems(selectedItems, this.data.catalog)
      this.setData({result,loading:false})
      return
    }
    const request = live
      ? wx.cloud.callFunction({ name: 'quotation', data: { action: 'quote', message, quoteItems: selectedItems } }).then(response => response.result)
      : Promise.resolve(null)
    request.then(result => {
      if (!result || result.error) throw new Error((result && result.error) || '云函数未返回结果')
      this.setData({ result: this.formatResult(result) })
    }).catch(error => {
      console.warn('云函数暂不可用，切换本地 Demo 逻辑', error)
      const result = makeLocalQuoteFromItems(selectedItems, this.data.catalog)
      result.warnings.unshift('云函数未连接，当前使用本地 Demo 价格库')
      this.setData({ result })
    }).then(() => {
      this.setData({ loading: false })
    })
  },

  makeQuoteImage() {
    if (this.data.imageGenerating) return
    if (!this.data.result || !this.data.result.quoteItems || !this.data.result.quoteItems.length) {
      wx.showToast({ title: '请先计算有效报价', icon: 'none' })
      return
    }
    const customerName = String(this.data.customerName || '').trim()
    if (!customerName) {
      wx.showToast({ title: '请填写微信名字', icon: 'none' })
      return
    }

    const quoteItems = (this.data.result.quoteItems || []).map(item => ({
      productName: item.productName || item.product_name,
      quantity: item.quantity
    }))
    const message = this.orderMessage()
    this.setData({ imageGenerating: true, inquiryError: '', quoteImagePath: '' })
    if (!live) {
      const result = makeLocalQuoteFromItems(quoteItems, this.data.catalog)
      const id = 'DEMO-' + Date.now().toString().slice(-8)
      return this.buildQuoteImage(result, customerName, id, message).then(path => {
        this.setData({ quoteImagePath: path, imageGenerating: false, inquirySubmitted: true, inquiryNumber: id })
      }).catch(() => this.setData({ imageGenerating:false, inquiryError:'图片生成失败，请重试' }))
    }
    wx.cloud.callFunction({
      name: 'quotation',
      data: {
        action: 'create-inquiry',
        customerName,
        message,
        quoteItems
      }
    }).then(response => {
      const result = response.result || {}
      if (result.error) throw new Error(result.error)
      const canonicalQuote = this.formatResult(result)
      // 只展示飞书“询盘编号”字段；不要把 record_id 当成询盘编号显示。
      const inquiryNumber = textValue(result.inquiry_number)
      this.setData({
        inquirySubmitted: true,
        inquiryNumber,
        result: canonicalQuote
      })
      return this.buildQuoteImage(canonicalQuote, customerName, inquiryNumber, message)
        .then(path => {
          this.setData({ quoteImagePath: path, imageGenerating: false })
          wx.showToast({ title: '报价图片已制作', icon: 'success' })
        })
        .catch(imageError => {
          // 报价信息已在后台留存；图片失败时保留留存状态并显示错误。
          this.setData({
            imageGenerating: false,
            inquiryError: `报价信息已留存，但图片制作失败：${imageError.message || '请重试'}`
          })
          wx.showToast({ title: '信息已留存，图片制作失败', icon: 'none' })
        })
    }).catch(error => {
      this.setData({ imageGenerating: false, inquiryError: error.message || '制作失败，请稍后重试' })
      wx.showToast({ title: error.message || '制作失败，请稍后重试', icon: 'none' })
    })
  },

  updateContact(changes) {
    if (this.data.imageGenerating) return
    this.setData(Object.assign({ inquirySubmitted: false, inquiryNumber: '', inquiryError: '', quoteImagePath: '' }, changes))
  },

  onCustomerNameInput(event) {
    this.updateContact({ customerName: event.detail.value })
  },

  orderMessage() {
    const parts = shop.fields.map((field,i)=>this.data.answers[i].trim() ? field+'：'+this.data.answers[i].trim() : '')
    parts.push(this.data.message.trim())
    return parts.filter(Boolean).join(' · ').slice(0,500) || '用户通过商品卡选择产品'
  },

  onFieldInput(event) {
    const answers = this.data.answers.slice()
    answers[event.currentTarget.dataset.index] = event.detail.value
    this.updateContact({ answers })
  },

  onMessageInput(event) {
    this.updateContact({ message: event.detail.value })
  },

  buildQuoteImage(quote, customerName, inquiryNumber, message) {
    const items = (quote.quoteItems || []).map(item => Object.assign({}, item, {
      productName: item.productName || item.product_name,
      productDisplayName: item.productDisplayName || splitProductName(item.productName || item.product_name).displayName,
      productGrade: item.productGrade || splitProductName(item.productName || item.product_name).grade,
      quantity: Number(item.quantity || 0),
      unitPrice: Number(item.unitPrice != null ? item.unitPrice : item.unit_price),
      amount: Number(item.amount || 0)
    }))
    const width = 750
    const rowHeight = 116
    const defaultMessage = '用户通过商品卡选择产品'
    const note = String(message || '').trim()
    const hasMessage = Boolean(note && note !== defaultMessage)
    const headerHeight = 214
    const infoTop = 238
    const infoHeight = hasMessage ? 174 : 142
    const detailTop = infoTop + infoHeight + 24
    const detailHeaderHeight = 64
    const rowsTop = detailTop + detailHeaderHeight
    const rowsHeight = Math.max(items.length, 1) * rowHeight
    const totalTop = rowsTop + rowsHeight + 22
    const totalHeight = 100
    const footerTop = totalTop + totalHeight + 24
    const footerHeight = 132
    const height = footerTop + footerHeight
    this.setData({ quoteCanvasHeight: height })

    return new Promise((resolve, reject) => {
      if (!wx.createCanvasContext || !wx.canvasToTempFilePath) {
        reject(new Error('当前微信版本不支持报价图片'))
        return
      }
      const context = wx.createCanvasContext('quoteCanvas', this)
      context.setFillStyle('#f4f1ea')
      context.fillRect(0, 0, width, height)
      context.setFillStyle('#1f1f1d')
      context.fillRect(0, 0, width, headerHeight)
      context.setFillStyle('#a43b2d')
      context.fillRect(0, 0, width, 10)
      context.setFillStyle('#f7f2e8')
      context.setFontSize(24)
      context.fillText(shop.brand, 52, 62)
      context.setFontSize(44)
      context.fillText('批发报价单', 52, 122)
      context.setFillStyle('#d4cfc4')
      context.setFontSize(20)
      context.fillText(live ? '批发报价 · 价格来自实时价格库' : '本地试算 · 示例价格', 52, 164)
      context.fillText(quoteDate(), 52, 194)

      context.setFillStyle('#a43b2d')
      context.fillRect(500, 42, 198, 128)
      context.setFillStyle('#fbeee9')
      context.setFontSize(20)
      drawCanvasCenter(context, '报价合计', 599, 78)
      context.setFillStyle('#ffffff')
      context.setFontSize(38)
      drawCanvasCenter(context, `¥${priceText(quote.total)}`, 599, 136)

      context.setFillStyle('#fffdf9')
      context.fillRect(28, infoTop, width - 56, infoHeight)
      context.setFillStyle('#a43b2d')
      context.fillRect(28, infoTop, 8, infoHeight)
      context.setFillStyle('#8a8176')
      context.setFontSize(18)
      context.fillText('客户', 54, infoTop + 34)
      drawCanvasRight(context, '询盘编号', 698, infoTop + 34)
      context.setFillStyle('#1f1f1d')
      context.setFontSize(28)
      context.fillText(String(customerName || '客户').slice(0, 18), 54, infoTop + 76)
      context.setFillStyle(inquiryNumber ? '#1f1f1d' : '#a43b2d')
      context.setFontSize(22)
      drawCanvasRight(context, inquiryNumber ? String(inquiryNumber).slice(-24) : '待读取飞书编号', 698, infoTop + 76)
      context.setFillStyle('#e8e2d9')
      context.fillRect(54, infoTop + 96, width - 108, 1)
      if (hasMessage) {
        context.setFillStyle('#8a8176')
        context.setFontSize(18)
        context.fillText('客户留言', 54, infoTop + 126)
        context.setFillStyle('#4d4841')
        context.setFontSize(20)
        const noteLines = wrapCanvasText(note, 34)
        noteLines.slice(0, 1).forEach((line, index) => context.fillText(line, 150, infoTop + 126 + index * 28))
      }

      context.setFillStyle('#1f1f1d')
      context.setFontSize(28)
      context.fillText('报价明细', 52, detailTop + 36)
      context.setFillStyle('#8a8176')
      context.setFontSize(18)
      drawCanvasRight(context, '金额', 698, detailTop + 35)
      context.setFillStyle('#8a8176')
      context.setFontSize(18)
      const columnHeaderY = detailTop + 35
      const quantityRight = 420
      const amountLeft = 698
      drawCanvasRight(context, '数量', quantityRight, columnHeaderY)
      context.fillText('单价', 470, columnHeaderY)

      items.forEach((item, index) => {
        const rowTop = rowsTop + index * rowHeight
        context.setFillStyle(index % 2 ? '#fbf8f3' : '#fffdf9')
        context.fillRect(28, rowTop, width - 56, rowHeight - 1)
        context.setFillStyle('#e8e2d9')
        context.fillRect(54, rowTop + rowHeight - 1, width - 108, 1)
        const name = item.productGrade ? `${item.productDisplayName} · ${item.productGrade}` : item.productDisplayName
        context.setFillStyle('#1f1f1d')
        fitCanvasFontSize(context, name, 270, 23, 18)
        context.fillText(name, 54, rowTop + 48)
        context.setFillStyle('#4d4841')
        context.setFontSize(21)
        drawCanvasRight(context, `${formatNumber(item.quantity)}${item.unit || '箱'}`, quantityRight, rowTop + 48)
        context.setFontSize(20)
        context.fillText(`¥${priceText(item.unitPrice)}`, 470, rowTop + 48)
        context.setFillStyle('#a43b2d')
        context.setFontSize(27)
        drawCanvasRight(context, `¥${priceText(item.amount)}`, amountLeft, rowTop + 49)
      })

      context.setFillStyle('#fffdf9')
      context.fillRect(28, totalTop, width - 56, totalHeight)
      context.setFillStyle('#a43b2d')
      context.fillRect(28, totalTop, 8, totalHeight)
      context.setFillStyle('#4d4841')
      context.setFontSize(23)
      context.fillText('本次报价合计', 54, totalTop + 58)
      context.setFillStyle('#a43b2d')
      context.setFontSize(38)
      drawCanvasRight(context, `¥${priceText(quote.total)}`, 698, totalTop + 62)

      context.setFillStyle('#efe9df')
      context.fillRect(28, footerTop, width - 56, footerHeight)
      context.setFillStyle('#6d665e')
      context.setFontSize(18)
      context.fillText('价格按提交时价格库计算，具体以双方确认为准', 52, footerTop + 34)
      context.setFillStyle('#08734f')
      context.setFontSize(23)
      context.fillText(live ? '报价信息已收到' : '本地模拟报价', 52, footerTop + 75)
      context.setFontSize(20)
      context.fillText(live ? '老板会尽快联系，感谢等待与信任' : '仅供试算，未提交给商家', 52, footerTop + 108)
      context.draw(false, () => {
        wx.canvasToTempFilePath({
          canvasId: 'quoteCanvas',
          x: 0,
          y: 0,
          width,
          height,
          destWidth: width * 2,
          destHeight: height * 2,
          fileType: 'png',
          quality: 1,
          success: response => resolve(response.tempFilePath),
          fail: reject
        }, this)
      })
    })
  },

  previewQuoteImage() {
    if (!this.data.quoteImagePath) return
    wx.previewImage({ current: this.data.quoteImagePath, urls: [this.data.quoteImagePath] })
  },

  shareQuoteImage() {
    if (!this.data.quoteImagePath) {
      wx.showToast({ title: '请先制作报价图片', icon: 'none' })
      return
    }
    if (typeof wx.showShareImageMenu === 'function') {
      wx.showShareImageMenu({
        path: this.data.quoteImagePath,
        fail: error => {
          if (!String(error && error.errMsg || '').includes('cancel')) this.saveQuoteImage()
        }
      })
      return
    }
    this.saveQuoteImage()
  },

  saveQuoteImage() {
    if (!this.data.quoteImagePath) {
      wx.showToast({ title: '请先制作报价图片', icon: 'none' })
      return
    }
    if (typeof wx.saveImageToPhotosAlbum !== 'function') {
      wx.showToast({ title: '当前微信版本不支持保存图片', icon: 'none' })
      return
    }
    const showPhotoSettings = () => {
      if (!wx.showModal) {
        wx.showToast({ title: '请开启相册权限后再保存', icon: 'none' })
        return
      }
      wx.showModal({
        title: '需要相册权限',
        content: '请在微信设置中允许保存图片到系统相册。开启后返回小程序，再点击一次“保存到相册”。',
        confirmText: '去设置',
        cancelText: '稍后再说',
        success: response => {
          if (response.confirm && wx.openSetting) wx.openSetting({})
        }
      })
    }
    const save = () => wx.saveImageToPhotosAlbum({
      filePath: this.data.quoteImagePath,
      success: () => wx.showToast({ title: '已保存', icon: 'success' }),
      fail: error => {
        const text = String(error && error.errMsg || '').toLowerCase()
        if (text.includes('auth') || text.includes('authorize') || text.includes('permission')) {
          showPhotoSettings()
        } else {
          wx.showToast({ title: '保存失败，请稍后重试', icon: 'none' })
        }
      }
    })

    if (typeof wx.getSetting !== 'function') {
      save()
      return
    }
    wx.getSetting({
      success: setting => {
        const authSetting = setting.authSetting || {}
        const photoScope = authSetting['scope.writePhotosAlbum']
        if (photoScope === true) {
          save()
          return
        }
        if (photoScope === false || typeof wx.authorize !== 'function') {
          showPhotoSettings()
          return
        }
        wx.authorize({
          scope: 'scope.writePhotosAlbum',
          success: save,
          fail: showPhotoSettings
        })
      },
      fail: save
    })
  },

  formatResult(result) {
    const quoteItems = (result.quote_items || result.quoteItems || []).map(item => {
      const productName = item.productName || item.product_name || ''
      const nameParts = splitProductName(productName)
      return Object.assign({}, item, {
      productName,
      productDisplayName: nameParts.displayName,
      productGrade: nameParts.grade,
      unitPriceText: priceText(item.unit_price != null ? item.unit_price : item.unitPrice),
      amountText: priceText(item.amount)
      })
    })
    const totalText = priceText(result.total)
    return Object.assign({}, result, {
      parserMode: result.parser_mode || result.parserMode || '云函数',
      customerReply: result.customer_reply || result.customerReply || (result.summary
        ? `已按最新价格确认：${result.summary}，合计 ¥${totalText}。`
        : '已完成报价'),
      replyMode: result.reply_mode || result.replyMode || '',
      warnings: result.warnings || [],
      quoteItems,
      totalText,
      json: ''
    })
  }
})
