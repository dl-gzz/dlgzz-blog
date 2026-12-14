import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { loader } from 'fumadocs-core/source';
import { createMDXSource } from 'fumadocs-mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const read = (file) =>
  readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
// Compile each real guide with the same MDX compiler shipped with Fumadocs.
const require = createRequire(import.meta.url);
const mdxRequire = createRequire(require.resolve('fumadocs-mdx'));
const { evaluate } = await import(mdxRequire.resolve('@mdx-js/mdx'));
const entries = [];
for (const locale of ['zh', 'en']) {
  const path = `workbuddy-connection.${locale}.mdx`;
  const raw = read(`content/docs/${path}`);
  const title = raw.match(/^title: (.+)$/m)?.[1];
  assert.ok(title);
  const { default: body } = await evaluate(
    raw.replace(/^---\n[\s\S]*?\n---\n/, ''),
    runtime
  );
  entries.push({ title, body, _file: { path, absolutePath: `/docs/${path}` } });
}
const docs = loader({
  baseUrl: '/docs',
  i18n: {
    defaultLanguage: 'zh',
    languages: ['zh', 'en'],
    hideLocale: 'default-locale',
  },
  source: createMDXSource(entries),
});

for (const locale of ['zh', 'en']) {
  test(`${locale}: existing WorkBuddy documentation URL renders localized OAuth setup and a non-metered check`, () => {
    const page = docs.getPage(['workbuddy-connection'], locale);
    const prefix = locale === 'en' ? '/en' : '';
    assert.equal(page?.url, `${prefix}/docs/workbuddy-connection`);
    assert.equal(
      page.data.title,
      locale === 'en'
        ? 'Connect WorkBuddy to OneWorkOS'
        : '用 WorkBuddy 连接 OneWorkOS'
    );
    const html = renderToStaticMarkup(createElement(page.data.body));
    for (const href of ['/onework', '/settings/onework', '/pricing']) {
      assert.ok(html.includes(`href="${prefix}${href}"`), href);
    }
    assert.match(html, /https:\/\/www\.dlgzz\.com\/mcp/);
    assert.match(html, /onework_find_topic/);
    assert.match(html, locale === 'zh' ? /无需下载 ZIP/ : /No ZIP download/);
    assert.match(
      html,
      locale === 'zh'
        ? /不同客户端可以同时连接/
        : /Different registered clients can stay connected/
    );
  });
}

test('connected help and membership surfaces do not advertise a mandatory ZIP or a global replacement', () => {
  const pages = [
    ...[
      'quick-start',
      'index',
      'faq',
      'membership-redeem-code',
      'installation-device-management',
      'api-key-knowledge-search',
    ].map((slug) => `content/docs/${slug}.zh.mdx`),
    'src/components/marketing/oneworkos-home.tsx',
    'src/components/onework/onework-access-panel.tsx',
    'src/components/onework/onework-oauth-consent.tsx',
    'src/app/[locale]/(marketing)/(pages)/onework/page.tsx',
  ];
  for (const file of pages) {
    assert.doesNotMatch(
      read(file),
      /下载(一个)?通用安装包|安装 WorkBuddy 插件|安装插件再|同一时间.{0,12}1 个|新连接授权成功后会替换旧连接|允许并替换/,
      file
    );
  }
  const membership = read('content/docs/membership-redeem-code.zh.mdx');
  assert.match(membership, /href="\/pricing"/);
  assert.match(membership, /href="\/settings\/onework"/);
});
