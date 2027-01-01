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
  const change = async (op) =>
    mutate({ version: (await catalog()).version, ...op });
  const find = (q) => list('zh', undefined, undefined, q);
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
  quote.data.premium = true;
  assert.equal((await detail('zh', 'quote-local')).copyContent, null);
  assert.equal((await detail('zh', 'quote-local', 'paid')).locked, false);
  console.log(
    'PASS: draft, publish, edit, conflict, search, withdrawal, D01-04 aliases, palette, gallery, MCP disabled, paid MDX'
  );
}
run().finally(() => pg.close());
