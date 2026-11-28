// End-to-end browser test against the local application. All authentication
// and model replies are test fixtures; there is no real account or model call.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const base = process.env.BOARD_TEST_ORIGIN || 'http://localhost:3237';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const fixture = 'synthetic-local-workbuddy-key';
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
try {
  const context = await browser.newContext({locale:'zh-CN', viewport:{width:1480,height:1000}});
  const calls = [];
  let releaseReply;
  const replyGate = new Promise(resolve => { releaseReply = resolve; });
  let signedIn = true;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/api/auth/get-session') return route.fulfill({json: signedIn ? {
      user:{id:'fixture-owner',email:'teacher@example.invalid',name:'Synthetic teacher',emailVerified:true},
      session:{id:'fixture-session',userId:'fixture-owner',expiresAt:'2099-01-01T00:00:00Z'},
    } : null});
    if (url.pathname === '/api/whiteboard/chat') {
      const headers = route.request().headers();
      calls.push({body:route.request().postDataJSON(), headers});
      await replyGate;
      return route.fulfill({json:{success:true, message:'本机截获的教学测试答复。', provider:'deepseek'}});
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const boardURL = base + '/en/whiteboard?courseware=workbuddy-first-task';
  const frameSelector = 'iframe[src="/courseware/workbuddy-first-task/index.html"]';
  const lesson = page.frameLocator(frameSelector);
  await page.goto(boardURL,{waitUntil:'domcontentloaded', timeout:90000});
  const frame = page.locator(frameSelector);
  await frame.waitFor();
  assert.equal(await frame.getAttribute('sandbox'),'allow-scripts');
  const button = name => page.getByRole('button',{name,exact:true});
  await button('AI 助手').click();
  await button('API Key').click();
  assert.equal(await page.getByLabel('在这台设备上记住').isChecked(),false);
  await page.getByLabel('个人 DeepSeek API Key',{exact:true}).fill(fixture);
  await button('使用').click();
  await button('已用个人 Key').waitFor();
  await button('关闭 AI 助手').click();
  await lesson.locator('#btn-api-config').click();
  await lesson.locator('#btn-api-save').click();
  assert.equal(calls.length,0);
  await lesson.locator('#task-input').fill('帮我整理课堂待办');
  const dispatched = page.waitForRequest(req => new URL(req.url()).pathname === '/api/whiteboard/chat');
  await lesson.locator('#btn-send').click();
  await dispatched;
  // Keep a real request outstanding while the host board rerenders. Closing
  // and reopening its assistant must not abort or remount the running lesson.
  await button('AI 助手').click();
  await button('关闭 AI 助手').click();
  releaseReply();
  await lesson.getByText('本机截获的教学测试答复。',{exact:true}).first().waitFor();
  assert.equal(calls.length,1);
  assert.equal(calls[0].headers['x-deepseek-api-key'],fixture);
  assert.equal(calls[0].headers['x-whiteboard-key-owner'],'fixture-owner');
  assert.equal(calls[0].body.messages.at(-1).content,'帮我整理课堂待办');
  assert(!JSON.stringify(calls[0].body).includes(fixture));
  assert(!(await lesson.locator('body').innerText()).includes(fixture));
  await lesson.locator('#open-export').click();
  const download = page.waitForEvent('download',{timeout:20000});
  await lesson.locator('#download-html-btn').click();
  const result = await download;
  assert(result.suggestedFilename().endsWith('.html'));
  const downloaded = await readFile(await result.path(),'utf8');
  assert(downloaded.includes('Content-Security-Policy')); assert(!downloaded.includes(fixture));
  assert(downloaded.includes("connect-src 'none'"));
  signedIn = false;
  const guestPage = await context.newPage();
  await guestPage.goto(boardURL,{waitUntil:'domcontentloaded',timeout:90000});
  const guestLesson = guestPage.frameLocator(frameSelector);
  await guestLesson.locator('#btn-api-config').click({timeout:45000});
  await guestLesson.locator('#btn-api-save:disabled').waitFor();
  assert.equal(calls.length,1);
  console.log('PASS: signed-in original frame uses personal Key only in host headers, allows practice export without Key, and blocks signed-out AI.');
} finally { await browser.close(); }
