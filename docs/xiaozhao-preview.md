# 小招 0.2.1 · 发布与复验

按编号、技能名或需求查询同一篇文章。onework_resolve_capability 的 context.installedSkillIds / missingSkillIds 仅填写客户端核实过的数组。未知先检查，已装直接调用，缺失时等待用户同意再按 afterConfirmation 获取；不能写入技能时传 canWriteSkills=false。旧版只在明确同意后发送安装原话。服务端不读取客户端文件，不能替客户端验证实际安装或用户确认。

后台内容管理 → Skill 上传管理员已核对的 ZIP，确认后由 /api/admin/content 按版本事务导入。仅匹配 skill-release.ts 固定字节数和 SHA 的原包；公开库仅有文章初始稿、校验信息，不提交 ZIP。私有 skill_zip 表唯一摘要防重复导入。文章编辑、开关 MCP、上下架、回收均在文章原记录。关闭 MCP 可保留介绍；下架阻止再次查询和取包；旧客户端可用 onework_find_topic 原话“帮我安装小招”。已有本机文件不会远程删除。签发时检查会员，凭证最多 5 分钟且不晚于 OAuth 过期，下载再查发布与开关。不要记录或转发票据。

仅隔离环境设置 XIAOZHAO_PRIVATE_ZIP 为私有包绝对路径、MEMBERSHIP_TEST_DEPS 为安装 PGlite 的父目录。运行 node --import tsx scripts/test-skill-cms.cjs；另在 DATABASE_URL 为空、XIAOZHAO_PREVIEW=1 下运行 pnpm test:onework:mcp。前者模拟管理员和会员，后者模拟 WorkBuddy，解包到临时目录。生产不启用预览。需要撤回时先下架该记录，再按生产流程回退提交，不重放初始稿。
