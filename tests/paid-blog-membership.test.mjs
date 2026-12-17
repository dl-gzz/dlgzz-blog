import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { drizzle } from 'drizzle-orm/pglite';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const { PGlite } = createRequire(require.resolve('drizzle-orm'))(
  '@electric-sql/pglite'
);

test('real membership queries allow only a current site membership to read paid articles', async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = drizzle(pg);
  let session = null;
  const stubs = {
    'server-only': '',
    '@/db': 'export const getDb=()=>testDb',
    '@/lib/server': 'export const getSession=()=>testSession()',
  };
  const result = await build({
    entryPoints: ['src/lib/premium-access.ts'],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    plugins: [
      {
        name: 'local-blog-membership',
        setup(b) {
          b.onResolve({ filter: /.*/ }, (a) =>
            Object.hasOwn(stubs, a.path)
              ? { path: a.path, namespace: 'isolated' }
              : undefined
          );
          b.onLoad({ filter: /.*/, namespace: 'isolated' }, (a) => ({
            contents: stubs[a.path],
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function(
    'module',
    'exports',
    'require',
    'testDb',
    'testSession',
    result.outputFiles[0].text
  )(mod, mod.exports, require, db, () => session);
  const { hasPaidBlogAccess } = mod.exports;
  await pg.exec(`
    create table membership_entitlement (id text, user_id text, product_id text, status text, starts_at timestamp, expires_at timestamp);
    create table onework_entitlement (id text, user_id text, knowledge_pack_id text, status text, starts_at timestamp, expires_at timestamp);
    create table payment (id text, price_id text, type text, interval text, user_id text, customer_id text, subscription_id text, status text, period_start timestamp, period_end timestamp, cancel_at_period_end boolean, trial_start timestamp, trial_end timestamp, created_at timestamp, updated_at timestamp);
    insert into membership_entitlement values
     ('a','club','club','active',now()-interval '1 day',now()+interval '1 day'),
     ('b','expired','club','active',now()-interval '2 days',now()-interval '1 day'),
     ('c','future','club','active',now()+interval '1 day',null);
    insert into onework_entitlement values
     ('d','one-pack','xhs-open-shop-v1','active',now()-interval '1 day',null),
     ('e','full-site','*','active',now()-interval '1 day',null);
    insert into payment(user_id,type,status,period_start,period_end) values
     ('paid','subscription','active',now()-interval '1 day',now()+interval '1 day'),
     ('pending','subscription','pending',now()-interval '1 day',now()+interval '1 day');`);
  assert.equal(await hasPaidBlogAccess(), false);
  for (const [id, allowed] of Object.entries({
    free: false,
    expired: false,
    future: false,
    'one-pack': false,
    pending: false,
    club: true,
    paid: true,
    'full-site': true,
  })) {
    session = { user: { id } };
    assert.equal(await hasPaidBlogAccess(), allowed, id);
    assert.equal(await mod.exports.hasAccessToPremiumContent(), allowed, `AI chat: ${id}`);
  }
});
