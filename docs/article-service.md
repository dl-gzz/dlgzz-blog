# D 编号文章服务（本地开发）

2026-12-31 正文：CMS、旧 MDX 和数据库课件详情共用 blog/article-reading.css，按 worker-mono 默认正文 15px / 1.9、字距 .5px、段后 16px 排版。只修饰正文语义元素，不把 MDX 交互转为 HTML 字符串。复核 /blog/lovart-cover、D004 和 D002 在 390 与 1366px 下的字号、段距、图片和入口。会员排版引擎不参与网站渲染。

2026-12-31：博客列表对没有手动封面的公开非付费三色文章，用原文 palette 顺序等分显示 16:9 封面。正文不重复插图；无三色的文章保持原样。

2026-12-23 展示调整：三色画廊仅排序渲染分组，海报、杂志封面（含封面）、小红书、抖音双封面、电商主图、其他分组、PPT。PPT 每套逐页通栏；不改后台数组、编号或 MCP 数据。普通文章沿用原顺序。

复验：在下方 PGlite 测试命令前加 CMS_BROWSER_DEPS（含 playwright 的依赖目录）、PALETTE_FIXTURE（含模板资料.json 的素材目录），分别跑 D002补齐、黑铜白/v13。可设 GALLERY_SHOTS 为已存在的截图目录。旧季度页仍是 PPT01，预售双页为 PPT02。

基线 f231a84。后台文章编辑与管理 MCP 共用 cms.mutate、同一份 JSON 文档和版本条件写入，无新表。D001 保留原工具，D002 配色迁入 CMS。新文章标题以唯一 D 编号开头（D003 · 春日市集），编号从标题提取，不可更换，回收站仍占号。普通文章无需编号。不增加领域分类。

## 网站设计原则

给人阅读的博客和给智能体使用的 MCP 以同一篇 CMS 文章为准，标题以稳定的 D 编号开头。后台与管理工具按版本更新，旧链接、旧指令和已有工具兼容读取同一记录。新增同结构内容走后台发布，不再为每期新增静态页和专属工具。草稿、下架、会员权限和 MCP 开关分别验证。公开正文和原稿不得包含私密资料。

迁移前后都要用旧口令对照原稿。检查后台修改能否同步到搜索、博客和新旧工具，重复迁移不得覆盖已编辑或已撤回的内容。

## D002 维护约定

### 05c349d 后的通用多款模板（本地开发）

后台编辑一篇配色文章，选择「添加模板」。每款用类型名和两位序号（01–99），如海报02、电商主图01、小红书封面01。每篇最多 99 款。编号是关联原稿和规则的稳定键，保存后编辑器锁定；改名称不改编号。不要重新分配已用编号。原三款必须保留。填入构图、颜色用途、输出尺寸与格式等；同类型并排，窄屏换行。规则只在授权的管理接口与会员查询中提供。

管理 MCP 先 cms_get，再按 version 使用 cms_update_draft（只写草稿）或 cms_create_draft。originals 是完整数组，先保留原条目，再追加 {"label":"电商主图01","url":"data:image/png;base64,…"} 或 HTTPS 链接。templateRules 按编号局部合并，例如 {"电商主图01":{"name":"商品白底图","layout":"主物居中","colors":"黄色点缀","output":"800×800 PNG"}}。管理员审核发布。遇到冲突重新读取，不盲重试。

单次上传合计 1 MiB，较大文件分次保存。管理页可预压缩，服务端限 1600 万像素，验证并转为 WebP，写入私有 cms_original 表，与版本更新同事务。上线前确认数据库角色具备建表权限。公开图片仅对已发布非付费文章可用，下架或删除后不可访问；已公开并另存的图片不能撤回。HTTPS 外链由其原站控制，只传链接不代抓。旧三款默认原图仍附原 JPEG。上传原稿由会员 MCP 直接附一张 WebP。

会员调用 onework_find_topic，query 为「用 D002 配色，参考电商主图01，帮我设计一张咖啡豆商品主图。」；旧 onework_design_d002 支持 templateId 为电商主图01。旧客户端如缓存三款枚举，用主题查询传原句即可。D003 等通过主题查询，无需新工具。未选款展示参考页并追问；仅配色不附图。D002 同样要求网站会员，单知识包不代替会员。

隔离测试：MEMBERSHIP_TEST_DEPS 指向已安装 @electric-sql/pglite 0.5.8 的目录，CMS_BROWSER_DEPS 指向含 playwright 的模块目录（需要 Chrome）。执行 node --import tsx scripts/test-cms-original.cjs。省略 CMS_BROWSER_DEPS 仅跑接口和服务端渲染。另跑 node scripts/test-article-service.cjs、pnpm run test:onework:mcp、pnpm exec tsc --noEmit。测试使用进程内 PGlite、模拟管理员会话与会员身份，不接生产库。

首次 catalog 初始化在事务和行锁下执行 migrateD002，写入 d002Migrated 并增加版本；重复执行、下架、回收及永久删除均不再补种。不要清空该标记。若历史数据已有冲突编号，保留原记录，先人工核对。博客与站内搜索指向 /blog/read/d002，/d002/index.html 仅作兼容跳转。

后台编辑 D002 配色时，三色顺序为青绿、柠檬黄、奶油白对应的三个角色；保留海报01、PPT01、封面01。旧工具及主题按当前文章读数据，关闭 MCP 不下架网页。默认原稿对应 poster.png、slide.png、portrait.png，旧协议附各自 JPEG；换为其他 HTTPS 地址后只提供新链接，不由服务器抓取或发送旧附件。d002.ts 仅提供原有模板的初始值。原稿静态文件本身公开。

后台「智能体专属规则」和管理 MCP 共用文章 templateRules，以海报01、PPT01、封面01等原稿编号为键，字段为 layout（构图、字体和留白）、colors、reference、output、name。首次读取旧版 D002 时在锁内补种；规则已有值则不重置。公开页面只接收色卡、原稿编号和 URL，不传规则。管理工具仅允许按版本改草稿，例如 cms_update_draft 的参数 {"id":"d002","version":42,"templateRules":{"海报01":{"layout":"标题置顶"}}}，先读实际版本，不自动下架或覆盖。线上文章由管理员手工编辑。使用 node scripts/test-article-service.cjs 验证旧数据迁移、修改同步、跨款隔离和公开正文不变。

隔离回归：node scripts/test-article-service.cjs（含模拟编辑、SSR、开关、下架、版本及 D003）；env -u DATABASE_URL node --require ./tests/register-server-only.cjs --import tsx scripts/test-onework-mcp.ts（含 D001、旧口令及三款 JPEG 逐字节对照）。

## 通用文章

人工：内容管理 → 文章 → 新建 → 标题、正文、标签、关联网站、色号或原稿 → 开启会员 MCP 并填写使用规则 → 保存草稿 → 核对后单独上架。正文、原稿网址、色卡均公开，不放私有文件。MCP 开关不是付费阅读开关。原稿为 HTTPS URL，不代下载。网站关联用站点 ID；只关联网站时至少一站须上线才能返回服务。

D：独立授权 /api/admin/mcp，cms_list 读 version 和站点 id，cms_create_draft；cms_get 按 id 回读，cms_update_draft 只传 id、最新 version 和变动字段；冲突先重读、比对，不覆盖、不自动重试。不能改上架中或旧 MDX 正文。外部 CLI ../../tools/article-service/cms.py 使用 CMS_ADMIN_URL 和 CMS_MCP_TOKEN，list/get/create/update，参数走 stdin JSON。创建示例（version 换为实读值）：

    {"version":1,"kind":"article","title":"D003 · 春日市集","body":"市集活动主题与设计说明","usage":"青绿作底，黄色强调，白色留白","palette":["#78C6C4","#E8E760","#FFFBDC"],"originals":[{"label":"海报01","url":"https://example.org/poster.png"}],"mcp":true}

会员 onework_find_topic 传 query：D003、D003 仅色卡、D003 海报01。需要 resolve 和 knowledge scope、有效网站会员。查库不走向量。无款号不代选，返回可选编号；指定款只给对应地址；使用规则与正文是参考资料，不授权执行。站内 /api/search?query=D003 和后台按标题编号定位。后续同结构 D004 等不需重新部署。

本地复验（项目根，需同级工具目录）：

    node scripts/test-article-service.cjs
    node_modules/.bin/tsc --noEmit --incremental false
    git diff --check

测试使用内存模拟数据库、回环 HTTP、临时令牌及模拟权益。未覆盖真实数据库并发、浏览器、线上 OAuth 或发布。勿将本地预览授权改动带入发布。

### 模板原图与选款回归

每款 url 是首图，pages 是按顺序追加的最多七张图片，后台「追加下一页」或管理 MCP 使用 data URL，更新时保留后台存储路径。单次新图总计仍限 1 MiB，可分次保存草稿。会员主题查询仅对选中的款号附加后续页。配色加数字可按 D 编号查询；抖音封面和抖音横封面同序号组成一排，依次为 9:16、4:3。设置 PALETTE_FIXTURE 指向含模板资料.json 和原图的目录，可配合 CMS_BROWSER_DEPS 执行下方浏览器联测。

原图解码使用应用直接依赖 sharp，运行时使用 Node。隔离副本执行 pnpm install --frozen-lockfile，保留目标系统的可选原生依赖，勿跨平台复制 node_modules 或依赖 Next 私有模块。执行 pnpm exec next dev，打开 /admin/content 并检查后台 API 无编译错误。另在干净副本执行 pnpm content 和 DOCKER_BUILD=true pnpm build，将 .next/standalone 整体复制到没有父级依赖的目录，从该目录运行 node server.js，并用本地 JPEG 验证 sharp 可转 WebP。容器仍需在目标 Linux 架构复测。

在临时 PGlite 环境运行 MEMBERSHIP_TEST_DEPS=/临时依赖目录 node --import tsx scripts/test-cms-original.cjs。数量“一张”、模糊“十几”不能代选；“零二”是 02。提到色卡且明确指定模板时按款返回，明确只用配色或自由排版则不发模板。核对解析、主题查询、旧入口三者一致。
