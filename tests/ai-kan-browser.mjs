// PLAYWRIGHT_CORE_PATH=... CHROMIUM_PATH=... node --test tests/ai-kan-browser.mjs
// Optional AI_KAN_BASE_URL tests the Next.js shelf and homepage as well.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const publicRoot = new URL('../public/', import.meta.url);
const types = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css', jpg: 'image/jpeg', mp4: 'video/mp4' };

test('AI刊: desktop spreads, mobile pages, return location and correct installation availability', { timeout: 60000 }, async () => {
  const server = createServer(async (req, res) => {
    try {
      const p = new URL(req.url, 'http://localhost').pathname;
      if (!/^\/ai-kan\/[\w/-]+\.\w+$/.test(p)) throw new Error('not a magazine asset');
      res.setHeader('Content-Type', types[p.split('.').at(-1)]);
      res.end(await readFile(new URL(p.slice(1), publicRoot)));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const deployed = process.env.AI_KAN_BASE_URL;
  const base = deployed || `http://127.0.0.1:${server.address().port}`;
  const bad = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    for (const page of [desktop, mobile]) {
      page.on('pageerror', err => bad.push(err.message));
      page.on('response', res => {
        if (new URL(res.url()).pathname.startsWith('/ai-kan/') && res.status() >= 400) bad.push(res.url());
      });
      assert.ok((await page.goto(`${base}/ai-kan/index.html`)).ok());
    }
    await desktop.locator('.is-right-top [data-turn="next"]').click();
    await desktop.waitForURL('**/index.html#p=1');
    await desktop.locator('.ed-link-wrap').click();
    await desktop.waitForURL('**/article.html?id=douyin-cli');
    await desktop.getByRole('link', { name: /返回杂志/ }).click();
    await desktop.waitForURL('**/index.html#p=1');

    const next = mobile.locator('#mobile-next');
    const bounds = await next.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y + bounds.height <= 844);
    await next.tap();
    assert.equal(await mobile.locator('#mobile-page').textContent(), '2 / 4');
    await mobile.locator('.ed-link-wrap').tap();
    await mobile.waitForURL('**/article.html?id=douyin-cli');
    await mobile.getByRole('link', { name: /返回杂志/ }).tap();
    await mobile.waitForURL('**/index.html#page=1');
    await next.tap();
    await mobile.locator('.skill-mini-card[href*="douyin-kit"]').tap();
    await mobile.waitForURL('**/skill.html?id=douyin-kit');
    assert.equal(await mobile.locator('#btn-install-modal').isVisible(), false);
    assert.match(await mobile.locator('#install-hint').textContent(), /安装暂未开放/);
    await mobile.locator('#btn-back').tap();
    await mobile.waitForURL('**/index.html#page=2');
    await mobile.locator('.skill-mini-card[href*="douyin-open-cli"]').tap();
    await mobile.locator('#btn-install-modal').tap();
    assert.match(await mobile.locator('#modal-doc-link').getAttribute('href'), /^https:\/\/lf-aihub\.douyinpic\.com\//);
    assert.match(await mobile.locator('#modal-prompt-text').textContent(), /亲自扫码/);

    if (deployed) {
      // The self-hosted local runner has no nginx origin headers; its explicit
      // locale route avoids relying on the default-locale proxy rewrite.
      const english = new URL(base).hostname === '127.0.0.1';
      assert.ok((await desktop.goto(english ? `${base}/en` : base)).ok());
      await desktop.getByRole('link', { name: english ? 'AI Kan' : 'AI 刊', exact: true }).first().click();
      await desktop.waitForURL('**/magazine');
      await desktop.locator('a[href="/ai-kan/index.html"]').click();
      await desktop.frameLocator('iframe[title*="NO.01"]').locator('.is-right-top [data-turn="next"]').click();
      await desktop.getByRole('button', { name: '返回刊物' }).click();
      await desktop.locator('iframe[title*="NO.01"]').waitFor({ state: 'detached' });
    }
    assert.deepEqual(bad, []);
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
