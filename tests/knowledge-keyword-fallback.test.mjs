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

function loadSearch(sql, fetch) {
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
    }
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
