// Run: node --test tests/knowledge-keyword-fallback.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Duplex } from 'node:stream';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import { buildSync } from 'esbuild';
import postgres from 'postgres';

const require = createRequire(import.meta.url);
const { PGlite } = createRequire(require.resolve('drizzle-orm'))(
  '@electric-sql/pglite'
);

// No listening port and no DATABASE_URL. PGlite is already initialized, so
// consume the driver's startup packet and signal ReadyForQuery (idle). All
// subsequent parse/bind/execute messages are handled by PostgreSQL itself.
function localSocket(pg) {
  let startup = true;
  const socket = new Duplex({
    read() {},
    write(packet, _, done) {
      if (startup) {
        startup = false;
        this.push(Buffer.from('5a0000000549', 'hex'));
        return done();
      }
      pg.execProtocolRaw(packet).then((answer) => {
        this.push(Buffer.from(answer));
        done();
      }, done);
    },
    final(done) {
      this.destroy();
      done();
    },
  });
  socket.readyState = 'open';
  return socket;
}

function loadSearch(sql, fetch, abortSignal = AbortSignal) {
  // Use the application's module unchanged; isolate the connection factory,
  // environment and embedding HTTP transport, not the SQL tag or result rows.
  const built = buildSync({
    entryPoints: ['src/lib/knowledge-search.ts'],
    platform: 'node',
    format: 'cjs',
    bundle: true,
    packages: 'external',
    write: false,
  });
  const mod = { exports: {} };
  const load = compileFunction(built.outputFiles[0].text, [
    'require',
    'module',
    'process',
    'fetch',
    'console',
    'AbortSignal',
  ]);
  load(
    (name) => (name === 'postgres' ? () => sql : require(name)),
    mod,
    { env: { ZHIPU_API_KEY: 'offline-test-only' } },
    fetch,
    {
      ...console,
      error: (...args) => {
        if (!String(args[1]).includes('embedding request failed: 503'))
          console.error(...args);
      },
    },
    abortSignal
  );
  return mod.exports.searchKnowledgeChunks;
}

// Title and citation from the archived official lesson 企业身份店铺入驻介绍.
// The small text fixture is for retrieval, not an assertion of current policy.
const title = '企业身份店铺入驻介绍';
const citation =
  'https://school.xiaohongshu.com/lesson/normal/b1664b1a799845fc8034e8c9c31dda5c?courseNo=217679dcc070474d98400d7316185dfa';
const evidence = '企业身份入驻所需的主体资质包括经营者身份证件、营业执照。';

async function seed(pg) {
  await pg.exec(`
    create table knowledge_packs (id text primary key, status text);
    create table knowledge_pack_documents (document_id text, knowledge_pack_id text);
    create table knowledge_documents (
      id text primary key, title text, source text, category text default '开店入驻',
      file_path text default 'fixture.md', content_hash text default 'fixture',
      updated_at timestamptz default now(), metadata jsonb default '{}', status text default 'active'
    );
    create table knowledge_chunks (
      id text primary key, document_id text, heading text, content text,
      chunk_index int default 0, metadata jsonb default '{}'
    );
    insert into knowledge_packs values ('allowed','active'), ('private','active'), ('retired','inactive');
    insert into knowledge_pack_documents values
      ('official','allowed'), ('official','private'), ('generic','allowed'),
      ('forbidden','private'), ('retired-doc','retired'), ('inactive-doc','allowed');
  `);
  await pg.query(
    'insert into knowledge_documents(id,title,source,metadata) values ($1,$2,$3,$4::jsonb)',
    [
      'official',
      title,
      'xhs_official',
      JSON.stringify({ source_url: citation }),
    ]
  );
  await pg.query(
    'insert into knowledge_chunks(id,document_id,heading,content) values ($1,$2,$3,$4)',
    ['official-chunk', 'official', '企业身份店铺入驻资质', evidence]
  );
  await pg.exec(`
    insert into knowledge_documents(id,title,source) values ('generic','小红书摄影笔记','notes');
    insert into knowledge_chunks(id,document_id,heading,content) values ('generic-chunk','generic',null,'如何拍摄夜景');
    insert into knowledge_documents(id,title,source,status)
      select id, '小红书开店需要什么材料', 'xhs_official', status from
      (values ('forbidden','active'),('retired-doc','active'),('inactive-doc','inactive')) d(id,status);
    insert into knowledge_chunks(id,document_id,heading,content)
      select id || '-chunk',id,'小红书开店需要什么材料','小红书开店需要什么材料'
      from knowledge_documents where id in ('forbidden','retired-doc','inactive-doc');
  `);
}

test('embedding outage: ordinary Chinese retrieves scoped, citable evidence via real keyword SQL', async (t) => {
  const pg = new PGlite();
  await seed(pg);
  const sql = postgres({
    max: 1,
    ssl: false,
    prepare: false,
    socket: () => localSocket(pg),
  });
  t.after(async () => {
    await sql.end();
    await pg.close();
  });
  const requests = [];
  const search = loadSearch(sql, async (_url, init) => {
    requests.push(JSON.parse(init.body).input);
    return new Response(null, { status: 503 });
  });

  const question = '小红书开店需要什么材料';
  const options = { packIds: ['allowed', 'retired'], limit: 6 };
  const hits = await search(question, options);
  assert.deepEqual(
    requests,
    [question],
    'the vector provider was attempted before fallback'
  );
  assert.equal(
    hits[0]?.id,
    'official-chunk',
    'specific evidence outranks a brand-only mention'
  );
  assert.equal(hits[0].title, title);
  assert.equal(hits[0].source, 'xhs_official');
  assert.equal(hits[0].sourceUrl, citation);
  assert.equal(hits[0].content, evidence);
  for (const hit of hits) {
    assert.ok(
      ['official', 'generic'].includes(hit.documentId),
      'no private/inactive document'
    );
    assert.deepEqual(hit.packIds, ['allowed'], 'no private pack provenance');
  }

  for (const query of ['极光光谱偏振测量', '！', '%%', '__']) {
    assert.deepEqual(
      await search(query, options),
      [],
      `no evidence for ${query}`
    );
  }
});

test('a stalled embedding request is aborted before keyword fallback returns a cited answer', async (t) => {
  const pg = new PGlite();
  await seed(pg);
  const sql = postgres({
    max: 1,
    ssl: false,
    prepare: false,
    socket: () => localSocket(pg),
  });
  t.after(async () => {
    await sql.end();
    await pg.close();
  });
  let budget,
    aborted = false,
    attempts = 0;
  const search = loadSearch(
    sql,
    (_url, { signal }) => {
      attempts++;
      // A sentinel lets the pre-fix path finish and fail, rather than hang CI.
      return new Promise((_, reject) => {
        const sentinel = setTimeout(
          () => reject(new Error('upstream still pending')),
          250
        );
        signal?.addEventListener(
          'abort',
          () => {
            aborted = true;
            clearTimeout(sentinel);
            reject(signal.reason);
          },
          { once: true }
        );
      });
    },
    {
      timeout(ms) {
        budget = ms;
        // Exercise real abort handling without waiting the entire production timeout.
        return AbortSignal.timeout(5);
      },
    }
  );
  const hits = await search('小红书开店需要什么材料？', { packId: 'allowed' });
  assert.equal(attempts, 1);
  assert.equal(
    aborted,
    true,
    'the provider must not hold the search indefinitely'
  );
  assert.ok(budget > 0 && budget <= 5000);
  assert.equal(hits[0]?.documentId, 'official');
  assert.equal(hits[0]?.sourceUrl, citation);
  assert.deepEqual(hits[0]?.packIds, ['allowed']);
});

test('shop materials: return a cited body, not the four index hits from the WorkBuddy incident', async (t) => {
  const pg = new PGlite();
  await seed(pg);
  const sql = postgres({
    max: 1,
    ssl: false,
    prepare: false,
    socket: () => localSocket(pg),
  });
  t.after(async () => {
    await sql.end();
    await pg.close();
  });
  const pack = 'xhs-open-shop-v1';
  const personalUrl =
    'https://school.xiaohongshu.com/lesson/normal/ded6832bd8194bc69fe33130faaa4f4b';
  const indexUrl =
    'https://school.xiaohongshu.com/lesson/normal/2b8d66647b214697b300ab0d441206e7';
  // The two body excerpts and the link-only intro reproduce the archived structure;
  // these are retrieval fixtures, not assertions about present-day platform policy.
  const fixtures = [
    [
      'intro',
      '开店入驻资质审核相关介绍',
      'xhs_official',
      indexUrl,
      '开店入驻资质审核相关介绍',
      '# 开店入驻资质审核相关介绍\n\n来源：' + indexUrl,
    ],
    [
      'prompt',
      'AI 诊断提示词｜小红书开店入驻',
      'diagnosis_prompt',
      null,
      '开店入驻',
      '小红书开店需要什么材料？先提问，我是否有营业执照？',
    ],
    [
      'route9',
      '独立工作者小红书开店入驻 28 讲发布记录',
      'xhs_28_questions',
      null,
      '按资质选店铺',
      '小红书开店需要什么材料？用途：这是问题路由片段。',
    ],
    [
      'route16',
      '独立工作者小红书开店入驻 28 讲发布记录',
      'xhs_28_questions',
      null,
      '资质材料与审核',
      '小红书开店需要什么材料？主要来源：开店入驻资质审核相关介绍。',
    ],
    [
      'person',
      '个人身份店铺入驻介绍',
      'xhs_official',
      personalUrl,
      '三、 个人店入驻资质',
      '## 三、 个人店入驻资质\n\n主体资质只需要提供 : 身份证。\n需提供身份证照片正反面。',
    ],
    [
      'company',
      title,
      'xhs_official',
      citation,
      '三、 企业身份店铺入驻资质',
      '## 三、 企业身份店铺入驻资质\n\n根据身份归属地，提供相应的经营者身份证件。营业执照经营范围需包含所选品类。',
    ],
  ];
  await pg.query('insert into knowledge_packs values ($1,$2)', [
    pack,
    'active',
  ]);
  for (const [id, name, source, url, heading, content] of fixtures) {
    await pg.query(
      'insert into knowledge_documents(id,title,source,metadata) values ($1,$2,$3,$4::jsonb)',
      [id, name, source, JSON.stringify({ source_url: url })]
    );
    await pg.query(
      'insert into knowledge_chunks(id,document_id,heading,content) values ($1,$2,$3,$4)',
      [id + '-chunk', id, heading, content]
    );
    await pg.query('insert into knowledge_pack_documents values ($1,$2)', [
      id,
      pack,
    ]);
  }
  for (const vectorAvailable of [false, true]) {
    let vectorReads = 0;
    const driver = new Proxy(sql, {
      apply(target, self, params) {
        // PGlite here has no pgvector extension: replay only the semantic candidates.
        // All content lookup, pack scoping and keyword SQL still use PostgreSQL.
        if (
          Array.isArray(params[0]) &&
          params[0].raw &&
          params[0].join('').includes('with nearest as materialized')
        ) {
          vectorReads++;
          return Promise.resolve(
            fixtures
              .slice(0, 4)
              .map(([id, name, source, url, heading, content]) => ({
                id: id + '-chunk',
                document_id: id,
                title: name,
                source,
                source_url: url,
                heading,
                content,
                updated_at: new Date(0),
                metadata: {},
                rank_score: 0.93,
                matched_pack_ids: [pack],
              }))
          );
        }
        return Reflect.apply(target, self, params);
      },
    });
    const search = loadSearch(driver, async () =>
      vectorAvailable
        ? Response.json({ data: [{ embedding: Array(2048).fill(0.1) }] })
        : new Response(null, { status: 503 })
    );
    await t.test(
      vectorAvailable ? 'full vector page of weak hits' : 'embedding outage',
      async () => {
        const hits = await search('在小红书开店需要准备哪些材料？', {
          packId: pack,
          limit: 4,
          includeAssets: false,
        });
        assert.equal(vectorReads, vectorAvailable ? 1 : 0);
        assert.deepEqual(
          new Set(hits.slice(0, 2).map((h) => h.documentId)),
          new Set(['person', 'company']),
          'cover both identity types before returning generic links'
        );
        assert.ok([personalUrl, citation].includes(hits[0].sourceUrl));
        assert.match(hits[0].content, /身份证|营业执照/);
        assert.ok(
          hits.length <= 4 &&
            hits.every((h) => h.packIds.length === 1 && h.packIds[0] === pack)
        );
      }
    );
  }
  const searchOffline = loadSearch(
    sql,
    async () => new Response(null, { status: 503 })
  );
  const firstWorkBuddyQuery = await searchOffline(
    '小红书开店入驻需要准备哪些材料？',
    {
      packId: pack,
      limit: 4,
    }
  );
  assert.deepEqual(
    new Set(firstWorkBuddyQuery.slice(0, 2).map((hit) => hit.documentId)),
    new Set(['person', 'company']),
    'both observed WorkBuddy paraphrases need cited bodies'
  );
  for (const [label, id] of [
    ['个人', 'person'],
    ['企业', 'company'],
  ]) {
    const rows = await searchOffline(`在小红书开${label}店需要准备哪些材料？`, {
      packId: pack,
      limit: 4,
    });
    assert.equal(rows[0]?.documentId, id);
    assert.ok(
      rows.every((row) => row.documentId === id),
      'do not mix requirements for different identities'
    );
  }
  await pg.query(
    "update knowledge_documents set status='inactive' where id in ('person','company')"
  );
  assert.deepEqual(
    await searchOffline('小红书开店需要什么材料？', { packId: pack, limit: 4 }),
    [],
    'no active official body: do not promote the routing prompts or an unlicensed document to evidence'
  );
});
