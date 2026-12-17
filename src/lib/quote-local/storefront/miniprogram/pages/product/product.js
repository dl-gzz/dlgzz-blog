const shop = require('../../data/store')
const live = Boolean(shop.cloudEnvId && wx.cloud)
const CATALOG = require('../../data/catalog')
const { decorateProduct, findProductById, syncProductImages } = require('../../data/product')

Page({
  data: {
    shop, live,
    product: null,
    loading: true
  },

  onLoad(options) {
    const id = decodeURIComponent(options.id || '')
    const localProduct = findProductById(CATALOG.map(decorateProduct), id)
    if (localProduct) this.setData({ product: localProduct, loading: false })
    this.loadProduct(id)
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
    const product = this.data.product
    return {
      title: product ? `${product.name}｜${shop.brand}批发报价` : shop.brand + '产品详情',
      path: product ? `/pages/product/product?id=${encodeURIComponent(product.id)}` : '/pages/intro/intro'
    }
  },

  onShareTimeline() {
    const product = this.data.product
    return {
      title: product ? `${product.name}｜${shop.brand}批发报价` : shop.brand + '产品展示'
    }
  },

  loadProduct(id) {
    if (!live) {
      this.setData({ loading: false })
      return
    }
    wx.cloud.callFunction({ name: 'quotation', data: { action: 'catalog' } }).then(response => {
      const items = response.result && response.result.items
      if (!items || !items.length) return
      syncProductImages(items.map(decorateProduct)).then(products => {
        const product = findProductById(products, id)
        if (product) this.setData({ product })
      })
    }).catch(error => {
      console.warn('产品详情暂时使用本地价格快照', error)
    }).then(() => {
      this.setData({ loading: false })
    })
  },

  onImageError() {
    if (this.data.product) {
      this.setData({ product: Object.assign({}, this.data.product, { imageUrl: '' }) })
    }
  },

  startQuote() {
    if (!this.data.product) return
    wx.navigateTo({
      url: `/pages/index/index?product=${encodeURIComponent(this.data.product.name)}`
    })
  },

  goBack() {
    wx.navigateBack()
  }
})
