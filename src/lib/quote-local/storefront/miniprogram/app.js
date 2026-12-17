const shop = require('./data/store')
App({
  globalData: { cloudEnvId: shop.cloudEnvId, appName: shop.brand },
  onLaunch() {
    if (shop.cloudEnvId && wx.cloud) wx.cloud.init({ env: shop.cloudEnvId })
  }
})
