// End-to-end QA. The live opt-in records ONE anonymous real practice per lesson.
// Uses a fresh guest profile, no model calls, and the real board + receipt endpoint.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const base = new URL(process.env.BOARD_TEST_ORIGIN || 'http://localhost:3237').origin;
if (!['localhost','127.0.0.1'].includes(new URL(base).hostname)) {
  assert.ok(base === 'https://www.dlgzz.com' && process.env.TEST_LIVE_WORKBUDDY_COUNTS === '1');
}
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const context = await browser.newContext({locale:'zh-CN', viewport:{width:1480,height:1000}});
  await context.route('**/api/whiteboard/chat', r => r.abort());
  for (const id of ['workbuddy-first-task','workbuddy-automation']) {
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const events = [];
    const isReceipt = r => new URL(r.url()).pathname === '/api/analytics/sensor' && r.request().method() === 'POST';
    page.on('response', r => { if (isReceipt(r)) events.push(r); });
    const board = new URL(base).hostname === 'www.dlgzz.com' ? '/whiteboard' : '/en/whiteboard';
    await page.goto(base + board + '?courseware=' + id, {waitUntil:'domcontentloaded',timeout:90000});
    const lesson = page.frameLocator('iframe[src="/courseware/' + id + '/index.html"]');
    const click = s => lesson.locator(s).click();
    let finish;
    if (id === 'workbuddy-first-task') {
      await lesson.locator('#task-input').fill('整理本周的课堂任务');
      await click('#btn-send');
      finish = () => click('#btn-new-task');
    } else {
      for (const s of ['#quick-add-template','#btn-trial-first','#btn-fast-forward','#btn-pc-power','#btn-fast-forward','#btn-pc-power','[data-quiz="hourly_overwrite"]']) await click(s);
      finish = () => click('[data-quiz="copy_and_trial"]');
    }
    assert.equal(events.length, 0, 'Incomplete practice was counted');
    const [response] = await Promise.all([page.waitForResponse(isReceipt), finish()]);
    assert.equal(response.status(), 200);
    assert.deepEqual(await response.json(), {success:true});
    assert.equal(response.request().postDataJSON().targetId, id);
    await finish();
    await page.waitForTimeout(1800);
    assert.equal(events.length, 1, 'Repeated interaction counted twice');
    console.log(id, 'incomplete: 0; completed: 1; repeat: still 1; server acknowledged');
    await page.close();
  }
} finally { await browser.close(); }
