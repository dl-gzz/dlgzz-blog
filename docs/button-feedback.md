# 2027-01-01 点击与复制反馈

网站 CMS、旧文章和微信阅读页沿用 worker-mono 阅读档：正文 15px / 1.9、字距 .5px，章节 20px，白底深炭灰，浅底强调 #0066CC，实心按钮 #0071E3。统一列表、强调、代码块与分隔留白，不改原文、编号或权限。微信运行副本单独交付，不随网站部署发布。

独立的 Obsidian 确认页也提供按压、焦点和单次提交反馈。建稿、保存、上下架和旧版同步收到匹配记录回执后才提示成功。冲突先拉取合并；断网、超时或服务异常时先核对后台，页面不自动重发。运行 node scripts/test-obsidian-feedback.cjs（需 Playwright 和 Chrome），模拟父窗口与接口，不连接正式站。

共用按压和键盘焦点样式，不对整个站点拦截点击。剪贴板操作开始时清理旧回执，按钮等待期间不再次提交。成功与拒绝分别按实际结果提示。MCP 回执在操作旁显示。复制口令不是取包或安装；不更改账号、授权、内容、D 号或路由。

运行 node scripts/test-button-feedback.cjs（需本地 Playwright 和 Chrome）。在 390 和 1280 两种宽度挂载真实组件，使用模拟会员状态和可控制结果的剪贴板，不使用真实账号。小程序源码在主仓库 miniapp，运行 node scripts/test-miniapp-feedback.cjs，另用 test-miniapp-reader.cjs 读取公开 D04。
