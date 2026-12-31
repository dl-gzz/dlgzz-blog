# 会员 MCP 目录变更（基线 1bbbe12）

先用 onework_resolve_capability 按完整编号、名字或实际需求发现能力。D04、小招、今天不知道拍什么指向同一个 Skill。客户端核实已装直接调用，未知先检查，未装先问，同意后才取包。只问用途不安装。新内容由 CMS 分配真实编号，无编号的基础操作不借用文章编号。

## 系统号变更（接续 b8dbc1f）

D80–D90 固定为两位系统号；D01 报价、D02 配色、D03 配色、D04 小招、D10、D11 为文章。旧三位号继续可查，D080–D090 保留三位避免冲突。传系统号或中文全名给 onework_resolve_capability 只查说明，不产生动作。权限不匹配或多号混合时不分派。不能由系统号推断客户端已授权安装或消费。

- D80 统一服务查询：onework_resolve_capability
- D81 主题与课件查询：onework_find_topic
- D82 设计参考查询：onework_design
- D83 本机技能交付：onework_local_skill
- D84 技能安装指引：onework_get_skill_install
- D85 在线文章排版：onework_format_article
- D86 知识包目录查询：onework_list_knowledge_catalog
- D87 会员知识检索：onework_knowledge
- D88 权益与用量查询：onework_account
- D89 数据分析服务：onework_query_analytics
- D90 专家额度使用：onework_begin_expert_use

## 16 项 → 11 个公开工具

以下省略 onework_ 前缀。旧调用仍可用；新调用用 operation 选一项，其余字段沿用原参数，不能混搭。

- find_topic：topic → find_topic（默认）；courseware → find_courseware。都需 query。
- design：D02 → design_d002；ranking → local_ranking。
- local_skill：D01 → local_quote（mode=download 或 install）；mono → local_mono（skill、run 或 install）。
- knowledge：search → search_knowledge；source → get_knowledge_source。分别按原规则计次，不连查。
- account：entitlements → get_entitlements；usage → get_usage。
- 保持独立：resolve_capability、get_skill_install、list_knowledge_catalog、format_article、query_analytics、begin_expert_use。查询目录不触发检索，查权益不启动专家任务。

后台开关、权限和计次仍落在原操作上。发布与 MCP 启用分开控制。更新后刷新工具目录，不必替换授权。回归 npm run test:onework:mcp 和 node --test tests/onework-connection-ui.test.mjs tests/workbuddy-connection-guide.test.mjs。回退仅 revert 目录变更提交，无数据迁移。
