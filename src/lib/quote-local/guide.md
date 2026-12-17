# 独立工作者 · 报价小程序 1.0.0

打开 preview.html 看试算示例。微信开发者工具导入本目录，选测试号或自己的 AppID，再编译。小程序初始数量为零。照 industry.json 中的 sample 输入，和 sample.json 对照，复制清单或生成清单图片后由客户自行发送。

用 Node.js 18+ 执行 node quote.mjs run wholesale ./my-shop 即可生成批发示例。rental 按天估价，custom 只收需求。改行业时复制 industry.json，修改 title、items、fields 和 sample。用新配置路径替换 wholesale，指定新的输出目录，原项目不会被覆盖。cents 是整数分，quantities 中的数量为非负整数，daily 的 days 是 1–365 的整数。样例不含运费、税费、折扣。正式使用前自行核价。

这是离线演示版，仅含可公开给客户的商品和价格。不要写入进货成本、内部价、真实客户资料或密钥。项目没有后台，不会同步飞书、提交询盘、收款或发布。正式接单需要自行接入后台并重新核价。第三方平台费用及账号由使用者负责。
