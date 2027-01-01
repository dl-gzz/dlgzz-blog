process.env.DATABASE_URL = 'postgresql://127.0.0.1:1/fixture';
require('../tests/register-server-only.cjs');
require('tsx/cjs');
const assert = require('node:assert/strict');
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
const Module = require('node:module'),
  load = Module._load;
const quote = {
  slugs: ['quote-local'],
  data: { title: 'D001 · 报价', published: true },
};
Module._load = function (name, ...args) {
  if (name === '@/lib/cms-auth') return { cmsAdmin: async () => false };
  if (name === '@/db') return { getDb: async () => db };
  if (name === '@/lib/source')
    return {
      blogSource: {
        getPages: () => [quote],
        getPage: ([slug]) => (slug === 'quote-local' ? quote : null),
      },
    };
  if (name === '@/lib/premium-access')
    return { userHasPaidBlogAccess: async (id) => id === 'paid' };
  return load.call(this, name, ...args);
};
const { catalog, mutate } = require('../src/lib/cms.ts');
const {
  getMiniappBlogPosts: list,
  getMiniappBlogDetail: detail,
} = require('../src/lib/mp-blog.ts');
const {
  GET: palette,
} = require('../src/app/api/mp/posts/[slug]/palette/route.ts');
const { byCode } = require('../src/lib/article-search.ts');
async function run() {
  await pg.exec(
    `create schema onework_private; create table onework_private.cms(id int primary key,doc jsonb not null);insert into onework_private.cms values(1,'{"version":0,"tags":["AI实战"],"items":[]}')`
  );
  const originalSnapshot=await catalog();
  const {rows,plan,migrate}=require('./article-groups-plan.cjs');
  const base={version:0,tags:[],items:rows.map(([id])=>({id,kind:'article',live:true,tags:[],title:id,summary:'',body:'原文',links:[],url:''}))};
  const grouped=plan(base,0);
  const backup=require('fs').mkdtempSync(require('os').tmpdir()+'/group-restore-')+'/before.json';
  await pg.query('update onework_private.cms set doc=$1',[JSON.stringify(base)]);
  assert.equal(await migrate(db,0,backup),1);
  assert.equal(await migrate(db,1,backup),1);
  await assert.rejects(migrate(db,0,backup,true),/stale/);
  assert.equal(await migrate(db,1,backup,true),2);
  assert.deepEqual((await catalog()).items,base.items);
  console.log('PASS isolated restore',backup);
  const {seedGroups}=require('../src/lib/group-seed.cjs');
  const runSeed=()=>db.transaction(async tx=>seedGroups(tx,(await tx.execute(require('drizzle-orm').sql`select doc from onework_private.cms where id=1 for update`))[0].doc));
  assert.equal(await runSeed(),true);
  assert.equal(await runSeed(),false);
  assert.deepEqual((await pg.query('select snapshot from onework_private.article_groups_backup')).rows[0].snapshot.items,base.items);
  console.log('PASS private transactional backup and one-shot seed');
  assert.equal(plan(grouped,1),grouped);
  assert.throws(()=>plan(grouped,0),/stale/);
  assert.deepEqual(['AI','独特品味','独家技艺','独立项目','独白'].map(k=>grouped.items.filter(a=>a.grouping.section===k).length),[19,3,0,1,0]);
  assert(grouped.items.every(a=>a.body==='原文'));
  await pg.query('update onework_private.cms set doc=$1',[JSON.stringify(grouped)]);
  assert.equal((await list('zh',undefined,undefined,'安装教程')).length,1);
  assert.equal((await detail('zh','d002')).grouping.series,'配色');
  await pg.query('update onework_private.cms set doc=$1',[JSON.stringify(originalSnapshot)]);
  console.log('PASS 23 groups, version, replay, detail, search');
  const change = async (op) =>
    mutate({ version: (await catalog()).version, ...op });
  const find = (q) => list('zh', undefined, undefined, q);
  const {publishNote: publish}=require('../src/lib/content-publisher.ts');
  const {originalData}=require('../src/lib/cms-original.ts');
  const png=await require('sharp')({create:{width:80,height:50,channels:3,background:'#0066cc'}}).png().toBuffer();
  const draft={action:'create',origin:crypto.randomUUID(),text:{title:'D736401 春天',summary:'示例',body:'第一行\n\n![测试](upload:0)'},images:['data:image/png;base64,'+png.toString('base64')],cover:0,tags:['AI实战','配图'],mcp:true};
  const first=await publish(draft);
  assert.equal(first.status,'draft');
  assert.deepEqual(await publish(draft),first);
  assert.equal(await detail('zh',first.id),null);
  const path=Object.values((await catalog()).items.find(x=>x.id===first.id).inlineImages)[0];
  assert(!await originalData(path));
  const act=(record,action)=>({action,key:record.id,revision:record.revision});
  const live=await publish(act(first,'publish'));
  assert(await originalData(path));
  assert(await originalData(path,true));
  assert((await detail('zh',first.id)).contentBlocks.some(b=>b.type==='image'&&b.url===path));
  assert((await detail('zh',first.id)).image.startsWith('/api/cms-cover/'));
  const {origin,...rest}=draft;
  const updateDraft={...rest,grouping:{section:'独白',series:'手记'},...act(live,'update'),text:{...rest.text,body:rest.text.body+'\n\n秋天'}};
  const second=await publish(updateDraft);
  await assert.rejects(publish({...updateDraft,text:{...rest.text,title:'D736401 陈旧'}}),/stale/);
  assert((await byCode('D736401',true)).body.includes('秋天'));
  const {directoryTopics}=require('../src/lib/directory-tools.ts');
  assert.equal((await directoryTopics('手记','https://example.org'))[0].id,first.id);
  assert.equal((await detail('zh',first.id)).grouping.series,'手记');
  assert.equal((await publish({action:'bind',key:first.id})).grouping.series,'手记');
  assert.equal((await catalog()).items.find(a=>a.id===first.id).grouping.series,'手记');
  const off=await publish({...updateDraft,...act(second,'update'),mcp:false});
  assert(!await byCode('D736401',true));
  assert(await detail('zh',off.id));
  assert(!await originalData(path,true));
  const down=await publish(act(off,'withdraw'));
  assert(!await originalData(path));
  assert(!await detail('zh',off.id));
  await assert.rejects(publish(act(down,'publish')),/unavailable/);
  await assert.rejects(publish({...draft,origin:crypto.randomUUID(),text:{...draft.text,body:'%%私密%%'}}),/invalid/);
  console.log('PASS: panel create duplicate publish inline cover version mcp disable withdrawal privacy');
  const { syncArticle } = require('../src/lib/obsidian-article.ts');
  const route = require('../src/app/api/admin/obsidian/route.ts');
  assert.equal(
    (
      await route.POST(
        new Request('https://www.dlgzz.com/api/admin/obsidian', {
          method: 'POST',
          headers: {
            origin: 'https://www.dlgzz.com',
            'content-type': 'application/json',
          },
        })
      )
    ).status,
    403
  );
  const html = await (await route.GET()).text();
  new Function(html.split('<script>')[1].split('</script>')[0]);
  const pull = (key) => syncArticle({ action: 'pull', key });
  const update = (r, changes) =>
    syncArticle({
      action: 'sync',
      key: r.id,
      revision: r.revision,
      text: { ...r.text, ...changes },
    });
  const before = await pull('D02');
  assert(!JSON.stringify(before).includes('templateRules'));
  const rules = (await byCode('D02', true)).templateRules;
  const updated = await update(before, { body: '同步后的配色示例' });
  const version = (await catalog()).version;
  assert.deepEqual(await update(before, { body: '同步后的配色示例' }), updated);
  assert.equal((await catalog()).version, version);
  await assert.rejects(update(before, { body: '过时版本' }), /stale/);
  await assert.rejects(update(updated, { title: 'D03 重号' }), /invalid/);
  assert.deepEqual((await byCode('D002', true)).templateRules, rules);
  for (const key of ['D002', 'D02']) {
    assert.equal(
      (
        await require('../src/lib/article-search.ts').serviceByCode(
          key,
          'https://www.dlgzz.com'
        )
      ).body,
      updated.text.body
    );
    assert((await detail('zh', key)).copyContent.includes(updated.text.body));
  }
  const entry = {
    kind: 'article',
    title: '普通同步',
    body: '正文测试',
    summary: '摘要',
    url: '',
    links: [],
    tags: ['AI实战'],
    usage: 'PRIVATE',
    mcp: false,
  };
  for (const title of ['D003 配色', 'D004 小招', entry.title]) {
    const row = { ...entry, title };
    const { id } = (await change({ action: 'save', entry: row })).items.find(
      (a) => a.title === title
    );
    assert.equal(await detail('zh', id), null);
    await assert.rejects(pull(id), /unavailable/);
    await change({ action: 'toggle', id, live: true });
    assert.equal((await find(title)).length, 1);
    assert(!JSON.stringify(await detail('zh', id)).includes('PRIVATE'));
    if (title === entry.title) {
      await assert.rejects(
        mutate({ action: 'toggle', id, version: 0, live: false }),
        /stale/
      );
      await change({
        action: 'save',
        id,
        entry: { ...row, title: '新版同步', body: '更新正文' },
      });
      assert.equal((await find(title)).length, 0);
      assert.equal((await find('更新正文'))[0].column, 'ai-practice');
      assert.equal((await detail('zh', id)).contentParagraphs[0], '更新正文');
      await change({ action: 'toggle', id, live: false });
      assert.equal(await detail('zh', id), null);
      assert.equal((await find('新版同步')).length, 0);
    }
  }
  assert.equal(await byCode('D004', true), undefined);
  for (const n of [1, 2, 3, 4]) {
    const item = await detail('zh', 'D0' + n);
    assert(item.title.startsWith('D0' + n));
    assert.deepEqual(item, await detail('zh', 'D00' + n));
    assert.equal((await find('D0' + n))[0].slug, item.slug);
  }
  const d = await detail('zh', 'd002');
  assert(d.images.length >= 3);
  assert(!JSON.stringify(d).includes('templateRules'));
  assert.equal((await palette(null, { params: { slug: 'd002' } })).status, 200);
  const snapshot = await catalog();
  snapshot.items.push({
    ...entry,
    title: quote.data.title,
    body: '',
    legacy: true,
    id: 'quote-local',
    live: true,
  });
  await pg.query('update onework_private.cms set doc=$1 where id=1', [
    JSON.stringify(snapshot),
  ]);
  const old = await pull('D01');
  assert(old.text.body.includes('<QuoteDownload />'));
  await assert.rejects(update(old, { body: '移除控件' }), /invalid/);
  await update(old, { body: old.text.body + '\n\n补充段落' });
  assert((await detail('zh', 'D01')).copyContent.includes('补充段落'));
  assert.equal((await find('补充段落')).length, 1);
  quote.data.premium = true;
  await assert.rejects(pull('D01'), /unavailable/);
  assert.equal((await detail('zh', 'quote-local')).copyContent, null);
  assert.equal((await detail('zh', 'quote-local', 'paid')).locked, false);
  console.log(
    'PASS: draft, publish, edit, conflict, search, withdrawal, D01-04 aliases, palette, gallery, MCP disabled, paid MDX'
  );
}
run().finally(() => pg.close());
