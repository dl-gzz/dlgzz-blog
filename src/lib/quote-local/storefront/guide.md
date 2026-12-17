# 批发报价小程序 · 3.0.0

打开 preview.html 可离线试用。商品首页能搜索、点开详情，点「开始询价」自动带入一件。也可以直接「开始报价」，选择数量、填写需求和留言，点击「计算报价」。填演示昵称后制作报价图片。预览顶部「试算示例」用于核对 sample.json。浏览器可下载图片，微信好友分享和保存到相册需要在微信里操作。

在 WorkBuddy 中直接点 preview.html。若仍见旧页面，点预览区右上角「…」→「刷新」。只读模式也能查看商品、展开介绍和核对样单。如需完整操作，可在相同菜单点「在外部浏览器打开」。

## 本机演示

用微信开发者工具导入含 project.config.json 的目录，选择测试号或自己的 AppID。默认 cloudEnvId 为空，使用随包的离线商品数据。演示编号以 DEMO 开头，未写入任何商家系统。示例价格、重量、配图均供测试，未计运费、税费、折扣。正式使用前请换成自己的商品资料。不要把进货成本、客户资料或密钥放在前端。

全新项目可按配置生成。如果已经做过业务定制，先复制工程保留手写逻辑，再合并商品数据。修改 industry.json 后，在技能目录执行 `node quote.mjs run "/配置目录/industry.json" "/全新目录"`。brand 是店名，cents 是每个售卖单位的价格（分），unit 是箱、袋等售卖单位，kg 为每单位公斤数，未提供时不估每斤价格。photo 仅接受同目录 JPG 或 PNG 普通文件名。description 为规格短句，intro 为详情。fields 作为附加需求随留言提交。

## 可选的商家后台

仅在商家授权后配置自己的云开发环境和飞书应用。云函数 quotation 需要 wx-server-sdk，依赖在 cloudfunctions/quotation/package.json。按原流程建立仅云端可读写的 inquiry_guard 集合，用于重复和频率检查。配置用户自有的飞书多维表格，应用需有价格表读取、附件读取和询盘表写入权限。

- 价格表字段含文本、图片、每斤价格、箱规（公斤）、总价。每行总价是一个售卖单位的价格。混合单位时商品名须与本地配置一致，未匹配的商品沿用默认的箱。每斤价按每单位公斤数折算。
- 询盘表字段含客户称呼、客户原话、AI摘要、报价明细、报价JSON、报价总额（数字）、询盘状态、来源、邮件状态及询盘编号（自动编号）。报价明细和报价JSON使用长文本。
- 只在服务端环境变量中配置 FEISHU_APP_ID、FEISHU_APP_SECRET、FEISHU_BASE_TOKEN、FEISHU_TABLE_ID、FEISHU_INQUIRY_TABLE_ID 和可选 FEISHU_VIEW_ID。不要把密钥发给助手或放入项目。
- 商家完成云端部署及测试后，将 miniprogram/data/store.js 的 cloudEnvId 改为商家自己的环境 ID。上线前核对读取价格、商品图、重新计价、询盘写入与编号、重复提交保护、微信分享及隐私说明。网页始终是离线预览。

示例配图来自 Wikimedia Commons，授权 CC0。可查看[开心果](https://commons.wikimedia.org/wiki/File:Pile_of_pistachios.jpg)、[腰果](https://commons.wikimedia.org/wiki/File:CASHEW_NUTS.jpg)和[葡萄干](https://commons.wikimedia.org/wiki/File:BLACK_RAISINS.jpg)的原始图片。
