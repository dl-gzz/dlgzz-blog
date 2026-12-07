// Run: node --test tests/whiteboard-service-worker-browser.mjs
// PLAYWRIGHT_CORE_PATH and CHROMIUM_PATH can point to an existing installation.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const root = fileURLToPath(new URL('../', import.meta.url));
const publicDir = new URL('../public/', import.meta.url);

test('whiteboard first install, offline icons, and background updates preserve an open edit', { timeout: 45000 }, async () => {
  // Run the shipped React component and worker in an isolated local origin.
  const { outputFiles } = await build({
    stdin: { resolveDir: root, contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import Registration from './src/components/whiteboard/ServiceWorkerRegistration';
      createRoot(document.querySelector('#app')).render(React.createElement(Registration));` },
    bundle: true, write: false, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const worker = await readFile(new URL('sw.js', publicDir), 'utf8');
  let version = 1, releaseIcons;
  const iconGate = new Promise(resolve => { releaseIcons = resolve; });
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript');
      res.end(worker + `\nself.addEventListener('message', e => e.ports[0].postMessage(${version}));`);
    } else if (req.url === '/app.js') {
      res.setHeader('Content-Type', 'application/javascript'); res.end(outputFiles[0].contents);
    } else if (/^\/android-chrome-(192x192|512x512)\.png$/.test(req.url)) {
      await iconGate; res.setHeader('Content-Type', 'image/png');
      res.end(await readFile(new URL(req.url.slice(1), publicDir)));
    } else if (req.url === '/whiteboard') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end('<input aria-label="unsaved edit"><div id="app"></div><script src="/app.js"></script>');
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/whiteboard`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const context = await browser.newContext(), page = await context.newPage();
    await page.goto(url);
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    await page.getByRole('textbox').fill('未保存的第一笔');
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.installing));
    releaseIcons();
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    const workerVersion = p => p.evaluate(async () => {
      const { port1, port2 } = new MessageChannel();
      const response = new Promise(resolve => { port1.onmessage = e => resolve(e.data); });
      navigator.serviceWorker.controller.postMessage('version', [port2]); return response;
    });
    assert.equal(await workerVersion(page), 1);
    assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
    assert.equal(await page.getByRole('textbox').inputValue(), '未保存的第一笔');
    await context.setOffline(true);
    assert.ok(await page.evaluate(async () => {
      const response = await fetch('/android-chrome-192x192.png');
      return response.ok && (await response.blob()).size > 0;
    }));
    await context.setOffline(false);

    version = 2;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.waitForFunction(async () => (await navigator.serviceWorker.ready).waiting?.state === 'installed');
    assert.equal(await workerVersion(page), 1, 'existing board stays on its current worker');
    assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
    assert.equal(await page.getByRole('textbox').inputValue(), '未保存的第一笔');

    // Closing the last editing client allows the waiting worker to activate.
    await page.close();
    const nextPage = await context.newPage(); await nextPage.goto(url);
    await nextPage.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    assert.equal(await workerVersion(nextPage), 2);
  } finally {
    releaseIcons(); await browser?.close();
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});
