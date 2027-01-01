const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const source = require('node:fs').readFileSync('src/app/api/admin/obsidian/route.ts','utf8');
const mod = {exports:{}};
new Function('module','exports',require('esbuild').transformSync(
  source.slice(source.indexOf('export async function GET()')), {loader:'ts',format:'cjs'}
).code)(mod,mod.exports);

(async()=>{
 const response=await mod.exports.GET();
 const html=await response.text();
 const browser=await chromium.launch({channel:'chrome'});
 try {
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:800}});
  page.setDefaultTimeout(3000);
  let op, result, writes, release;
  const record={id:'mock',revision:'a'.repeat(64),text:{title:'old'}};
  await page.addInitScript(()=>{
   Object.defineProperty(window,'opener',{value:window});
   window.addEventListener('message',e=>{
    if(e.data==='ready'){window.ready=true;e.stopImmediatePropagation()}
    if(e.data?.data||e.data?.error)window.receipt=e.data;
   });
  });
  await page.route('**/*',async route=>{
   const req=route.request();
   if(req.method()==='GET')return route.fulfill({body:html,headers:Object.fromEntries(response.headers)});
   if(req.postDataJSON().action==='pull')return route.fulfill({json:record});
   assert.deepEqual(req.postDataJSON(),op);
   writes++;
   await new Promise(resolve=>{release=resolve});
   if(result==='offline')return route.abort();
   return route.fulfill({status:result,json:result===200?record:{}});
  });
  for(const [action,status,expected] of [
   ['create',200,'草稿已创建'],['update',200,'已保存'],['publish',200,'已上架'],
   ['withdraw',200,'已下架'],['sync',200,'已同步'],['update',409,'重新拉取'],
   ['update',403,'管理员'],['update',503,'不要重复提交'],['update','offline','不要重复提交']
  ]){
   op={action,key:'mock',revision:record.revision,text:{title:'demo',body:'test'}};
   result=status; writes=0; release=null;
   await page.goto('http://127.0.0.1:34001/?case='+Math.random()+'#http://127.0.0.1:34001');
   await page.waitForFunction(()=>window.ready);
   await page.evaluate(data=>window.postMessage(data,location.origin),op);
   const btn=page.locator('#approve');
   await btn.waitFor();
   if(action==='update')assert.match(await btn.innerText(),/已上架文章会立即更新/);
   await page.keyboard.press('Tab');
   assert.equal(await btn.evaluate(b=>b.matches(':focus-visible')),true);
   await btn.click();
   await btn.evaluate(b=>{b.click();b.onclick()});
   assert.equal(await btn.getAttribute('aria-busy'),'true');
   assert.match(await btn.innerText(),/正在/);
   for(let n=0;!release&&n<50;n++)await new Promise(r=>setTimeout(r,10));
   assert.equal(writes,1);
   release();
   await page.waitForFunction(()=>window.receipt);
   assert.ok((await page.locator('#status').innerText()).includes(expected));
   assert.equal(await page.evaluate(()=>!!window.receipt.data),status===200);
   assert.ok(await btn.isDisabled());
   assert.equal(await btn.getAttribute('aria-busy'),null);
   assert.equal(writes,1);
  }
  console.log(width,'9 passed');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
