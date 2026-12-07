/**
 * 《AI 刊》Skill 详情页数据源
 */
window.AI_KAN_SKILLS = {
  "douyin-open-cli": {
    id: "douyin-open-cli",
    ribbon: "抖音官方工具",
    title: "抖音开放 CLI",
    summary: "让 AI 助手通过官方入口使用已获授权的抖音功能。先安装和扫码，再从列出自己的近期作品开始。",
    collection: "收录于 · AI 刊 · NO.01",
    tags: ["抖音官方", "创作者工具"],
    author: "抖音开放平台 / 白阳整理",
    updatedAt: "12-06",
    version: "以官方指南为准",
    actionLabel: "安装官方 CLI",
    installHint: "macOS / Linux / Windows · 扫码由本人确认",
    disclaimer: "请只从官方指南安装，并核对扫码页的权限。",
    installPrompt: "请按抖音官方指南安装抖音开放 CLI 和配套 Skill：https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md 。装好后显示登录二维码，我会亲自扫码并确认授权。先只验证能否列出我的近期作品，不要发布或修改内容。",
    installDocUrl: "https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md",
    installDocLabel: "查看抖音官方安装指南",
    whatItDoes: [
      "安装官方命令行及配套 Skill，再由本人扫码授权。",
      "列出自己的近期抖音作品。结果以当前版本和账号授权为准。"
    ],
    tryPrompts: [
      "按官方指南安装抖音开放 CLI，完成后把二维码显示给我，我自己扫码。",
      "列出我最近 10 条抖音作品，只看工具实际返回的字段。"
    ],
    skillMd: `# 抖音开放 CLI：使用说明

此处是《AI 刊》的使用提示，不是官方 Skill 原文件。请以官方安装指南与随 CLI 安装的 Skill 为准。

1. 从官方指南安装 CLI 及配套 Skill。
2. 用 \`auth login\` 显示二维码，由本人用抖音 App 扫码并确认权限。
3. 首次试用可用 \`video list --count 10\`，核对返回的确实是自己的作品。不要把不存在的字段当成已经开放的能力。`,
    files: [{ name: "官方安装器附带 SKILL.md", type: "file", isMain: true }]
  },
  "douyin-kit": {
    id: "douyin-kit",
    ribbon: "AI 刊自研 · 开发预告",
    title: "我的抖音百宝箱",
    summary: "把单条视频拆解和创作复盘做成之后还可以复用的工作流。本期先介绍方向，安装暂未开放。",
    collection: "收录于 · AI 刊 · NO.01",
    tags: ["原创 Skill", "开发预告"],
    author: "白阳",
    updatedAt: "12-06",
    version: "预告",
    installHint: "安装暂未开放",
    whatItDoes: ["把用户提供的文稿或自己能取得的资料，整理成选题、口播结构和复盘记录。"],
    tryPrompts: [],
    skillMd: "# 我的抖音百宝箱\n\n这是产品预告，不是可安装的 SKILL.md。可安装版本发布后会在这里提供入口。",
    files: []
  },

  "content-draft": {
    id: "content-draft",
    ribbon: "主理人实测",
    title: "去技术化口播起稿助手",
    summary:
      "把复杂的 AI 技术参数和行业资料，翻译成普通人一听就懂的口播脚本。先提炼用户真正关心的痛点与价格账，经你确认后再输出可直接上提词器的纯正文。",
    collection: "收录于 · AI 刊 · NO.01",
    tags: ["内容制作", "口播脚本", "独立工作者"],
    author: "白阳",
    updatedAt: "12-04",
    version: "v1.0.0",
    actionLabel: "安装 Skill",
    installHint: "已实测可用 · 支持直接粘贴到 Codex / Claude / WorkBuddy",
    disclaimer: "*支持一键复制安装提示词或 SKILL.md 规则，按你的业务微调后即可长期复用",
    installPrompt:
      "请帮我把以下「去技术化口播起稿助手」规则保存为本地 Skill，后续我发给你新素材时，先给我 2 个普通人关心的切入角度，等我确认后再输出纯口播正文。",
    whatItDoes: [
      "把晦涩的模型参数、芯片架构、榜单跑分彻底藏起来，只保留普通人真正关心的「能干啥、花多少钱、别踩什么坑」。",
      "自动把抽象价格换算成生活化概念（例如每 100 万 Token 等于几本书的字数），让观众三秒听懂性价比。",
      "设置强制暂停确认点：先给 2 个切入角度和事实核查表，等你拍板后再生成无废话的提词器逐字稿。",
      "严守事实边界：不编造案例、不夸大效果承诺，遇到缺失数据主动向你追问。"
    ],
    tryPrompts: [
      "这是我找到的新模型资料，帮我把技术词全部藏起来，按普通人关心的角度写一条 1 分钟口播脚本。",
      "帮我把这段价格说明翻译成大白话，重点突出每 100 万 Token 只要几块钱，而且可以在 WorkBuddy 直接用。"
    ],
    skillMd: `# 去技术化口播起稿助手

## 适用场景
当你手头有一堆新产品、新模型或行业资料，想做一条给普通人看的短视频口播，但又不想念说明书、背参数表时使用。

## 固定工作流程
1. **拆解用户关心点**：过滤掉参数、芯片、股价等非核心信息，提炼出 2–3 个普通人真正关心的价值点。
2. **暂停确认**：输出「核心事实 + 2 个切入角度」，等待确认后再动笔。
3. **输出纯口播正文**：去掉时间轴和多余拍摄批注，按自然呼吸断句，拿到就能念。`,
    files: [{ name: "SKILL.md", type: "file", isMain: true }]
  }
};
