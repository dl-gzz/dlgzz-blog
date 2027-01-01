const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const live=process.argv.includes('--live'),dir=process.env.SHOTS;
const site=live?'https://www.dlgzz.com':'http://localhost:33402';
async function run(){
 const b=await chromium.launch({channel:'chrome'});
 try{
 for(const width of [390,1280]){
 const p=await b.newPage({viewport:{width,height:930}});
 p.setDefaultTimeout(10000);
 if(!live){
 const rows=[1,2].flatMap(i=>JSON.parse(require('child_process').execFileSync('curl',['-fsS','https://www.dlgzz.com/api/mp/posts?pageSize=20&page='+i])).data.items).map(a=>({...a,url:'/blog/'+a.slug,summary:a.description,author:'独立工作者',image:''}));
 const js=require('esbuild').buildSync({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {GroupIndex} from './src/components/blog/group-index';createRoot(document.body).render(<GroupIndex size={6} initial={{section:'',series:'',q:'',tag:'',page:1}} rows={${JSON.stringify(rows)}}/>)`},loader:{'.css':'empty'},jsx:'automatic',bundle:true,write:false}).outputFiles[0].text;
 await p.route(site+'/**',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
 await p.goto(site+'/blog');await p.addStyleTag({path:'src/components/blog/journal.css'});await p.addScriptTag({content:js});
 }else await p.goto(site+'/blog',{waitUntil:'networkidle'});
 const root=p.locator('.journal'),cards=root.locator('.story'),click=t=>root.getByRole('button',{name:t,exact:true}).click();
 const shot=async name=>{if(dir&&live)await p.screenshot({path:dir+'/'+width+'-'+name+'.png'})};
 const count=async n=>{await root.locator('.results').getByText('共 '+n+' 篇',{exact:false}).or(root.locator('.results').filter({hasText:'共 '+n+' 篇'})).first().waitFor();assert.equal(await cards.count(),Math.min(6,n));assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))};
 await count(23);await shot('all');await click('下一页');await click('AI');await count(19);await click('WorkBuddy');await count(17);await shot('workbuddy');
 assert(!(await cards.allTextContents()).join('').includes('小招'));
 await click('独白');await count(0);await shot('empty');await p.goBack();await count(17);await click('重置');
 for(const key of ['D04','D01']){
 await root.locator('input').fill(key);await count(1);
 if(live){
 await cards.first().click();await p.waitForLoadState('networkidle');await shot(key);
 if(key==='D04')await p.getByText('获取小招',{exact:true}).first().waitFor();
 await p.locator('nav[aria-label="文章归类"] a').last().click();
 await root.waitFor();assert(new URL(p.url()).searchParams.has('tag'));
 await p.goto(site+'/blog/page/2',{waitUntil:'networkidle'});await click('AI');await count(19);
 }
 }
 console.log(width,'PASS');await p.close();
 }
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
