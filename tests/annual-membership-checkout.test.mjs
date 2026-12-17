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

test('XorPay only sells annual membership and honors prior monthly orders', async (t) => {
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
    './server': 'export const getSession=()=>fixtureSession.value;',
  };
  const out = await build({
    stdin: {
      contents: `
        export { XorPayProvider } from './src/payment/provider/xorpay.ts';
        export { readCheckoutTicket } from './src/lib/checkout-ticket.ts';
        export { findPriceInPlan } from './src/lib/price-plan.ts';
        export { getActiveOneWorkOrderPeriods } from './src/lib/onework-membership-orders.ts';
        export { POST } from './src/app/api/webhooks/xorpay/route.ts';
        export { POST as CHECKOUT_TICKET } from './src/app/api/xorpay/checkout-ticket/route.ts';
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
  const fixtureSession = { value: { user: { id: 'local-reader' } } };
  new Function(
    'module',
    'exports',
    'require',
    'testDb',
    'fixtureSession',
    'fetch',
    'process',
    out.outputFiles[0].text
  )(mod, mod.exports, require, drizzle(pg), fixtureSession, stubFetch, {
    env: {
      XORPAY_APP_ID: 'fixture-app',
      XORPAY_APP_SECRET: fakeSecret,
      BETTER_AUTH_SECRET: 'checkout-fixture-only-not-a-production-secret',
      NEXT_PUBLIC_BASE_URL: 'https://site.example.test',
    },
  });
  const {
    XorPayProvider,
    findPriceInPlan,
    getActiveOneWorkOrderPeriods,
    POST,
    CHECKOUT_TICKET,
  } = mod.exports;
  const provider = new XorPayProvider();
  assert.equal(findPriceInPlan('pro', 'xorpay_pro_yearly').disabled, true);
  const checkout = (
    priceId,
    userId = 'local-reader',
    email = 'annual@example.test'
  ) =>
    provider.createCheckout({
      planId: 'pro',
      priceId,
      userId,
      customerEmail: email,
    });
  await assert.rejects(
    checkout('xorpay_pro_monthly'),
    /Checkout price is unavailable/
  );
  assert.equal(callLog.length, 0, 'monthly checkout must not reach XorPay');
  const annual = await checkout('xorpay_pro_yearly_365');
  const checkoutLocation = new URL(annual.url);
  const ticket = checkoutLocation.searchParams.get('ticket');
  assert.ok(ticket);
  assert.equal(checkoutLocation.searchParams.has('qr'), false);
  assert.equal(checkoutLocation.href.includes('fixture-qr'), false);
  const ticketRequest = (overrides = {}) =>
    CHECKOUT_TICKET(
      new Request('https://site.example.test/api/xorpay/checkout-ticket', {
        method: 'POST',
        body: JSON.stringify({ orderId: annual.id, ticket, ...overrides }),
      })
    );
  const ownOrder = await ticketRequest();
  assert.equal(ownOrder.status, 200);
  const payload = await ownOrder.json();
  assert.equal(payload.qr, 'fixture-qr');
  assert.match(ownOrder.headers.get('cache-control'), /no-store/);
  assert.equal(
    mod.exports.readCheckoutTicket(
      ticket,
      'local-reader',
      annual.id,
      payload.expiresAt
    ),
    null,
    'expired tickets are invalid even for the owner'
  );
  fixtureSession.value = { user: { id: 'another-fixture-reader' } };
  assert.equal((await ticketRequest()).status, 404);
  fixtureSession.value = null;
  assert.equal((await ticketRequest()).status, 401);
  fixtureSession.value = { user: { id: 'local-reader' } };
  assert.equal((await ticketRequest({ ticket: ticket + 'x' })).status, 404);
  assert.equal((await ticketRequest({ orderId: 'other-order' })).status, 404);
  assert.deepEqual(
    callLog.map((call) => call.get('price')),
    ['365.00']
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

  const notify = (order = annual, log = callLog[0]) => {
    const orderId = log.get('order_id');
    const price = log.get('price');
    const payTime = '2026-12-07 12:00:00';
    const sign = createHash('md5')
      .update(`${order.id}${orderId}${price}${payTime}${fakeSecret}`)
      .digest('hex');
    return POST(
      new Request('https://site.example.test/api/webhooks/xorpay', {
        method: 'POST',
        body: new URLSearchParams({
          aoid: order.id,
          order_id: orderId,
          pay_price: price,
          pay_time: payTime,
          sign,
        }),
      })
    );
  };
  assert.equal(await (await notify()).text(), 'ok');
  assert.equal(await (await notify()).text(), 'ok');
  assert.equal((await ticketRequest()).status, 409);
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

  for (const kind of ['synced', 'legacy']) {
    await t.test(
      `early annual renewal with ${kind} monthly membership keeps the exact previous expiry`,
      async () => {
        const id = `reader-${kind}`;
        const email = `${kind}@example.test`;
        await pg.query(
          `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at,customer_id)
         VALUES ($1,$1,$2,true,now(),now(),$1)`,
          [id, email]
        );
        // An order created before the monthly option was retired.
        const monthly = { id: `historical-${kind}` };
        await pg.query(
          `INSERT INTO payment
           (id,user_id,price_id,type,interval,customer_id,subscription_id,status,period_start,period_end)
           VALUES ($1,$2,'xorpay_pro_monthly','subscription','month',$2,$1,'processing',
                   $3::timestamp,$3::timestamp + interval '30 days')`,
          [monthly.id, id, new Date().toISOString()]
        );
        const db = drizzle(pg);
        assert.deepEqual(
          await getActiveOneWorkOrderPeriods(db, id),
          {
            monthlyUntil: null,
            annualUntil: null,
          },
          'a pending order must not qualify'
        );
        if (kind === 'synced') {
          const orderId = `order-${monthly.id}`;
          await pg.query(
            `INSERT INTO xorpay_order_snapshot
             (payment_id,provider_order_id,amount_minor,currency)
             VALUES ($1,$2,1990,'CNY')`,
            [monthly.id, orderId]
          );
          const log = new URLSearchParams({
            order_id: orderId,
            price: '19.90',
          });
          assert.equal(await (await notify(monthly, log)).text(), 'ok');
        } else {
          // Older paid monthly order; deliberately no club or MCP grants.
          await pg.query(
            "update payment set status='completed' where subscription_id=$1",
            [monthly.id]
          );
        }
        const periods = await getActiveOneWorkOrderPeriods(db, id);
        assert.ok(periods.monthlyUntil > new Date());
        assert.equal(periods.annualUntil, null);
        const active = await pg.query(
          "select expires_at at time zone 'UTC' as expires_at from membership_entitlement where user_id=$1",
          [id]
        );
        const oldExpiry = active.rows[0]?.expires_at ?? periods.monthlyUntil;
        const renewal = await checkout('xorpay_pro_yearly_365', id, email);
        const log = callLog.at(-1);
        for (let idx = 0; idx < 2; idx++)
          assert.equal(await (await notify(renewal, log)).text(), 'ok');
        const {
          rows: [after],
        } = await pg.query(
          `
        select
          (select expires_at at time zone 'UTC' from membership_entitlement where user_id=$1) as club,
          (select expires_at at time zone 'UTC' from onework_entitlement where user_id=$1) as mcp,
          (select extract(day from period_end-period_start)::integer from payment where subscription_id=$2) as days
      `,
          [id, renewal.id]
        );
        const expected = oldExpiry.getTime() + after.days * 86_400_000;
        assert.equal(after.club.getTime(), expected);
        assert.equal(after.mcp.getTime(), expected);
        assert.ok(
          (await getActiveOneWorkOrderPeriods(db, id)).annualUntil > new Date()
        );
      }
    );
  }
});
