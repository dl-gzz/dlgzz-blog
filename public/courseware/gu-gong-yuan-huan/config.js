// Teacher-editable configuration & cross-agent prompt pack for 故宫修复台 · 青玉圆环.
// Classic script: works inside sandbox="allow-scripts" iframes and standalone offline HTML.
const yuanHuanConfig = (() => {
  const PI = 3.14;

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function calcRingArea(outerR, innerR, pi = PI) {
    return round2(pi * (outerR * outerR - innerR * innerR));
  }

  function calcWrongArea(outerR, innerR, pi = PI) {
    const width = Math.max(0, outerR - innerR);
    return round2(pi * width * width);
  }

  function defaultConfig() {
    return {
      id: 'gu-gong-yuan-huan',
      version: 1,
      title: '故宫修复台 · 青玉圆环',
      subtitle: '人教版六年级数学 · 圆环的面积',
      pi: PI,
      defaultOuterR: 13.15, // 故宫“青玉御题蚕纹璧” 外径 26.3 cm -> R = 13.15 cm
      defaultInnerR: 2.7,   // 内径 5.4 cm -> r = 2.7 cm
      defaultSkin: 'qingyu',
      soundEnabled: true,
      missions: [
        {
          id: 'g1',
          title: '第 1 关 · 青玉御题蚕纹璧',
          story:
            '故宫博物院馆藏“青玉御题蚕纹璧”，外圆直径 26.3 cm，内圆直径 5.4 cm。先量出直径折半算半径，再求玉璧面积约是多少（π 取 3.14，保留一位小数）？',
          skin: 'qingyu',
          givenType: 'diameter',
          outerR: 13.15,
          innerR: 2.7,
          expectedArea: 520.1,
          tolerance: 0.4,
          hint: '外半径 R = 26.3 ÷ 2 = 13.15 cm，内半径 r = 5.4 ÷ 2 = 2.7 cm；S = 3.14 × (13.15² − 2.7²) ≈ 520.1 cm²。',
        },
        {
          id: 'g2',
          title: '第 2 关 · 汉代蒲纹玉璧',
          story:
            '修复台新到一块汉代蒲纹玉璧，测得外圆半径 8 cm，内圆半径 3 cm。请用简便公式 π(R² − r²) 算出玉璧面积（cm²）。',
          skin: 'hetian',
          givenType: 'radius',
          outerR: 8,
          innerR: 3,
          expectedArea: 172.7,
          tolerance: 0.2,
          hint: '直接代入简便法：3.14 × (8² − 3²) = 3.14 × (64 − 9) = 3.14 × 55 = 172.7 cm²。',
        },
        {
          id: 'g3',
          title: '第 3 关 · 定制玉璧锦盒',
          story:
            '为玉璧制作丝绒内衬：已知中孔内半径为 4 cm，玉环宽度为 5 cm。先推出外圆半径，再算内衬圆环面积（cm²）。',
          skin: 'qingyu',
          givenType: 'ringWidth',
          outerR: 9,
          innerR: 4,
          expectedArea: 204.1,
          tolerance: 0.2,
          hint: '注意！外圆半径 R = 内半径 + 环宽 = 4 + 5 = 9 cm；再算 3.14 × (9² − 4²) = 3.14 × 65 = 204.1 cm²。',
        },
        {
          id: 'g4',
          title: '第 4 关 · 真假公式鉴宝',
          story:
            '一块玉璧外半径 10 cm、内半径 6 cm。有人算成 3.14 × (10 − 6)² = 50.24 cm²，点「⚡ 错法打假」拆穿它，并填出真正的圆环面积（cm²）！',
          skin: 'disc',
          givenType: 'radius',
          outerR: 10,
          innerR: 6,
          expectedArea: 200.96,
          tolerance: 0.2,
          hint: 'π(R − r)² 只是以环宽 4 cm 为半径的小圆，远小于圆环！正确面积：3.14 × (100 − 36) = 3.14 × 64 = 200.96 cm²。',
        },
      ],
    };
  }

  function clampNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function normalizeConfig(patch, base = defaultConfig()) {
    if (!patch || typeof patch !== 'object') return base;
    const outerR = round2(clampNum(patch.defaultOuterR, 4, 30, base.defaultOuterR));
    const innerR = round2(
      clampNum(patch.defaultInnerR, 1, Math.max(1.5, outerR - 1), base.defaultInnerR)
    );
    const validSkins = ['qingyu', 'hetian', 'disc', 'garden'];
    const pi = clampNum(patch.pi, 3, 3.15, base.pi);

    const missions =
      Array.isArray(patch.missions) && patch.missions.length
        ? patch.missions.slice(0, 10).map((m, idx) => {
            const mOuter = round2(clampNum(m.outerR, 4, 30, 10));
            const mInner = round2(
              clampNum(m.innerR, 1, Math.max(1.5, mOuter - 1), 4)
            );
            const exact = calcRingArea(mOuter, mInner, pi);
            const expectedArea =
              typeof m.expectedArea === 'number' && Number.isFinite(m.expectedArea)
                ? m.expectedArea
                : round1(exact);
            return {
              id: typeof m.id === 'string' && m.id ? m.id : `g${idx + 1}`,
              title:
                typeof m.title === 'string' && m.title.trim()
                  ? m.title.trim().slice(0, 40)
                  : `第 ${idx + 1} 关`,
              story:
                typeof m.story === 'string' && m.story.trim()
                  ? m.story.trim().slice(0, 200)
                  : `外半径 ${mOuter} cm，内半径 ${mInner} cm，求圆环面积。`,
              skin: validSkins.includes(m.skin) ? m.skin : 'qingyu',
              givenType: ['diameter', 'radius', 'ringWidth'].includes(m.givenType)
                ? m.givenType
                : 'radius',
              outerR: mOuter,
              innerR: mInner,
              expectedArea,
              tolerance: clampNum(m.tolerance, 0.05, 2, 0.4),
              hint: typeof m.hint === 'string' ? m.hint.slice(0, 180) : '',
            };
          })
        : base.missions;

    return {
      ...base,
      title:
        typeof patch.title === 'string' && patch.title.trim()
          ? patch.title.trim().slice(0, 40)
          : base.title,
      subtitle:
        typeof patch.subtitle === 'string' && patch.subtitle.trim()
          ? patch.subtitle.trim().slice(0, 80)
          : base.subtitle,
      pi,
      defaultOuterR: outerR,
      defaultInnerR: innerR,
      defaultSkin: validSkins.includes(patch.defaultSkin)
        ? patch.defaultSkin
        : base.defaultSkin,
      soundEnabled:
        typeof patch.soundEnabled === 'boolean'
          ? patch.soundEnabled
          : base.soundEnabled,
      missions,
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
    const missionLines = normalized.missions
      .map(
        (m, i) =>
          `${i + 1}. **${m.title}**（外半径 R=${m.outerR}cm｜内半径 r=${m.innerR}cm｜已知形式：${m.givenType}｜目标面积：${m.expectedArea} cm²）\n   - 情境：${m.story}\n   - 引导：${m.hint}`
      )
      .join('\n');

    return `# ${normalized.title} · 跨智能体互动课件规格包

> 适用教材：人教版小学数学六年级上册 · 第五单元《圆环的面积》（故宫“青玉御题蚕纹璧”）
> 适用平台：DeepSeek / 豆包 / Kimi / Claude / WorkBuddy / 独立工作者白板

## 1. 核心数学规律与必治易错点
- **拆解法**：\`S圆环 = πR² − πr²\`
- **简便法**：\`S圆环 = π(R² − r²)\`
- **必治易错点 1**：题干给直径时，必须先除以 2 求半径。
- **必治易错点 2**：严防错算成 \`π(R − r)²\`（那是环宽的小圆面积，不是圆环）。
- **面积守恒**：只要内圆完全在大圆内，即使偏心移动，剩下圆环面积不变。

## 2. 当前课件配置（COURSEWARE_CONFIG）
\`\`\`json
${JSON.stringify(normalized, null, 2)}
\`\`\`

## 3. 策展闯关清单
${missionLines}

## 4. 教室大屏工整排版与护眼铁律
- 顶栏、主修复台/数据栏、底栏共用同一套 CSS Grid 列宽变量，所有竖向边线严格对齐；
- 暖米宣纸护眼外框（\`#F3EFE6\`）+ 低反光故宫藏青丝绒修复台（\`#1E2E36\`），后排 8 米清晰可读；
- 纯内联 SVG 文物与卡尺，零外部图片/音频依赖，离线单文件双击即可上课。
`;
  }

  return {
    PI,
    calcRingArea,
    calcWrongArea,
    defaultConfig,
    normalizeConfig,
    escapeJsonForScript,
    buildStandaloneHtml,
    buildAgentPromptPack,
  };
})();

if (typeof module !== 'undefined') module.exports = yuanHuanConfig;
