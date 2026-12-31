process.env.DATABASE_URL = 'postgresql://127.0.0.1:1/fixture';
require('../tests/register-server-only.cjs');
require('tsx/cjs');
require.extensions['.css']=()=>{}; // Node SSR fixture: only inspect generated markup.
const assert = require('node:assert/strict');
const Module = require('node:module');
let doc = { items: [], version: 0, tags: [] };
const db = {
  transaction: (fn) => fn(db),
  execute: async (q) => {
    const parts = q.queryChunks;
    const data = parts.find(
      (p) => typeof p === 'string' && p.startsWith('{"items"')
    );
    if (data) doc = JSON.parse(data);
    return [{ id: 1, doc: structuredClone(doc) }];
  },
};
const orig = Module._load;
Module._load = function (name, ...args) {
  return name === '@/db'
    ? { getDb: async () => db }
    : orig.call(this, name, ...args);
};
const { POST } = require('../src/app/api/admin/mcp/route.ts');
const { mutate } = require('../src/lib/cms.ts');
const { serviceByCode } = require('../src/lib/article-search.ts');
const { articleId } = require('../src/lib/article-id.ts');
const base = 'http://localhost';
const token = (process.env.CMS_MCP_TOKEN = crypto.randomUUID());
async function call(name, args, auth = token) {
  const res = await POST(
    new Request(base, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + auth },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'cms_' + name, arguments: args },
      }),
    })
  );
  if (res.status !== 200) return res.status;
  const { result } = await res.json();
  return result.isError ? 'error' : JSON.parse(result.content[0].text);
}
(async () => {
  const { handleOneWorkMcpMessage } = require('../src/lib/onework-mcp.ts');
  const member = (query, active = true, direct=false) =>
    handleOneWorkMcpMessage(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: direct?{name:'onework_design_d002',arguments:query}:{ name: 'onework_find_topic', arguments: { query } },
      },
      {
        userId: 'fixture',
        scopes: new Set(['onework:resolve', 'onework:knowledge']),
        expiresAt: new Date(Date.now() + 60000),
      },
      {
        isQuoteMember: async () => active,
        getAccountAccess: async () => ({
          entitlements: active ? [{ status: 'active' }] : [],
        }),
      }
    );
  const a = {
    palette: ['#112233','#445566','#778899'],
    originals: [{ label: '海报01', url: 'https://example.com/demo.png' },{label:'PPT01',url:'https://example.com/ppt.png'}],
    version: 1,
    kind: 'article',
    title: 'D003 · 春日市集',
    templateRules:{海报01:{layout:'海报独享'},PPT01:{layout:'幻灯片独享'}},
    body: '市集活动原稿',
    usage: '按内容设计海报',
    mcp: true,
  };
  assert.equal(await call('list', {}, 'bad'), 401);
  for (const bad of [
    { title: '市集' },
    { title: 'D80 系统保留' },
    { title: 'D01 重号' },
    { title: 'D02 重号' },
    { title: 'D003' },
    { body: ' ' },
    { usage: '' },
    { palette:['#112233'] },
    { palette:[], originals:[] },
    { originals:[...a.originals,...a.originals] },
    { title: 'D002 · 重号' },
  ])
    assert.equal(await call('create_draft', { ...a, ...bad }), 'error');
  const server = require('node:http').createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const r = await POST(
      new Request(base, {
        method: 'POST',
        headers: req.headers,
        body: Buffer.concat(chunks),
      })
    );
    res.writeHead(r.status);
    res.end(await r.text());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const cli = (action, data) =>
      new Promise((resolve, reject) => {
        const child = require('node:child_process').execFile(
          'python3',
          [process.env.ARTICLE_TEST_CLI || '../../tools/article-service/cms.py', action],
          {
            env: {
              ...process.env,
              CMS_ADMIN_URL:
                'http://127.0.0.1:' + server.address().port + '/api/admin/mcp',
            },
          },
          (err, out) => (err ? reject(err) : resolve(JSON.parse(out)))
        );
        child.stdin.end(JSON.stringify(data));
      });
    assert.equal((await cli('list', {})).version, 1);
    const row = await cli('create', { ...a, title: 'D004 · 测试' });
    await cli('update', { id: row.id, version: row.version, body: '第二稿' });
    assert.equal((await cli('get', { id: row.id })).entry.body, '第二稿');
    doc.items=doc.items.filter(i=>i.id==='d002');
    doc.version=1;
  } finally {
    server.close();
  }
  const { id, version } = await call('create_draft', a);
  assert.equal(version, 2);
  assert.equal(await call('create_draft', { ...a, version }), 'error');
  assert.equal(await serviceByCode('D003', base), undefined);
  assert.equal(
    (await call('update_draft', { id, version, body: '新版',templateRules:{海报01:{layout:'新海报独享'}} })).version,
    3
  );
  assert.equal(
    await call('update_draft', { id, version, body: '旧版' }),
    'error'
  );
  assert.equal((await call('get', { id })).entry.body, '新版');
  await mutate({ action: 'toggle', version: 3, id, live: true });
  // Only the exact-code branch is tested. Exclude the unrelated static MDX index.
  const load = Module._load;
  Module._load = function (name, ...args) {
    if (
      [
        '@/lib/source',
        '@/lib/docs/i18n',
        '@orama/tokenizers/mandarin',
        'fumadocs-core/search/server',
      ].includes(name)
    )
      return {};
    return load.call(this, name, ...args);
  };
  const { GET } = require('../src/app/api/search/route.ts');
  const search = async (query) =>
    (
      await GET(
        new Request(base + '/api/search?query=' + encodeURIComponent(query))
      )
    ).json();
  assert.equal((await search('D003'))[0].content,a.title.replace('D003','D03'));
  assert.deepEqual(await search('D0030'), []);
  assert.deepEqual(await search('D03'),await search('D003'));
  assert.match(JSON.stringify(await member('D03 海报01')),/demo.png/);
  assert.match(JSON.stringify(await member('D003 海报01')), /demo.png/);
  assert.match(JSON.stringify(await member('D003 海报01')), /新海报独享/);
  assert.doesNotMatch(JSON.stringify(await member('D003 海报01')), /幻灯片独享/);
  assert.match(JSON.stringify(await member('D003 PPT01')), /幻灯片独享/);
  assert.doesNotMatch(JSON.stringify(await member('D003 仅色卡')), /独享/);
  assert.doesNotMatch(JSON.stringify(await member('D003 海报一号')), /ppt.png/);
  assert.deepEqual((await serviceByCode('D003',base,'D003 海报99')).originals,[]);
  assert.deepEqual((await serviceByCode('D003',base,'D003')).originals,[]);
  assert.deepEqual((await serviceByCode('D003',base,'D003 仅色卡')).choices,[]);
  assert.doesNotMatch(JSON.stringify(await member('D003 D004')), /demo.png|新版/);
  assert.doesNotMatch(
    JSON.stringify(await member('D003 只要色号')),
    /demo.png/
  );
  assert.match(JSON.stringify(await member('D003 只要色号')), /112233/);
  assert.match(JSON.stringify(await member('调用D003')), /新版/);
  assert.doesNotMatch(JSON.stringify(await member('D003', false)), /新版/);
  assert.match(
    JSON.stringify(await member('D003', false)),
    /MEMBERSHIP_REQUIRED/
  );
  assert.equal(
    (await serviceByCode(articleId('调用ｄ００３'), base)).body,
    '新版'
  );
  assert.equal(await serviceByCode(articleId('D0030'), base), undefined);
  assert.equal(
    await call('update_draft', { id, version: 4, body: '改线上' }),
    'error'
  );
  await mutate({ action: 'toggle', version: 4, id, live: false });
  assert.equal(await serviceByCode('D003', base), undefined);
  assert.doesNotMatch(JSON.stringify(await member('D003')), /新版/);
  assert.deepEqual(await search('D003'), []);
  const saved=await call('update_draft',{id,version:5,mcp:false});
  await mutate({action:'toggle',version:saved.version,id,live:true});
  assert.equal(await serviceByCode('D003',base),undefined);
  assert.equal((await search('D003'))[0].content,a.title.replace('D003','D03'));
  const site=await call('create_draft',{kind:'site',version:7,title:'测试站',url:'https://example.org/'});
  await mutate({action:'toggle',version:site.version,id:site.id,live:true});
  const linked=await call('create_draft',{...a,templateRules:{},version:9,title:'D005 · 网站',links:[site.id],palette:[],originals:[]});
  await mutate({action:'toggle',version:linked.version,id:linked.id,live:true});
  assert.equal((await serviceByCode('D005',base)).resources[1].url,'https://example.org/');
  await mutate({action:'toggle',version:11,id:site.id,live:false});
  assert.equal(await serviceByCode('D005',base),undefined);
  const {migrateD002}=require('../src/lib/d002-cms.ts');
  const legacy=structuredClone(doc);
  const old=legacy.items.find(i=>i.id==='d002');
  delete old.templateRules;
  old.live=false;old.body='保留旧文';
  assert.ok(migrateD002(legacy));
  assert.equal(old.live,false);
  assert.equal(old.body,'保留旧文');
  assert.equal(Object.keys(old.templateRules).length,3);
  assert.equal(migrateD002(legacy),false);
  assert.equal(doc.items.filter(i=>i.id==='d002').length,1);
  assert.equal((await search('D002'))[0].url,'/blog/read/d002');
  const edit=async patch=>mutate({action:'save',version:doc.version,id:'d002',entry:{...doc.items.find(i=>i.id==='d002'),...patch}});
  await edit({title:'D002 新标题',body:'新版正文',usage:'新版规则',palette:['#123456','#345678','#567890']});
  assert.equal(migrateD002(doc),false);
  assert.equal((await search('D002'))[0].content,'D02 新标题');
  global.React=require('react');
  const page=require('../src/app/[locale]/(marketing)/blog/read/[id]/page.tsx').default;
  const render=async()=>require('react-dom/server').renderToStaticMarkup(await page({params:Promise.resolve({id:'d002'})}));
  const html=await render();
  const rules=structuredClone(doc.items.find(i=>i.id==='d002').templateRules);
  rules.海报01.layout='专属测试构图';
  await edit({templateRules:rules});
  assert.equal(await render(),html);
  for(const r of [await member('配色002 海报01'),await member({templateId:'D002-01'},true,true)]){
    assert.match(JSON.stringify(r),/专属测试构图/);
    assert.doesNotMatch(JSON.stringify(r),/左四成|刊头/);
  }
  for(const query of ['配色002 PPT01','配色002 封面01','D002 只用配色','打开002'])
    assert.doesNotMatch(JSON.stringify(await member(query)),/专属测试构图/);
  for(const value of ['D02 新标题','新版正文','#123456','poster.png','slide.png','portrait.png','放大预览'])assert.ok(html.includes(value),value);
  assert.match(require('node:fs').readFileSync('public/d002/index.html','utf8'),/url=\/blog\/read\/d002/);
  assert.match(JSON.stringify(await member('配色002')),/新版正文/);
  assert.match(JSON.stringify(await member({format:'palette'},true,true)),/123456/);
  assert.match(JSON.stringify(await member({templateId:'海报01'},true,true)),/新版规则/);
  assert.match(JSON.stringify(await member({},false,true)),/MEMBERSHIP_REQUIRED/);
  await edit({mcp:false});
  assert.match(JSON.stringify(await member({},true,true)),/unavailable/);
  assert.deepEqual((await member('打开002')).response.result.structuredContent.results,[]);
  assert.equal((await search('D002')).length,1);
  await edit({mcp:true});
  await mutate({action:'toggle',version:doc.version,id:'d002',live:false});
  assert.equal(migrateD002(doc),false);
  assert.deepEqual(await search('D002'),[]);
  await assert.rejects(render,/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
  assert.match(JSON.stringify(await member({},true,true)),/unavailable/);
  assert.deepEqual((await member('D002')).response.result.structuredContent.results,[]);
  console.log('PASS article service + admin MCP (memory only)');
})();
