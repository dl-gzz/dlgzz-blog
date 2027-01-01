// Local component test. No real member session or production writes.
const {chromium}=require('playwright');
const {build}=require('esbuild');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const js=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:
 "import {createRoot} from 'react-dom/client';"+
 "import {Install} from './src/app/[locale]/(marketing)/skills/install';"+
 "import {OneWorkAccessPanel} from './src/components/onework/onework-access-panel';"+
 "import {CopyArticleButton} from './src/components/blog/copy-article-button';"+
 "createRoot(document.body).render(<><Install prompt='帮我安装小招'/><CopyArticleButton text='文章测试'/><OneWorkAccessPanel/></>)"},
 write:false,bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
 plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^(next-intl|@\/(hooks\/use-onework-access|i18n\/navigation|routes))$/},args=>({path:args.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"export const useLocale=()=> 'zh',Routes={},LocaleLink='a',getLocalePathname=()=>'/onework',useOneWorkAccess=()=>({userId:'test',hasAccess:true,total:1,access:{entitlements:[],devices:[],oauthConnections:[]}});"}))
 }}]});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 for(const width of [390,1280]){
 const p=await browser.newPage({viewport:{width,height:900}});
 const css=fs.readFileSync('src/styles/globals.css','utf8').split('/* No transform:')[1].split('\n\n')[0];
 await p.setContent('<html><head><style>/* No transform:'+css+'</style></head><body></body></html>');
 await p.evaluate(()=>{window.writes=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:text=>new Promise((resolve,reject)=>{window.writes.push(text);window.finish=ok=>ok?resolve():reject(Error('denied'))})}})});
 p.on('pageerror',e=>console.error(e.message));
 await p.addScriptTag({content:js.outputFiles[0].text});
 p.setDefaultTimeout(3500);
 const button=name=>p.getByRole('button',{name,exact:true});
 const open=button('安装 Skill');
 await open.focus();assert.equal(await open.evaluate(b=>getComputedStyle(b).outlineStyle),'solid');
 await open.hover();await p.mouse.down();assert.match(await open.evaluate(b=>getComputedStyle(b).filter),/brightness/);await p.mouse.up();
 for(const [label,ok,fail] of [['复制给 AI','已复制，请粘贴','复制失败'],['复制全文给 AI','全文已复制','复制失败'],['复制接入提示词','接入提示词已复制','浏览器没有允许复制'],['复制问题','测试问题已复制','浏览器没有允许复制']]){
 for(const success of [false,true]){
 const count=await p.evaluate(()=>window.writes.length);
 await button(label).click();
 const pending=p.locator('button[aria-busy=true]').first();
 assert(await pending.isDisabled());await pending.evaluate(b=>b.click());
 assert.equal(await p.evaluate(()=>window.writes.length),count+1);
 assert(!(await p.getByText(ok).first().isVisible()));
 await p.evaluate(s=>window.finish(s),success);
 await p.getByText(success?ok:fail).first().waitFor();
 }
 if(label==='复制给 AI'){assert.equal(await p.evaluate(()=>window.writes[0]),'帮我安装小招');await button('关闭').click()}
 }
 console.log('PASS',width,'focus active Skill article MCP connect/test pending denial retry success');
 await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
