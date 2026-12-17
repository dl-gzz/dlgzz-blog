const shop = require('../../data/store')
const live = Boolean(shop.cloudEnvId && wx.cloud)
const CATALOG = require('../../data/catalog')
const { decorateProduct, findProductById, syncProductImages } = require('../../data/product')

function filterProducts(products, keyword) {
  const normalized = String(keyword || '').trim().toLowerCase().replace(/\s+/g, '')
  if (!normalized) return products
  return products.filter(product => {
    const text = [product.name].concat(product.aliases || []).join('').toLowerCase().replace(/\s+/g, '')
    return text.includes(normalized)
  })
}

function splitProducts(products) {
  return {
    leftProducts: products.filter((product, index) => index % 2 === 0),
    rightProducts: products.filter((product, index) => index % 2 === 1)
  }
}

const INITIAL_PRODUCTS = CATALOG.map(decorateProduct)
const INITIAL_COLUMNS = splitProducts(INITIAL_PRODUCTS)

Page({
  data: {
    shop, live,
    keyword: '',
    products: INITIAL_PRODUCTS,
    filteredProducts: INITIAL_PRODUCTS,
    leftProducts: INITIAL_COLUMNS.leftProducts,
    rightProducts: INITIAL_COLUMNS.rightProducts
  },

  onLoad() {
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
      title: shop.brand + '｜先看产品，再快速拿报价',
      path: '/pages/intro/intro'
    }
  },

  onShareTimeline() {
    return {
      title: shop.brand + '｜产品展示与批发报价'
    }
  },

  loadCatalog() {
    if (!live) return
    wx.cloud.callFunction({ name: 'quotation', data: { action: 'catalog' } }).then(response => {
      const result = response.result || {}
      if (result.error) throw new Error(result.error)
      const items = result.items
      if (items && items.length) {
        const products = items.map(decorateProduct)
        syncProductImages(products).then(resolvedProducts => {
          const filteredProducts = filterProducts(resolvedProducts, this.data.keyword)
          this.setData(Object.assign({ products: resolvedProducts, filteredProducts }, splitProducts(filteredProducts)))
        })
      }
    }).catch(error => {
      console.warn('云端产品库暂不可用，使用本地价格快照', error)
    })
  },

  onSearchInput(event) {
    const keyword = event.detail.value || ''
    const filteredProducts = filterProducts(this.data.products, keyword)
    this.setData(Object.assign({ keyword, filteredProducts }, splitProducts(filteredProducts)))
  },

  clearSearch() {
    this.setData(Object.assign({ keyword: '', filteredProducts: this.data.products }, splitProducts(this.data.products)))
  },

  openProduct(event) {
    const id = event.currentTarget.dataset.id
    if (!findProductById(this.data.products, id)) return
    wx.navigateTo({ url: `/pages/product/product?id=${encodeURIComponent(id)}` })
  },

  onImageError(event) {
    const id = event.currentTarget.dataset.id
    const products = this.data.products.map(item => item.id === id ? Object.assign({}, item, { imageUrl: '' }) : item)
    const filteredProducts = filterProducts(products, this.data.keyword)
    this.setData(Object.assign({ products, filteredProducts }, splitProducts(filteredProducts)))
  },

  goQuote() {
    wx.navigateTo({ url: '/pages/index/index' })
  }
})
