# Codex 接入变更

授权入口与同意页接口使用 Fetch 原始 GET 查询，避免 NextURL 把参数内的 127.0.0.1 改为 localhost。中转查询编码点号，校验仍精确匹配已注册主机及路径。回归：node --import tsx --test tests/onework-codex-callback.test.ts。

接入页第三项改为 Codex；已有客户端授权与其他智能体配置不变。管理员也只用本人会员 OAuth，不提供后台凭据。先核对服务地址 https://www.dlgzz.com/mcp，使用支持动态注册的 CLI 发起 codex mcp login --oauth-client-registration dcr one-worker-os，浏览器本人确认。不要同时启动两次登录。若旧配置回调不匹配，可经本人同意使用未占用的新名称重新 add 和登录，保留原连接。不可修改授权链接或分享回调。

验收：node --test tests/onework-connection-ui.test.mjs；设置 MEMBERSHIP_TEST_DEPS 指向隔离 PGlite 依赖后运行 node scripts/test-onework-oauth-isolated.mjs。新会话用 onework_design（operation=D002） 的 format=palette 核对三色及原文，不以网页或工具列表代替会员调用。
