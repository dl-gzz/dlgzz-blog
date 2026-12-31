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
  select: db.select.bind(db),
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

const { catalog, mutate } = require('../src/lib/cms.ts');
const { POST } = require('../src/app/api/admin/content/route.ts');
const {
  available,
  publishedSkill,
  serveXiao,
  issueXiao,
  skill,
} = require('../src/lib/xiaozhao.ts');
const { serviceByCode } = require('../src/lib/article-search.ts');
const seed = require('../skill-releases/onework-xiaozhao/article.json');
const { handleOneWorkMcpMessage } = require('../src/lib/onework-mcp.ts');
const dependencies = {
  isQuoteMember: async () => true,
  resolveCapability: require('../src/lib/onework-dispatcher.ts').resolveDispatch,
};
process.env.BETTER_AUTH_SECRET = crypto.randomUUID();
async function run() {
  // Empty, isolated registry: exercise the real fallback, not a canned match.
  const migration=require('node:fs').readFileSync(require.resolve('../src/db/migrations/0017_onework_semantic_layer.sql'),'utf8');
  for (const table of ['onework_capability','worker_skill_capability']) {
    const ddl=migration.split('--> statement-breakpoint').find(s=>s.includes('CREATE TABLE IF NOT EXISTS "'+table+'" ('));
    assert(ddl);
    await pg.exec(ddl);
  }
  await pg.exec(
    `create schema onework_private;create table onework_private.cms (id int primary key, doc jsonb not null);insert into onework_private.cms values (1,'{"items":[],"tags":[],"version":0}')`
  );
  const initial = await catalog();
  const archive = new File(
    [require('fs').readFileSync(process.env.XIAOZHAO_PRIVATE_ZIP)],
    'test.zip'
  );
  const op = {
    action: 'importSkill',
    title: seed.title,
    version: initial.version,
  };
  const form = new FormData();
  form.set('op', JSON.stringify(op));
  form.set('image', archive);
  const post = () =>
    POST(
      new Request('http://localhost/api/admin/content', {
        method: 'POST',
        headers: { origin: 'http://localhost', host: 'localhost' },
        body: form,
      })
    );
  assert.equal((await post()).status, 403);
  admin = true;
  await assert.rejects(
    mutate(op, new File([new Uint8Array(archive.size)], 'wrong.zip'))
  );
  const res = await post();
  if (!res.ok) await require('../src/lib/cms-resources.ts').adminCatalog();
  assert.equal(res.status, 200);
  const data = await catalog();
  const item = data.items[0];
  assert.equal(item.title, seed.title);
  await assert.rejects(mutate({ ...op, version: data.version }, archive));
  assert.equal(await available([]), true);
  const exp = new Date(Date.now() + 60000);
  const permit = issueXiao(exp);
  const request = new Request(permit.downloadUrl, {
    headers: permit.downloadHeaders,
  });
  assert.equal((await serveXiao(request)).status, 200);
  const updated = await mutate({
    action: 'save',
    version: data.version,
    id: item.id,
    entry: { ...item, summary: '改后摘要' },
  });
  assert.equal((await publishedSkill()).description, '改后摘要');
  const call = async (name, args) => {
    const reply = await handleOneWorkMcpMessage(
      {
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 1,
        params: { name, arguments: args },
      },
      {
        userId: 'test',
        scopes: new Set(['onework:resolve', 'onework:knowledge']),
        expiresAt: exp,
      },
      dependencies
    );
    return reply.response.result.structuredContent;
  };
  const numbered=await call('onework_find_topic',{query:'D004'});
  const goal='我做服装批发，想把客户的问题拍成短视频';
  assert.equal((await call('onework_find_topic',{query:goal})).results[0].skillId,skill.id);
  for (const [context,action] of [[{},'check_local'],[{installedSkillIds:[skill.id]},'invoke_local'],[{missingSkillIds:[skill.id]},'ask_confirmation']]){
    const resolve=async goal=>(await call('onework_resolve_capability',{goal,context,executionRequested:true})).resolution;
    const hit=await resolve(goal);
    assert.equal(hit.action,action);
    assert.equal(hit.skillId,skill.id);
    for(const input of ['明天天气如何','客户的问题怎么处理','我想拍成短视频吗','不想把客户的问题拍成短视频','我做服装批发，客户问多少钱']){
      const miss=await resolve(input);
      assert.equal(miss.intent,'unresolved');
      assert.deepEqual(miss.capabilities,[]);
      assert.equal(miss.requiresConfirmation,false);
    }
  }
  assert.equal(numbered.results[0].skillId,skill.id);
  for(const goal of ['D04','D004','小招','业务内容采访起稿助手','我不知道今天拍什么',skill.id]){
    const hit=(await call('onework_find_topic',{query:goal})).results[0];
    assert.equal(hit.id,'D04');
    assert.equal(hit.skillId,skill.id);
    assert.equal(hit.action,'check_local');
    assert.doesNotMatch(JSON.stringify(hit),/D002|配色|色卡|选款/);
    for(const [field,action] of [['installedSkillIds','invoke_local'],['missingSkillIds','ask_confirmation']]){
      const {resolution:r}=await call('onework_resolve_capability',{goal,kind:'skill',skillId:skill.id,context:{[field]:[skill.id]}});
      assert.equal(r.action,action);
      assert.doesNotMatch(JSON.stringify(r),/D002|配色|色卡|选款|downloadHeaders/);
    }
  }
  assert.deepEqual((await call('onework_find_topic',{query:'D999 小招'})).results,[]);
  assert.equal((await call('onework_resolve_capability',{goal:'D004'})).resolution.action,'check_local');
  assert.equal((await call('onework_find_topic',{query:'今天不知道拍什么'})).results[0].description,'改后摘要');
  assert.equal(
    (await call('onework_find_topic', { query: skill.prompt })).description,
    '改后摘要'
  );
  assert.equal(
    (await call('onework_get_skill_install', { skillId: skill.id }))
      .description,
    '改后摘要'
  );
  assert.equal(
    (await serviceByCode('D004', 'https://example.com')).title,
    item.title
  );
  await assert.rejects(
    mutate({
      action: 'toggle',
      id: item.id,
      live: false,
      version: data.version,
    })
  );
  const off = await mutate({
    action: 'save',
    version: updated.version,
    id: item.id,
    entry: { ...item, mcp: false },
  });
  assert.equal(await available([], false), true);
  assert.deepEqual((await call('onework_find_topic',{query:'帮我找选题'})).results,[]);
  assert.equal((await call('onework_resolve_capability',{goal:'D04'})).unavailable,true);
  assert.equal((await serveXiao(request)).status, 404);
  assert.equal(
    (await call('onework_find_topic', { query: skill.prompt })).code,
    'INSTALL_UNAVAILABLE'
  );
  const hidden = await mutate({
    action: 'toggle',
    id: item.id,
    live: false,
    version: off.version,
  });
  assert.equal(await publishedSkill(), undefined);
  assert.equal((await call('onework_resolve_capability',{goal:'D04'})).unavailable,true);
  assert.deepEqual((await call('onework_find_topic',{query:'小招'})).results,[]);
  await assert.rejects(mutate({ ...op, version: hidden.version }, archive));
  assert.deepEqual(hidden.items.slice(1), initial.items);
  console.log('isolated CMS + real archive + both MCP routes OK');
}
run()
  .catch((e) => {
    console.error(e.message, e.stack.split('\n').slice(-3));
    process.exitCode = 1;
  })
  .finally(() => pg.close());
