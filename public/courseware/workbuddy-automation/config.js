// Editable config for WorkBuddy 自动化微模拟（配套博客《WorkBuddy 的自动化介绍》）.
// Classic script: works in sandbox="allow-scripts" iframes and standalone offline HTML.
const workbuddyAutomationConfig = (() => {
  function defaultConfig() {
    return {
      id: 'workbuddy-automation',
      version: 1,
      title: 'WorkBuddy 自动化 · 数字员工排班台',
      subtitle: '配套文章《WorkBuddy 的自动化介绍》 · 亲手演练定时排班、低频试跑、小程序推送与休眠边界',
      soundEnabled: true,
      workspaces: ['AI简报', '项目周报', '数据巡检', '学习复盘'],
      templates: [
        {
          id: 'daily-brief',
          name: '每日 AI 办公简报',
          workspace: 'AI简报',
          schedule: 'daily_0800',
          prompt:
            '每天早上 8 点检索过去 24 小时与 AI 办公、智能体、自动化相关的重要新闻，筛选 5 条，按“标题、来源、时间、为什么重要、对独立工作者的启发”整理成 Markdown 副本保存到「AI简报」工作空间；不覆盖其他文件，并附上操作日志。',
          pushMiniProgram: true,
          safeCopyOnly: true,
          sampleOutput:
            '【每日 AI 办公简报 · 已生成副本 brief-2026-11-29.md】\n1. WorkBuddy 5.12 支持本地定时任务与小程序推送；\n2. 团队工作流最佳实践：先低频试跑再放大频率；\n3. 无人值守任务必须只写副本并留存可追溯日志。\n📁 变更日志：读取 0 个原文件，新增 1 个副本文件，未删除任何文件。',
        },
        {
          id: 'weekly-report',
          name: '周五项目周报汇总',
          workspace: '项目周报',
          schedule: 'weekly_fri_1700',
          prompt:
            '每周五 17:00 读取「项目周报」文件夹内本周记录，汇总核心进展、风险项与下周计划，生成副本《本周项目周报.md》并列出所有读取的文件路径；不要修改或删除原始记录。',
          pushMiniProgram: true,
          safeCopyOnly: true,
          sampleOutput:
            '【本周项目周报 · 已生成副本 weekly-48.md】\n• 核心进展：完成 2 套互动课件上线与 DeepSeek BYOK 通道打通；\n• 风险项：部分旧文档图片链接待核对；\n• 下周计划：推进连接器与技能实战课。\n📁 变更日志：读取 3 份记录，新增 1 份周报副本。',
        },
        {
          id: 'data-watch',
          name: '数据异常巡检提醒',
          workspace: '数据巡检',
          schedule: 'once_trial',
          prompt:
            '检查「数据巡检」目录中的最新订单表，标出同比波动超过 15% 的异常指标，输出排查建议清单副本，绝不直接改写源表格，也不要自动对外发送邮件。',
          pushMiniProgram: true,
          safeCopyOnly: true,
          sampleOutput:
            '【数据异常巡检 · 已生成副本 alert-check.md】\n• 检测到华东区退款率环比上升 18.2%（高于 15% 阈值）；\n• 建议人工复核近 3 天大额退单明细；\n📁 变更日志：只读源表 1 份，新增预警报告 1 份，未对外发送。',
        },
      ],
    };
  }

  function normalizeConfig(patch, base = defaultConfig()) {
    if (!patch || typeof patch !== 'object') return base;
    return {
      ...base,
      title:
        typeof patch.title === 'string' && patch.title.trim()
          ? patch.title.trim().slice(0, 44)
          : base.title,
      subtitle:
        typeof patch.subtitle === 'string' && patch.subtitle.trim()
          ? patch.subtitle.trim().slice(0, 80)
          : base.subtitle,
      soundEnabled:
        typeof patch.soundEnabled === 'boolean'
          ? patch.soundEnabled
          : base.soundEnabled,
    };
  }

  function escapeJsonForScript(value) {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function buildStandaloneHtml(templateHtml, assets, config) {
    const safeConfigJson = escapeJsonForScript(normalizeConfig(config));
    const safeCss = String(assets.css || '').replace(/<\/style/gi, '<\\/style');
    const inlineJs =
      `window.__COURSEWARE_INLINE_CONFIG__ = ${safeConfigJson};\n` +
      `${assets.configJs || ''}\n${assets.modelJs || ''}\n${assets.lessonJs || ''}`;
    const safeJs = inlineJs.replace(/<\/script/gi, '<\\/script');

    let html = String(templateHtml || '');
    html = html.replace(/<link[^>]+href=["']lesson\.css["'][^>]*>\s*/gi, '');
    html = html.replace(
      /<script[^>]+src=["'](?:config|model|lesson)\.js["'][^>]*><\/script>\s*/gi,
      ''
    );
    html = html.replace(
      /<\/head>/i,
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">\n<style>\n${safeCss}\n</style>\n</head>`
    );
    html = html.replace(/<\/body>/i, `<script>\n${safeJs}\n</script>\n</body>`);
    return html;
  }

  function buildAgentPromptPack(config) {
    const normalized = normalizeConfig(config);
    return `# ${normalized.title} · 跨智能体互动课件规格包

> 配套文章：《WorkBuddy 的自动化介绍》
> 核心隐喻：自动化 = 给数字员工排班（到点上班、结果主动推手机）

## 1. 5 步实操心智
1. **写清工作说明书**：名称 + 独立工作空间 + 清晰提示词 + 调度频率 + 安全边界；
2. **先低频手动试跑**：先手动跑 1 次验收输出，确认稳定再放大频率；
3. **开启小程序推送并定时触发**：到点自动执行，结果推送到 WorkBuddy 小程序；
4. **验证本地客户端前提**：电脑关机/休眠或客户端未运行时，定时任务不会触发；
5. **守住无人值守安全边界**：涉及写入/删除/外发必须只写副本、保留可追溯日志。

## 2. 当前配置（COURSEWARE_CONFIG）
\`\`\`json
${JSON.stringify(normalized, null, 2)}
\`\`\`
`;
  }

  function buildLearnerMemoryMarkdown(config, state, tracker = {}) {
    const normalized = normalizeConfig(config);
    const mastered = [];
    const weaknesses = [];
    if (state?.taskCreated) mastered.push('会编写定时任务工作说明书并加入排班表');
    else weaknesses.push('尚未完成首次定时任务排班配置');
    if (state?.trialDone) mastered.push('已实践“先低频手动试跑再放大频率”原则');
    else weaknesses.push('尚未执行手动试跑验收，容易直接盲跑高频');
    if (state?.triggeredOnline) mastered.push('已验证到点自动触发与微信小程序结果推送');
    else weaknesses.push('尚未体验时钟触发与小程序推送查收');
    if (state?.testedSleepMiss) mastered.push('理解自动化依赖本地电脑与客户端在线，休眠不会触发');
    else weaknesses.push('尚未演练本地电脑休眠导致错过触发的边界');
    if (state?.quizPassed) mastered.push('通过了无人值守安全边界验收（只写副本 + 留日志）');
    else weaknesses.push('尚未通过无人值守安全边界小确认');

    if ((tracker.wrongQuizCount || 0) > 0) {
      weaknesses.push(
        `在安全验收题中曾误选“高频直接改写原文件”（${tracker.wrongQuizCount} 次），需要重点巩固安全护栏习惯`
      );
    }
    if ((tracker.riskyGuardrailCount || 0) > 0) {
      weaknesses.push(
        `配置任务时曾触发过 ${tracker.riskyGuardrailCount} 次高风险护栏提醒（未勾选仅写副本或选了每小时高频）`
      );
    }

    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    return `---
type: learner-memory
courseware_id: ${normalized.id}
courseware_title: "${normalized.title}"
recorded_at: "${now}"
completed: ${Boolean(state?.quizPassed)}
---

# 学习记忆与短板档案 · ${normalized.title}

> 这份记忆可直接放入你的 **WorkBuddy 资料库 / 工作空间**，或粘贴给 DeepSeek / Claude，让智能体了解你的实操薄弱点并针对性提醒。

## 1. 已掌握能力
${mastered.length ? mastered.map((m) => `- [x] ${m}`).join('\n') : '- （尚未开始实操）'}

## 2. 当前短板与踩坑记录
${weaknesses.length ? weaknesses.map((w) => `- [ ] ${w}`).join('\n') : '- 本课核心要点已全部稳固掌握，无明显短板！'}

## 3. 给你的智能体（WorkBuddy）的后续辅导指令
- 以后我让你帮我配置 WorkBuddy 定时任务/自动化时，请优先针对我上面的「短板记录」主动做一次防呆提醒；
- 每次新建无人值守任务前，务必先提醒我勾选「仅生成副本 + 保留变更日志」，并先低频手动试跑一次。
`;
  }

  return {
    defaultConfig,
    normalizeConfig,
    escapeJsonForScript,
    buildStandaloneHtml,
    buildAgentPromptPack,
    buildLearnerMemoryMarkdown,
  };
})();

if (typeof module !== 'undefined') module.exports = workbuddyAutomationConfig;
