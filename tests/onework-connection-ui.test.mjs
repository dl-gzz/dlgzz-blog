import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Render the real components without a browser session or database.
const require = createRequire(import.meta.url);
const { outputFiles } = await build({
  stdin: {
    contents: `
    export { getAvatarLinks } from './src/config/avatar-config';
    export { getSidebarLinks } from './src/config/sidebar-config';
    export { OneWorkAccessPanel } from './src/components/onework/onework-access-panel';
    export { MembershipUsage } from './src/components/membership/membership-usage';
  `,
    resolveDir: process.cwd(),
  },
  jsx: 'automatic',
  platform: 'node',
  format: 'cjs',
  bundle: true,
  write: false,
  packages: 'external',
  external: ['@/hooks/use-onework-access', '@/i18n/navigation'],
});
function load(state, copyProbe) {
  const mod = { exports: {} };
  const translations = require('../messages/zh.json');
  const imports = (id) => {
    if (copyProbe && id === 'react/jsx-runtime') {
      const runtime = require(id);
      return { ...runtime, jsxs(type, props, key) {
        if (props.children?.includes?.('复制接入提示词')) copyProbe.click = props.onClick;
        return runtime.jsxs(type, props, key);
      }};
    }
    if (id === 'next-intl')
      return {
        useLocale: () => 'zh',
        useTranslations: (ns) => (key) =>
          (ns + '.' + key)
            .split('.')
            .reduce((value, k) => value[k], translations),
      };
    if (id === '@/hooks/use-onework-access')
      return { useOneWorkAccess: () => state };
    if (id === '@/i18n/navigation')
      return { LocaleLink: 'a', getLocalePathname: ({ href }) => href };
    return require(id);
  };
  vm.runInThisContext(
    '(function(require,module,exports,navigator){' + outputFiles[0].text + '\n})'
  )(imports, mod, mod.exports, {clipboard:{writeText:async text=>{copyProbe.text=text;}}});
  return mod.exports;
}
test('avatar and both dashboard roles put connection before membership', () => {
  const ui = load({});
  for (const items of [
    ui.getAvatarLinks(),
    ui.getSidebarLinks(false),
    ui.getSidebarLinks(true),
  ]) {
    assert.deepEqual(
      items.slice(0, 2).map(({ title, href }) => [title, href]),
      [
        ['连接智能体', '/onework'],
        ['我的会员', '/settings/onework'],
      ]
    );
  }
});
const render = (state, initialClient) =>
  renderToStaticMarkup(
    createElement(load(state).OneWorkAccessPanel, { initialClient })
  );
test('WorkBuddy copy callback matches local acceptance prompt exactly', () => {
  const probe={};
  const ui=load({userId:'member',hasAccess:true,access:{entitlements:[]}},probe);
  renderToStaticMarkup(createElement(ui.OneWorkAccessPanel,{initialClient:'workbuddy'}));
  probe.click();
  assert.equal(probe.text,readFileSync('docs/workbuddy-connect.txt','utf8'));
  assert.match(probe.text,/先用 ToolSearch 查找 mcp__one-worker-os__onework_resolve_capability，找到就直接查询 D004（executionRequested=false），成功即复用/);
  assert.match(probe.text,/禁止排查日志、缓存、凭据目录、网络探测、控制桌面或搜索文件/);
  assert.match(probe.text,/仅在工具不可用时核对当前配置根的 mcp\.json/);
  assert.match(probe.text,/若已查询成功则不重复/);
});
test('guests, inactive accounts and access errors get distinct next steps and no setup prompt', () => {
  for (const [state, action] of [
    [{}, '登录后获取提示词'],
    [{ userId: 'reader', access: { entitlements: [] } }, '开通或兑换会员'],
    [{ userId: 'reader', error: '读取失败' }, '重试'],
  ]) {
    const page = render(state);
    assert.ok(page.includes(action));
    assert.doesNotMatch(page, /复制接入提示词|输入会员兑换码|绑定微信小程序/);
  }
});
test('authorized account can manage connections; setup varies by client and usage stays separate', () => {
  const state = {
    userId: 'member',
    hasAccess: true,
    total: 24,
    credits: 4,
    limit: 1000,
    remaining: 20,
    used: 980,
    access: {
      entitlements: [],
      oauthConnections: [
        {
          clientId: 'a',
          identity: 'current',
          scopes: [],
          grantedAt: '2026-01-01',
        },
      ],
    },
  };
  for (const [client, prompt] of [
    ['workbuddy', 'WorkBuddy 桌面端'],
    ['doubao', '火山方舟的自定义'],
    ['codex', 'codex mcp add one-worker-os --url https://www.dlgzz.com/mcp'],
    ['other', 'mcpServers'],
  ]) {
    const page = render(state, client);
    assert.ok(page.includes(prompt));
    if (client === 'workbuddy') {
      const text=readFileSync('docs/workbuddy-connect.txt','utf8').trimEnd();
      assert.ok(page.includes(text));
      assert.match(page,/>D004<\/p>/);
      assert.match(text,/alwaysApply: true/);
      assert.match(text,/onework_resolve_capability/);
      assert.match(text,/不覆盖或删除/);
      assert.match(text,/不下载安装/);
      assert.ok(text.includes('单独发送技能编号（如 D004）或技能名（如小招）默认请求使用，按执行需求处理'));
      assert.ok(text.includes('明确问“D004 是什么”等只查询'));
      assert.doesNotMatch(text,/裸编号只查/);
      assert.match(text,/已装可用直接调用/);
      assert.match(text,/等本人明确同意/);
      assert.match(text,/不自动允许/);
    } else assert.doesNotMatch(page,/rules\/one-worker-os\.md/);
    if (client === 'codex') {
      assert.match(page, /login --oauth-client-registration dcr one-worker-os/);
      assert.match(page, /D002 只用配色/);
      assert.doesNotMatch(page, /OpenClaw|WorkBuddy 自动化/);
    }
    assert.match(page, /断开连接/);
    assert.doesNotMatch(page, /知识检索用量|输入会员兑换码/);
  }
  const usage = renderToStaticMarkup(
    createElement(load(state).MembershipUsage)
  );
  assert.match(usage, /980 \/ 1000/);
  assert.match(usage, />24</);
  assert.doesNotMatch(usage, /断开连接|接入提示词/);
});
