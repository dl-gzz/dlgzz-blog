# 2027-01-01 点击与复制反馈

共用按压和键盘焦点样式，不对整个站点拦截点击。剪贴板操作开始时清理旧回执，按钮等待期间不再次提交。成功与拒绝分别按实际结果提示。MCP 回执在操作旁显示。复制口令不是取包或安装；不更改账号、授权、内容、D 号或路由。

运行 node scripts/test-button-feedback.cjs（需本地 Playwright 和 Chrome）。在 390 和 1280 两种宽度挂载真实组件，使用模拟会员状态和可控制结果的剪贴板，不使用真实账号。小程序源码在主仓库 miniapp，运行 node scripts/test-miniapp-feedback.cjs，另用 test-miniapp-reader.cjs 读取公开 D04。
