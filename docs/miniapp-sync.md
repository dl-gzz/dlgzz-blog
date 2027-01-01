# 网站文章与小程序

小程序请求 /api/mp/posts 和 /api/mp/posts/{slug}，按请求读取 CMS 与旧 MDX；公开文章只要求上架、未删除和非付费，不依赖 MCP。旧付费正文仍按会话校验。query 或 q 查找，D01–D04 与三位旧号均可用于详情。列表按网站顺序先放后台文章，再放旧文章。CMS 没有发布日期则留空，不编造时间；栏目只匹配已有栏目名称或标识标签。未上传封面时三色生成 PNG，原稿按款和页顺序保留。

接口不缓存，客户端下一次刷新生效。微信旧版若自带磁盘缓存仍需刷新。发布验证只使用专用普通测试文章，记录版本，每次写前检查，不覆盖并发修改，最终下架并核验 404。

隔离回归：MEMBERSHIP_TEST_DEPS="$PWD/node_modules/.pnpm/@electric-sql+pglite@0.5.8" node scripts/test-mp-sync.cjs；MINIAPP_SOURCE_ROOT=运行副本绝对路径 node scripts/test-miniapp-performance.mjs。
