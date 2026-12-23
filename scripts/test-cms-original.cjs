process.env.DATABASE_URL = 'postgresql://127.0.0.1:1/fixture';
require('../tests/register-server-only.cjs');
require('tsx/cjs');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { PGlite } = require(
  require.resolve('@electric-sql/pglite', {
    paths: [process.env.MEMBERSHIP_TEST_DEPS || process.cwd()],
  })
);
const pg = new PGlite();
const adapt = (db) => ({
  execute: async (q) => (await db.execute(q)).rows,
  transaction: (fn) => db.transaction((tx) => fn(adapt(tx))),
});
const db = adapt(require('drizzle-orm/pglite').drizzle(pg));
let admin = false;
const orig = Module._load;
Module._load = function (name, ...args) {
  if (name === '@/lib/cms-auth') return { cmsAdmin: async () => admin };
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
  await pg.exec(
    'create schema onework_private;create table onework_private.cms (id int primary key, doc jsonb not null);insert into onework_private.cms values (1,\'{"items":[],"tags":[],"version":0}\')'
  );
  const { catalog } = require('../src/lib/cms.ts');
  const { POST: save } = require('../src/app/api/admin/content/route.ts');
  const { GET: asset } = require('../src/app/api/cms-original/[id]/route.ts');
  const read = (url) =>
    asset(null, { params: Promise.resolve({ id: url.split('/').pop() }) });
  const post = async (op) => {
    const body = new FormData();
    body.set('op', JSON.stringify(op));
    return save(
      new Request(base, {
        method: 'POST',
        headers: { origin: base, host: 'localhost' },
        body,
      })
    );
  };
  const { handleOneWorkMcpMessage } = require('../src/lib/onework-mcp.ts');
  const member = (query, active = true, direct = false) =>
    handleOneWorkMcpMessage(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: direct==='resolve'
          ? {name:'onework_resolve_capability',arguments:{goal:query}}
          : direct
          ? { name: 'onework_design_d002', arguments: query }
          : { name: 'onework_find_topic', arguments: { query } },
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

  const file = 'src/lib/d002-images/poster.jpg';
  const image =
    'data:image/jpeg;base64,' + require('fs').readFileSync(file, 'base64');
  let c = await catalog(),
    entry = c.items[0];
  const rule = {
    layout: '斜向构图咖啡豆',
    colors: '黄字',
    name: '同名',
    output: '800×800',
  };
  for (const label of [
    '海报02',
    '电商主图01',
    '电商主图02',
    '电商主图12',
    '电商详情页01',
    '小红书封面01',
    '茶席桌旗01',
  ]) {
    entry.originals.push({
      label,
      url:
        label === '电商主图01'
          ? image
          : 'https://example.org/' + encodeURIComponent(label) + '.png',
    });
    entry.templateRules[label] = { ...rule, layout: label + rule.layout };
  }
  const op = { action: 'save', id: 'd002', version: c.version, entry };
  assert.equal((await post(op)).status, 403);
  admin = true;
  assert.equal((await post(op)).status, 200);
  assert.equal((await post(op)).status, 400);
  c = await catalog();
  entry = c.items[0];
  const url = entry.originals.find((o) => o.label === '电商主图01').url;
  const bytes = Buffer.from(await (await read(url)).arrayBuffer());
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  const prompt = '用 D002 配色，参考电商主图01，帮我设计一张咖啡豆商品主图。';
  for(const [text,expected] of [
    ['用 D002 做电商主图一张',{format:'电商主图'}],
    ['用 D002 做海报一张',{format:'poster'}],
    ['配色002海报1张',{format:'poster'}],
    ['用D002的电商主图零二',{templateId:'电商主图02'}],
    ['配色002海报零一',{templateId:'海报01'}],
    ['用D002的色卡，参考电商主图01做一款咖啡豆主图',{templateId:'电商主图01'}],
    ['D002 电商主图十二号',{templateId:'电商主图12'}],
    ['D002 电商主图十几张',{format:'电商主图'}],
    ['D002 海报十几号',{format:'poster'}],
    ['D002 电商主图01，只用配色',{format:'palette'}],
    ['D002 电商主图02，只用D002的配色',{format:'palette'}],
    ['D002 海报零一，自由排版',{format:'palette'}],
  ]){
    const route=(await member(text,true,'resolve')).response.result.structuredContent.resolution;
    assert.deepEqual(route.capabilities[0].arguments,expected,text);
    const direct=(await member(expected,true,true)).response.result;
    const topic=(await member(text)).response.result;
    assert.deepEqual(topic.structuredContent.results[0],direct.structuredContent,text);
    assert.equal(topic.content.length,direct.content.length,text);
    if(expected.templateId)assert.equal(direct.structuredContent.templateId,expected.templateId,text);
    else {
      assert.equal(direct.content.length,1,text);
      assert.equal(direct.structuredContent.needsSelection,expected.format==='palette'?undefined:true,text);
    }
  }
  for (const x of [
    await member(prompt),
    await member({ templateId: '电商主图零一' }, true, true),
    await member({ templateId: '电商主图01' }, true, true),
  ]) {
    const result = x.response.result;
    const item =
      result.structuredContent.results?.[0] ?? result.structuredContent;
    assert.equal(item.design.layout, '电商主图01' + rule.layout);
    assert.equal(item.templateId, '电商主图01');
    assert.equal(result.content.length, 2);
    assert.equal(result.content[1].data, bytes.toString('base64'));
  }
  for (const label of [
    '海报02',
    '小红书封面01',
    '电商详情页01',
    '茶席桌旗01',
  ]) {
    const x = (await member('D002 ' + label)).response.result;
    assert.equal(
      x.structuredContent.results[0].design.layout,
      label + rule.layout
    );
    assert.equal(x.content.length, 1);
  }
  for (const text of [
    'D002 海报',
    'D002 海报99',
    'D002 海报01 海报02',
    'D002 只用配色',
  ]) {
    const x = (await member(text)).response.result;
    assert.equal(x.content.length, 1);
    assert.ok(!x.structuredContent.results[0].design);
  }
  assert.match(
    JSON.stringify(await member(prompt, false)),
    /MEMBERSHIP_REQUIRED/
  );
  global.React = require('react');
  const page =
    require('../src/app/[locale]/(marketing)/blog/read/[id]/page.tsx').default;
  const html = require('react-dom/server').renderToStaticMarkup(
    await page({ params: Promise.resolve({ id: 'd002' }) })
  );
  assert.ok(html.includes(url) && !html.includes(rule.layout));
  assert.equal(
    await call('update_draft', {
      id: 'd002',
      version: c.version,
      body: 'test',
    }),
    'error'
  );
  assert.equal(await call('list', {}, 'invalid'), 401);
  if (process.env.CMS_BROWSER_DEPS)
    await require('./test-cms-gallery.cjs')({
      catalog,
      post,
      read,
      file,
      member,
    });
  const d = {
    version: (await catalog()).version,
    title: 'D003 测试',
    kind: 'article',
    body: '演示',
    usage: '说明',
    mcp: true,
    palette: entry.palette,
    originals: [{ label: '茶席桌旗01', url: image, pages:[image] }],
    templateRules: { 茶席桌旗01: rule },
  };
  assert.equal(
    await call('create_draft', {
      ...d,
      originals: [{ label: '茶席桌旗01', url: 'data:image/jpeg;base64,SGk=' }],
    }),
    'error'
  );
  const draft = await call('create_draft', d);
  assert.ok(draft.id);
  const draftURL = (await catalog()).items[0].originals[0].url;
  assert.equal((await read(draftURL)).status, 404);
  const pageURL=(await catalog()).items[0].originals[0].pages[0];
  assert.equal((await read(pageURL)).status,404);
  const update = await call('update_draft', {
    ...draft,
    templateRules: { 茶席桌旗01: { layout: '新布局' } },
  });
  assert.ok(update.version);
  await mutate({
    action: 'toggle',
    id: draft.id,
    version: update.version,
    live: true,
  });
  const x = (await member('D003 茶席桌旗01')).response.result;
  assert.equal(x.structuredContent.results[0].design.layout, '新布局');
  assert.equal(x.content[1].data, bytes.toString('base64'));
  assert.equal(x.content.length,3);
  assert.equal(x.content[2].data,bytes.toString('base64'));
  assert.equal((await read(pageURL)).status,200);
  assert.equal((await member('D003 只用配色')).response.result.content.length,1);
  await mutate({action:'toggle',id:draft.id,version:(await catalog()).version,live:false});
  assert.equal((await read(pageURL)).status,404);
  await mutate({
    action: 'toggle',
    id: 'd002',
    version: (await catalog()).version,
    live: false,
  });
  assert.equal((await read(url)).status, 404);
  assert.deepEqual(
    (await member(prompt)).response.result.structuredContent.results,
    []
  );
  console.log('PASS isolated PGlite CMS + gallery + member + admin MCP');
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pg.close());
