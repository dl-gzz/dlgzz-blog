// Exercise normal API requests with controlled server-side sessions. No DB or AI calls.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build } from 'esbuild';
import { NextRequest } from 'next/server.js';

const require = createRequire(import.meta.url);
const secret = 'PAID_BODY_ONLY';
const post = { published: true, slug: 'fixture', title: 'title', description: 'public summary',
  whiteboardPrompt: secret, hasSavedCourseware: true, premium: true, body: secret };
let member = false;
let guest = false;
let bodyReads = 0;
globalThis.__blogApi = {
  post, canRead: () => member, session: () => guest ? null : ({user:{id:member?'member':'free'}}),
  isAdmin: () => admin,
  readBody:()=>{bodyReads++;return secret;},
  page: () => ({slugs:[post.slug],url:'/blog/fixture',data:{
    ...post, whiteboard_prompt: post.whiteboardPrompt,
    structuredData:{headings:[],contents:[{content:secret}]}}}),
};
let admin = false;
const mocks = {
  '@/lib/premium-access': 'export const hasPaidBlogAccess = () => f.canRead(); export const userHasPaidBlogAccess = id => id === "member" && f.canRead();',
  '@/lib/server': 'export const getSession = () => f.session();',
  '@/lib/blog-markdown': 'export const readBlogMarkdown=()=>f.readBody();',
  'openai': 'export default class Client {chat={completions:{create:()=>[]}};}',
  '@/lib/request-rate-limit':'export const requireRequestBudget=()=>null, trustedClientAddress=()=>"test";',
  '@/lib/api-security':'export const requireSameOrigin=()=>null,readBoundedJson=r=>r.json(),bodyErrorResponse=()=>null; export const requireAdminRequest=()=>f.isAdmin()?{session:{user:{id:"admin"}}}:{response:Response.json({}, {status:403})};',
  '@/lib/urls/urls':'export const getBaseUrl=()=>"https://example.test";',
  '@/db': 'export const getDb=()=>{throw Error("database should not be used for MDX")};',
  '@/db/schema': 'export const eduBlogPost={},eduCourseware={};',
  '@/lib/source': 'export const blogSource = {getPage:()=>f.page(),getPages:()=>[f.page()],getLanguages:()=>[{language:"zh",pages:[f.page()]}]}; export const source={getLanguages:()=>[]},changelogSource=source;',
  '@/lib/courseware-mdx': 'export const getCoursewareMdxPost=()=>f.post,listCoursewareMdxPosts=()=>[f.post],extractSavedCoursewareHtml=body=>"<html>"+body+"</html>";',
  '@/lib/edu-content': 'export const getDatabaseCoursewarePost=()=>null,listDatabaseCoursewarePosts=()=>[];',
  '@/lib/ai/provider': 'export const chatWithResolvedServerProvider=()=>{throw Error("AI must not run for unpaid readers")};',
  '@/lib/docs/i18n': 'export const docsI18nConfig={};',
  'fumadocs-core/search/server': 'export const createI18nSearchAPI=(_,options)=>({GET:()=>Response.json(options.indexes)});',
  '@orama/tokenizers/mandarin': 'export const createTokenizer=()=>({});',
};
async function handler(file){
  const out = await build({entryPoints:[file],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',
    plugins:[{name:'mocks',setup(b){
      b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'fixture'}:undefined);
      b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:'const f=globalThis.__blogApi;'+mocks[a.path]}));
    }}]});
  const m={exports:{}};
  vm.runInThisContext('(function(require,module,exports){'+out.outputFiles[0].text+'\n})')(require,m,m.exports);
  return m.exports;
}
const read = async path => (await handler('src/app/api/'+path+'/route.ts')).GET;
const url = 'https://example.test/?slug=fixture';
for (const path of ['whiteboard/blog-posts','teacher/courseware/mdx-posts','whiteboard/courseware-mdx']) {
  const get = await read(path);
  if (path === 'teacher/courseware/mdx-posts') {
    assert.equal((await get(new NextRequest(url))).status, 403);
    admin = true;
  }
  for (const [premium, eligible] of [[true,false],[true,true],[false,false]]) {
    member=eligible; post.premium=premium;
    const r = await get(new NextRequest(url));
    assert.equal((await r.text()).includes(secret), !premium || eligible, path);
    assert.match(r.headers.get('cache-control') || '',/private, no-store/);
  }
  admin = false;
}
const gen = (await handler('src/app/api/teacher/courseware/generate/route.ts')).POST;
member=false;post.premium=true;
assert.equal((await gen(new NextRequest(url,{method:'POST',body:JSON.stringify({slug:post.slug})}))).status,403);
const chat = (await handler('src/app/api/blog/chat/route.ts')).POST;
const context = (await handler('src/app/api/whiteboard/article-context/route.ts')).POST;
process.env.DEEPSEEK_API_KEY='fixture-only';
for (const [premium,eligible,anonymous] of [[true,false,true],[true,false,false],[true,true,false],[false,false,false]]) {
  post.premium=premium; member=eligible; guest=anonymous;
  const req = data => new NextRequest(url,{method:'POST',headers:{origin:'https://example.test','content-type':'application/json'},body:JSON.stringify(data)});
  const before=bodyReads;
  const a=await chat(req({slug:post.slug,question:'问题'}));
  assert.equal(a.status,anonymous ? 401 : !eligible ? 403 : 200);
  const b=await context(req({items:[{id:'shape:fixture',url:'/blog/fixture'}]}));
  assert.equal((await b.text()).includes(secret),!premium || eligible);
  assert.equal(bodyReads-before, Number(eligible) + Number(!premium || eligible),
    'public article context remains readable; AI only runs for members');
}
// The public search index is built once per module, independently of login.
for (const premium of [true,false]) {
  post.premium=premium;
  const res=await (await read('search'))(new Request(url));
  const body=await res.text();
  assert.ok(body.includes(post.description));
  assert.equal(body.includes(secret),!premium);
}
console.log('PASS paid-blog API: anonymous/free/member, whiteboard, teacher, no shared fulltext, public search.');
