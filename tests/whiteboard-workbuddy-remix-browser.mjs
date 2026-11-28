// Local-only browser acceptance. Neither the session nor the deterministic model reply is a real account.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const base = process.env.BOARD_TEST_ORIGIN || 'http://localhost:3237';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const ctx = await browser.newContext({ locale:'zh-CN', viewport:{ width:1400, height:950 } });
  const fixture = 'synthetic-personal-official-routing-test';
  const requests = [];
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/auth/get-session') return route.fulfill({json:{
      user:{id:'browser-workbuddy',name:'Test',email:'test@example.invalid',emailVerified:true},
      session:{id:'fixture',userId:'browser-workbuddy',expiresAt:'2099-01-01T00:00:00Z'},
    }});
    if (u.pathname === '/api/whiteboard/chat') {
      requests.push({headers:req.headers(), body:req.postDataJSON()});
      return route.fulfill({json:{success:true,message: JSON.stringify({summary:'独立测试副本',operations:[
        {action:'create',type:'preview_html',props:{title:'财务练习副本',html:'<!doctype html><html lang="zh"><body><button id="exercise" onclick="this.textContent=1">开始练习</button></body></html>'}}
      ]})}});
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(22000);
  const btn = name=>page.getByRole('button',{name,exact:true});
  const shapes = async () => page.evaluate(async () => {
    const db = await new Promise((res,rej)=>{const q=indexedDB.open('oneworker-whiteboard-v2');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
    try { return await new Promise((res,rej)=>{const q=db.transaction('documents').objectStore('documents').get('oneworker-board-v2:courseware:workbuddy-first-task');q.onsuccess=()=>res(q.result?.document.pages[0].shapes || []);q.onerror=()=>rej(q.error);}); }
    finally {db.close();}
  });
  const saved = async n => { for(let i=0;i<80;i++){ const s=await shapes(); if(s.length===n)return s; await new Promise(r=>setTimeout(r,100)); } throw Error('Expected '+n+' persisted shapes'); };
  await page.goto(base+'/en/whiteboard?courseware=workbuddy-first-task',{timeout:100000});
  const originalCard = page.locator('[data-shape-type="embed"]').first();
  await originalCard.locator('[data-card-handle] strong').first().click();
  const original = await saved(1);
  await btn('AI 助手').click(); await btn('API Key').click();
  assert.equal(await page.getByLabel('在这台设备上记住').isChecked(),false);
  await page.getByLabel('个人 DeepSeek API Key',{exact:true}).fill(fixture); await btn('使用').click();
  const enableCopy = btn('AI 改副本');
  await enableCopy.waitFor();
  if(await enableCopy.getAttribute('aria-pressed') !== 'true') await enableCopy.click();
  const send = async () => {
    await page.getByLabel('给工作台助手的指令').fill('把派工练习改成财务整理，原件保留。');
    await btn('发送').click();
    const preview=page.getByText('预览课件副本',{exact:true}).last(); await preview.waitFor();
    assert.equal(await btn('确认创建副本').last().isDisabled(),true);
    await preview.click();
    const exercise=page.frameLocator('iframe[title="AI 工具隔离预览"]').last().locator('#exercise');
    await exercise.click(); assert.equal(await exercise.textContent(),'1');
    assert.equal((await requests.at(-1)).headers['x-deepseek-api-key'],fixture);
    assert.equal(JSON.stringify(requests.at(-1).body).includes(fixture),false);
    assert.deepEqual(await shapes(),original);
    assert.equal(await page.locator('[data-copy-of]').count(),0);
  };
  await send(); await btn('放弃副本').last().click();
  await page.getByText('已放弃副本，原课件和白板未改变。',{exact:true}).waitFor();
  assert.deepEqual(await shapes(),original);
  await send(); await btn('确认创建副本').last().click();
  const copy = page.locator('[data-copy-of]'); await copy.waitFor();
  assert.equal(await copy.getAttribute('data-copy-of'),original[0].id);
  assert.equal(await copy.locator('iframe').getAttribute('sandbox'),'allow-scripts');
  const after=await saved(2); assert.deepEqual(after.find(s=>s.id===original[0].id), original[0]); assert.ok(!JSON.stringify(after).includes(fixture));
  const inner=copy.frameLocator('iframe').locator('#exercise');
  assert.equal(await inner.textContent(),'开始练习'); await inner.click(); assert.equal(await inner.textContent(),'1');
  await page.reload(); await copy.waitFor(); await originalCard.waitFor();
  assert.deepEqual(await shapes(),after); assert.equal(requests.length,2);
  await btn('AI 助手').click(); await btn('API Key').click();
  assert.equal(await page.getByLabel('个人 DeepSeek API Key',{exact:true}).inputValue(),'');
  console.log('PASS: preview gating, interactive preview, discard, confirm one isolated working copy, unchanged original, persisted reload; temporary key forgotten.');
} finally {await browser.close();}
