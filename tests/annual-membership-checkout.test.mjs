import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { drizzle } from 'drizzle-orm/pglite';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const { PGlite } = createRequire(require.resolve('drizzle-orm'))(
  '@electric-sql/pglite'
);

test('XorPay sends the annual amount and grants one year once, without changing the monthly plan', async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  for (const name of [
    '0000_fine_sir_ram',
    '0003_hard_callisto',
    '0011_api_key_platform',
    '0012_onework_access',
    '0020_onework_entitlement_grant_ledger',
    '0027_unified_membership',
    '0029_xorpay_order_snapshot',
  ]) {
    const migration = await readFile(
      new URL(`../src/db/migrations/${name}.sql`, import.meta.url),
      'utf8'
    );
    // This fixture has no semantic/knowledge tables; apply the grant ledgers,
    // but not the unrelated access-policy statements which follow them.
    await pg.exec(
      name.startsWith('0020')
        ? migration.split('-- 能力 runtime')[0]
        : migration
    );
  }
  await pg.exec(`INSERT INTO "user"
    (id, name, email, email_verified, created_at, updated_at, customer_id)
    VALUES ('local-reader','Local reader','annual@example.test',true,now(),now(),'local-customer')`);

  // The real provider, signed callback, SQL and entitlement grants run
  // unchanged. Only the database connection and external gateway are isolated.
  const stubs = {
    'server-only': '',
    '@/db': 'export const getDb=()=>testDb;',
    './server': 'export const getSession=()=>null;',
  };
  const out = await build({
    stdin: {
      contents: `
        export { XorPayProvider } from './src/payment/provider/xorpay.ts';
        export { findPriceInPlan } from './src/lib/price-plan.ts';
        export { POST } from './src/app/api/webhooks/xorpay/route.ts';
      `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    plugins: [
      {
        name: 'isolated-checkout',
        setup(b) {
          b.onResolve(
            { filter: /^(server-only|@\/db|\.\/server)$/ },
            ({ path, importer }) =>
              path === './server' && !importer.endsWith('/api-security.ts')
                ? undefined
                : { path, namespace: 'isolated' }
          );
          b.onLoad({ filter: /.*/, namespace: 'isolated' }, ({ path }) => ({
            contents: stubs[path],
          }));
        },
      },
    ],
  });
  const fakeSecret = 'fixture-only-not-a-real-payment-secret';
  const callLog = [];
  const stubFetch = async (url, init) => {
    assert.equal(String(url), 'https://xorpay.com/api/pay/fixture-app');
    const body = new URLSearchParams(init.body);
    callLog.push(body);
    return Response.json({
      status: 'ok',
      aoid: `fixture-${callLog.length}`,
      info: { qr: 'fixture-qr' },
    });
  };
  const mod = { exports: {} };
  new Function(
    'module',
    'exports',
    'require',
    'testDb',
    'fetch',
    'process',
    out.outputFiles[0].text
  )(mod, mod.exports, require, drizzle(pg), stubFetch, {
    env: {
      XORPAY_APP_ID: 'fixture-app',
      XORPAY_APP_SECRET: fakeSecret,
      NEXT_PUBLIC_BASE_URL: 'https://site.example.test',
    },
  });
  const { XorPayProvider, findPriceInPlan, POST } = mod.exports;
  const provider = new XorPayProvider();
  assert.equal(findPriceInPlan('pro', 'xorpay_pro_yearly').disabled, true);
  const checkout = (priceId) =>
    provider.createCheckout({
      planId: 'pro',
      priceId,
      userId: 'local-reader',
      customerEmail: 'annual@example.test',
    });
  const annual = await checkout('xorpay_pro_yearly_365');
  await checkout('xorpay_pro_monthly');
  assert.deepEqual(
    callLog.map((call) => call.get('price')),
    ['365.00', '19.90']
  );
  const {
    rows: [saved],
  } = await pg.query(
    `
    select p.interval, s.amount_minor,
      extract(day from p.period_end - p.period_start)::int as days
    from payment p join xorpay_order_snapshot s on p.id=s.payment_id
    where p.subscription_id=$1
  `,
    [annual.id]
  );
  assert.equal(saved.interval, 'year');
  assert.equal(saved.amount_minor, 36500);
  assert.ok(saved.days === 365 || saved.days === 366);

  const orderId = callLog[0].get('order_id');
  const payTime = '2026-12-07 12:00:00';
  const price = '365.00';
  const sign = createHash('md5')
    .update(`${annual.id}${orderId}${price}${payTime}${fakeSecret}`)
    .digest('hex');
  const notify = () =>
    POST(
      new Request('https://site.example.test/api/webhooks/xorpay', {
        method: 'POST',
        body: new URLSearchParams({
          aoid: annual.id,
          order_id: orderId,
          pay_price: price,
          pay_time: payTime,
          sign,
        }),
      })
    );
  assert.equal(await (await notify()).text(), 'ok');
  assert.equal(await (await notify()).text(), 'ok');
  const {
    rows: [member],
  } = await pg.query(
    `
    select
      (select count(*)::int from onework_entitlement_grant) as grants,
      (select status from payment where subscription_id=$1) as paid_status,
      (select extract(day from expires_at-starts_at)::int from membership_entitlement) as entitlement_days
  `,
    [annual.id]
  );
  assert.equal(member.paid_status, 'completed');
  assert.equal(member.grants, 1);
  assert.ok(member.entitlement_days >= 365 && member.entitlement_days <= 366);
});
