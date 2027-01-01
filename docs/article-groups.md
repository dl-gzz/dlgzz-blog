# 文章归类 · 发布说明
以 CMS 条目 grouping.section / grouping.series 与 tags 为唯一来源。分类按 AI、独特品味、独家技艺、独立项目、独白排列。省略 grouping 的旧请求保留原值。普通文章不因此开启 MCP。小程序旧栏目链接继续可用，首页输入分类、合集或标签后按搜索。

scripts/article-groups-plan.cjs 的 migrate(db,version,privatePath) 只在已授权事务内运行。先核对全部稳定 ID、当前版本和拟合并的旧标签。任何目标缺失、已下架、已分类即中止；快照路径须位于私有目录，不进仓库。回退传最新版本、原路径和第四参数 true，只有仍与原迁移结果完全一致才恢复，版本递增。不要直接导入测试快照。

本地复验：MEMBERSHIP_TEST_DEPS="$PWD/node_modules/.pnpm/@electric-sql+pglite@0.5.8" node scripts/test-mp-sync.cjs。隔离模拟数据 19/3/0/1/0；验证原子回退、幂等、冲突、插件接口、目录查询、小程序详情、旧编号和权限。首次初始化在 CMS 行锁内核对 23 项并先备份到 onework_private.article_groups_backup（id=1），原文与版本匹配才更新。冲突停止；如需恢复，先确认当前记录仍等于 plan(snapshot,snapshot.version)，在独立授权下还原并递增版本，保留备份防重放。
