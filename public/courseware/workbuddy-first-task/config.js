// Teacher/creator-editable config for WorkBuddy 新建任务栏微模拟（配套博客《WorkBuddy 的新建任务栏介绍》）.
// Classic script: works in sandbox="allow-scripts" iframes and standalone offline HTML.
const workbuddyFirstTaskConfig = (() => {
  function defaultConfig() {
    return {
      id: 'workbuddy-first-task',
      version: 3,
      title: 'WorkBuddy 新建任务栏 · 1:1 交互派工台',
      subtitle: '配套文章《WorkBuddy 的新建任务栏介绍》 · 亲手练通模式、空间、权限与真实对话',
      soundEnabled: true,
      workspaces: [
        '默认工作空间',
        '周报',
        '发票整理',
        '公众号素材',
        '客户资料',
        '数据报表',
      ],
    };
  }

  function normalizeConfig(patch, base = defaultConfig()) {
    if (!patch || typeof patch !== 'object') return base;
    const workspaces =
      Array.isArray(patch.workspaces) && patch.workspaces.length
        ? patch.workspaces
            .slice(0, 8)
            .map((w) => String(w || '').trim().slice(0, 20))
            .filter(Boolean)
        : base.workspaces;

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
      workspaces,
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
      () => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">\n<style>\n${safeCss}\n</style>\n</head>`
    );
    html = html.replace(/<\/body>/i, () => `<script>\n${safeJs}\n</script>\n</body>`);
    return html;
  }

  function buildAgentPromptPack(config) {
    const normalized = normalizeConfig(config);
    return `# ${normalized.title} · 跨智能体互动课件规格包

> 配套文章：《WorkBuddy 的新建任务栏介绍》
> 适用平台：WorkBuddy / 独立工作者白板；规格包也可交给你自己的智能体。

## 1. 新建任务栏 5 步派工单心智
1. **点开「+」选好模式**：先仅问答 Ask → 再计划 Plan → 最后默认模式推进；
2. **选好工作空间与权限**：工作空间是 AI 的办公桌（${normalized.workspaces.join(' / ')}），默认权限是安全沙箱刹车；
3. **选好模型**：默认用离线练习；若需真实回复，在白板中启用 DeepSeek；
4. **发送真实派工单**：明确目标与边界，让大模型按所选模式直接回复；
5. **独立任务不串台**：一个任务一个对话，点左上角「新建任务」隔离上下文。

## 2. 当前配置（COURSEWARE_CONFIG）
\`\`\`json
${JSON.stringify(normalized, null, 2)}
\`\`\`
`;
  }

  return {
    defaultConfig,
    normalizeConfig,
    escapeJsonForScript,
    buildStandaloneHtml,
    buildAgentPromptPack,
  };
})();

if (typeof module !== 'undefined') module.exports = workbuddyFirstTaskConfig;
