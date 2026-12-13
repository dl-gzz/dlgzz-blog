// node scripts/test-unified-membership.mjs --wechat
import assert from 'node:assert/strict';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin } from 'better-auth/plugins';
import { drizzle } from 'drizzle-orm/pglite';
import { GET, POST } from '../src/app/api/wechat/official/route';
import * as schema from '../src/db/schema';
import { getMembershipStatus } from '../src/lib/membership';
import { safeLocalRedirect } from '../src/lib/safe-redirect';
import { wechatLogin } from '../src/lib/wechat-official/auth-plugin';

const origin = 'https://login.example.test';
const endpoint = origin + '/api/wechat/official';
let token = randomBytes(16).toString('hex');
const appId = 'wx0123456789abcdef';
let key = randomBytes(32);
const hash = (...parts) =>
  createHash('sha1').update(parts.sort().join('')).digest('hex');
const now = Math.floor(Date.now() / 1000);
const signature = hash(token, String(now), '123');
const challenge =
  endpoint +
  '?nonce=123&timestamp=' +
  now +
  '&signature=' +
  signature +
  '&echostr=hello';
const qr = '/images/test-qr.png';
Object.assign(process.env, {
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
  WECHAT_OA_LOGIN_ENABLED: '1',
  WECHAT_OA_APP_ID: appId,
  WECHAT_OA_TOKEN: token,
  WECHAT_OA_ENCODING_AES_KEY: key.toString('base64').slice(0, 43),
  WECHAT_OA_QR_PATH: qr,
});

function incoming(
  sender,
  command,
  age = 0,
  id = '12345678901234567',
  recipient = appId
) {
  const body = Buffer.from(
    '<xml>\n<ToUserName><![CDATA[gh_demo]]></ToUserName>\n<FromUserName><![CDATA[' +
      sender +
      ']]></FromUserName>\n<CreateTime>' +
      (now - age) +
      '</CreateTime><MsgType><![CDATA[text]]></MsgType>' +
      '<Content><![CDATA[' +
      command +
      ']]></Content><MsgId>' +
      id +
      '</MsgId></xml>'
  );
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length);
  const data = Buffer.concat([
    randomBytes(16),
    size,
    body,
    Buffer.from(recipient),
  ]);
  const k = 32 - (data.length % 32);
  const cipher = createCipheriv('aes-256-cbc', key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  const value = Buffer.concat([
    cipher.update(Buffer.concat([data, Buffer.alloc(k, k)])),
    cipher.final(),
  ]).toString('base64');
  const params = new URLSearchParams({
    timestamp: String(now),
    nonce: '123',
    encrypt_type: 'aes',
    signature: hash(token, String(now), '123'),
    msg_signature: hash(token, String(now), '123', value),
  });
  return new Request(endpoint + '?' + params, {
    method: 'POST',
    body:
      '<xml>\n<ToUserName><![CDATA[gh_demo]]></ToUserName>\n<Encrypt><![CDATA[' +
      value +
      ']]></Encrypt>\n</xml>',
  });
}

async function receive(request, checkOnly = false) {
  const r = await POST(request);
  assert.equal(r.status, 200);
  const xml = await r.text();
  if (xml === 'success') return null;
  const tag = (name) =>
    new RegExp('<' + name + '><!\\[CDATA\\[(.*?)\\]\\]></' + name + '>').exec(
      xml
    )[1];
  const value = tag('Encrypt');
  assert.equal(
    tag('MsgSignature'),
    hash(
      token,
      tag('Nonce'),
      /<TimeStamp>(\d+)<\/TimeStamp>/.exec(xml)[1],
      value
    )
  );
  const decrypt = createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
  decrypt.setAutoPadding(false);
  const data = Buffer.concat([
    decrypt.update(value, 'base64'),
    decrypt.final(),
  ]);
  const end = 20 + data.readUInt32BE(16);
  assert.equal(data.subarray(end, -data.at(-1)).toString(), appId);
  if (checkOnly) return data.subarray(20, end).toString();
  return (
    /验证码：(\d{10})/.exec(data.subarray(20, end).toString())?.[1] || null
  );
}
const cookies = (res) =>
  res.headers
    .getSetCookie()
    .map((x) => x.split(';')[0])
    .join('; ');
async function run() {
  const pg = new PGlite();
  try {
    const db = drizzle(pg, { schema });
    globalThis.__membershipTestDb = db;
    for (const name of [
      '0000_fine_sir_ram',
      '0011_api_key_platform',
      '0012_onework_access',
      '0027_unified_membership',
      '0029_xorpay_order_snapshot',
      '0032_wechat_login',
    ]) {
      await pg.exec(readFileSync('src/db/migrations/' + name + '.sql', 'utf8'));
    }
    const auth = betterAuth({
      baseURL: origin,
      secret: process.env.BETTER_AUTH_SECRET,
      database: drizzleAdapter(db, { provider: 'pg', schema }),
      emailAndPassword: { enabled: true, requireEmailVerification: true },
      session: { cookieCache: { enabled: true, maxAge: 3600 } },
      rateLimit: { enabled: false },
      plugins: [wechatLogin(db), admin()],
    });
    let ip = 0;
    function send(
      path,
      body,
      cookie = '',
      source = origin,
      address = '192.0.2.' + ++ip
    ) {
      return auth.handler(
        new Request(origin + '/api/auth/' + path, {
          method: body ? 'POST' : 'GET',
          headers: {
            origin: source,
            'content-type': 'application/json',
            cookie,
            'x-real-ip': address,
          },
          body: body ? JSON.stringify(body) : undefined,
        })
      );
    }
    const sign = 'sign-in/wechat-code';
    const bind = 'wechat/bind';
    const status = 'wechat/status';
    assert.equal(
      safeLocalRedirect('/whiteboard?board=test', '/'),
      '/whiteboard?board=test'
    );
    assert.equal(safeLocalRedirect('/a/..//external.test', '/'), '/');
    process.env.WECHAT_OA_LOGIN_ENABLED = '0';
    assert.equal((await GET(new Request(challenge))).status, 404);
    assert.equal((await (await send(status)).json()).enabled, false);
    assert.equal((await send(sign, { code: '0123456789' })).status, 404);
    process.env.WECHAT_OA_LOGIN_ENABLED = 'verify';
    const savedSecret = process.env.BETTER_AUTH_SECRET;
    process.env.BETTER_AUTH_SECRET = '';
    assert.equal(await (await GET(new Request(challenge))).text(), 'hello');
    assert.match(
      await receive(incoming('test-only', '登录'), true),
      /接收测试成功/
    );
    assert.equal(
      (await pg.query('select * from wechat_login_code')).rows.length,
      0
    );
    assert.equal((await (await send(status)).json()).enabled, false);
    assert.equal((await send(sign, { code: '0123456789' })).status, 404);
    process.env.WECHAT_OA_LOGIN_ENABLED = '1';
    assert.equal((await (await send(status)).json()).enabled, false);
    process.env.BETTER_AUTH_SECRET = savedSecret;
    assert.equal(await (await GET(new Request(challenge))).text(), 'hello');
    assert.equal(
      (await GET(new Request(challenge.replace(signature, 'bad')))).status,
      403
    );
    assert.equal(
      (
        await POST(
          new Request(challenge, { method: 'POST', body: '<xml></xml>' })
        )
      ).status,
      403
    );
    assert.equal(
      (await POST(incoming('user-a', '登录', 0, '123', 'wxwrong'))).status,
      403
    );
    const forged = incoming('user-a', '登录');
    assert.equal(
      (
        await POST(
          new Request(
            forged.url.replace('msg_signature=', 'msg_signature=0'),
            forged
          )
        )
      ).status,
      403
    );
    assert.equal(await receive(incoming('user-a', '登录', 601)), null);
    assert.equal(await receive(incoming('user-a', '别的消息')), null);
    assert.deepEqual(await (await send(status)).json(), {
      enabled: true,
      linked: false,
      qrPath: qr,
    });
    console.log(
      'PASS: disabled state, URL challenge, encrypted callback, signature, appid, stale and unrelated messages'
    );

    const password = randomBytes(16).toString('hex');
    const email = 'paid@example.test';
    const alice = await send('sign-up/email', {
      email,
      name: 'Paid',
      password,
    });
    assert.equal(alice.status, 200);
    const aid = (await alice.json()).user.id;
    assert.equal(
      (await send('sign-in/email', { email, password })).status,
      403
    );
    const secondEmail = 'other@example.test';
    const bob = await send('sign-up/email', {
      email: secondEmail,
      name: 'Other',
      password,
    });
    assert.equal(bob.status, 200);
    await pg.query('update "user" set email_verified=true');
    const cookie = cookies(await send('sign-in/email', { email, password }));
    const secondCookie = cookies(
      await send('sign-in/email', { email: secondEmail, password })
    );
    const canBind = async (sessionCookie) =>
      (await (await send(status, null, sessionCookie)).json()).canBind === true;
    assert.equal(await canBind(cookie), true);
    assert.equal(await canBind(secondCookie), true);
    await pg.query(
      "insert into membership_entitlement(id,user_id,level,expires_at) values ('paid',$1,'member', now()+interval '365 days')",
      [aid]
    );
    await pg.query(
      "insert into payment(id,price_id,type,interval,user_id,customer_id,status,period_end) values ('order','annual','subscription','year',$1,'customer','active',now()+interval '365 days')",
      [aid]
    );
    await pg.exec(
      "insert into xorpay_order_snapshot(payment_id,provider_order_id,amount_minor,currency) values ('order','test-order',36500,'CNY')"
    );
    await pg.query(
      "insert into onework_entitlement(id,user_id,knowledge_pack_id,monthly_quota,expires_at) values ('mcp',$1,'test-pack',2000,now()+interval '365 days')",
      [aid]
    );
    const membership = async () => ({
      membership: await getMembershipStatus(aid),
      orders: (await pg.query('select * from payment')).rows,
      snapshots: (await pg.query('select * from xorpay_order_snapshot')).rows,
      mcp: (await pg.query('select * from onework_entitlement')).rows,
    });
    const before = await membership();
    assert.equal(before.membership.isMember, true);
    assert.equal(before.snapshots[0].amount_minor, 36500);
    assert.equal(before.mcp[0].monthly_quota, 2000);
    const old = await receive(incoming('user-a', '登录', 160));
    assert.match(old, /^\d{10}$/);
    assert.equal(
      (await (await send(sign, { code: old })).json()).needsConfirmation,
      true
    );
    assert.equal((await pg.query('select id from "user"')).rows.length, 2);
    assert.equal(
      (await send(bind, { code: old, password }, cookie)).status,
      400
    );
    const binding = await receive(incoming('user-a', '绑定', 135));
    assert.equal(binding, await receive(incoming('user-a', '绑定', 135)));
    assert.equal((await send(sign, { code: old })).status, 400);
    assert.equal((await send(sign, { code: binding })).status, 400);
    assert.equal((await send(bind, { code: binding, password })).status, 401);
    assert.equal(
      (await send(bind, { code: binding, password: 'incorrect' }, cookie))
        .status,
      400
    );
    assert.equal(
      (
        await send(
          bind,
          { code: binding, password },
          cookie,
          'https://other.example.test'
        )
      ).status,
      403
    );
    assert.equal(
      (await send(bind, { code: binding, password }, cookie)).status,
      200
    );
    assert.equal(
      (await (await send(status, null, cookie)).json()).linked,
      true
    );
    assert.equal(await canBind(cookie), false);
    assert.equal(await canBind(secondCookie), true);
    assert.equal(await receive(incoming('user-a', '绑定', 135)), null);
    assert.equal(
      (await send(bind, { code: binding, password }, secondCookie)).status,
      400
    );
    const conflict = await receive(incoming('user-a', '绑定', 95, '87654'));
    assert.equal(
      (await send(bind, { code: conflict, password }, secondCookie)).status,
      409
    );
    const other = await receive(incoming('user-b', '绑定'));
    assert.equal(
      (await send(bind, { code: other, password }, cookie)).status,
      409
    );
    const login = await receive(incoming('user-a', '登录', 75));
    const results = await Promise.all([
      send(sign, { code: login }),
      send(sign, { code: login }),
    ]);
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 400]);
    const newCookie = cookies(results.find((x) => x.ok));
    const session = await (await send('get-session', null, newCookie)).json();
    assert.equal(session.user.id, aid);
    assert.equal(session.user.email, email);
    assert.equal(session.user.emailVerified, true);
    assert.deepEqual(
      await getMembershipStatus(session.user.id),
      before.membership
    );
    const again = await send('sign-in/email', { email, password });
    assert.equal((await again.json()).user.id, aid);
    assert.deepEqual(await membership(), before);
    console.log(
      'PASS: password recheck, binding conflicts, purpose isolation, retry/replay, parallel redemption, unchanged email, ID and membership'
    );
    const fresh = await receive(incoming('user-c', '登录', 60));
    const preview = await send(sign, { code: fresh });
    assert.equal(cookies(preview), '');
    assert.deepEqual(await preview.json(), { needsConfirmation: true });
    const registered = await send(sign, { code: fresh, confirmNew: true });
    assert.equal(registered.status, 200);
    assert.equal(await canBind(cookies(registered)), false);
    const newbie = (
      await (await send('get-session', null, cookies(registered))).json()
    ).user;
    assert.notEqual(newbie.id, aid);
    assert.equal(newbie.emailVerified, false);
    assert.equal(newbie.role, 'user');
    assert.equal((await getMembershipStatus(newbie.id)).isMember, false);
    assert.equal(
      (await send(sign, { code: fresh, confirmNew: true })).status,
      400
    );
    const secondLogin = await receive(incoming('user-a', '登录', 36, '234'));
    await pg.query('update "user" set email_verified=false where id=$1', [aid]);
    assert.equal((await send(sign, { code: secondLogin })).status, 403);
    await pg.query('update "user" set email_verified=true where id=$1', [aid]);
    assert.deepEqual(await membership(), before);
    console.log(
      'PASS: unchanged paid order, expiry, MCP quota, verification policy and independent new account'
    );
    process.env.WECHAT_OA_LOGIN_ENABLED = 'device';
    const unbound = await receive(incoming('user-e', '登录'));
    assert.equal(
      (await send(sign, { code: unbound, confirmNew: true })).status,
      403
    );
    const rebind = await receive(incoming('user-a', '绑定', 34, '3434'));
    const approval = await send(
      bind,
      { code: rebind, password },
      cookies(again)
    );
    assert.equal(approval.status, 200);
    const trust = cookies(approval);
    assert.match(trust, /__Host-oa-device=/);
    assert.equal(
      (await (await send(status, null, trust)).json()).trusted,
      true
    );
    const logout = await send('sign-out', {}, cookies(again) + '; ' + trust);
    assert.equal(logout.status, 200);
    assert.doesNotMatch(cookies(logout), /__Host-oa-device/);
    const trustedCode = await receive(incoming('user-a', '登录', 32, '3435'));
    assert.equal((await send(sign, { code: trustedCode })).status, 403);
    assert.equal(
      (await send(sign, { code: trustedCode }, trust + 'bad')).status,
      403
    );
    const stranger = await receive(incoming('user-c', '登录', 0, '2345'));
    assert.match(stranger, /^\d{10}$/);
    assert.equal((await send(sign, { code: stranger }, trust)).status, 403);
    const allowed = await send(sign, { code: trustedCode }, trust);
    assert.equal(allowed.status, 200);
    assert.equal(
      (await (await send('get-session', null, cookies(allowed))).json()).user
        .id,
      aid
    );
    assert.equal((await send(sign, { code: trustedCode }, trust)).status, 400);
    assert.deepEqual(await membership(), before);
    console.log(
      'PASS: trusted browser survives sign-out, no new user, wrong device or account blocked, existing member restored'
    );
    const secondId = (await bob.json()).user.id;
    const trialBinding = await receive(incoming('wx-bob', '绑定', 240));
    const enrolled = await send(
      bind,
      { code: trialBinding, password },
      secondCookie
    );
    assert.equal(enrolled.status, 200);
    const trialLogin = await receive(incoming('wx-bob', '登录', 205));
    assert.match(trialLogin, /^\d{10}$/);
    process.env.WECHAT_OA_LOGIN_ENABLED = 'bound';
    assert.deepEqual(await (await send(status)).json(), {
      enabled: true,
      linked: false,
      boundOnly: true,
      qrPath: qr,
    });
    assert.equal((await send(sign, { code: trialLogin })).status, 400);

    // Keep the same callback credentials and discard all browser cookies.
    const otherComputer = await receive(incoming('wx-bob', '登录', 165));
    const cleanLogin = await send(sign, { code: otherComputer });
    assert.equal(cleanLogin.status, 200);
    const cleanSession = await send('get-session', null, cookies(cleanLogin));
    assert.equal((await cleanSession.json()).user.id, secondId);
    assert.equal((await send(sign, { code: otherComputer })).status, 400);
    assert.deepEqual(await membership(), before);
    console.log(
      'PASS: same callback keys, fresh browser, existing identity, no login code reuse'
    );

    const oldLogin = await receive(incoming('wx-bob', '登录', 115));
    const oldBind = await receive(incoming('rotate-test', '绑定', 100));
    const oldRequest = incoming('wx-bob', '登录', 75);
    assert.match(oldLogin, /^\d{10}$/);
    assert.match(oldBind, /^\d{10}$/);
    token = randomBytes(16).toString('hex');
    key = randomBytes(32);
    process.env.WECHAT_OA_TOKEN = token;
    process.env.WECHAT_OA_ENCODING_AES_KEY = key
      .toString('base64')
      .slice(0, 43);
    assert.equal((await POST(oldRequest)).status, 403);
    assert.equal((await GET(new Request(challenge))).status, 403);
    assert.equal((await send(sign, { code: oldLogin })).status, 400);
    assert.equal(
      (await send(bind, { code: oldBind, password }, secondCookie)).status,
      400
    );
    const userCount = async () =>
      (await pg.query('select count(*) from "user"')).rows[0].count;
    const countBefore = await userCount();
    for (const confirmNew of [false, true]) {
      const code = await receive(
        incoming('unlinked-' + String(confirmNew), '登录')
      );
      const response = await send(sign, { code, confirmNew });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'OA_UNLINKED');
      assert.equal(cookies(response), '');
      assert.equal((await send(sign, { code })).status, 400);
    }
    assert.equal(await userCount(), countBefore);
    const signInAs = async (who, age, expectedId, browser = '') => {
      const code = await receive(incoming(who, '登录', age));
      const response = await send(sign, { code }, browser);
      assert.equal(response.status, 200);
      assert.doesNotMatch(cookies(response), /__Host-oa-device/);
      const signedIn = await (
        await send('get-session', null, cookies(response))
      ).json();
      assert.equal(signedIn.user.id, expectedId);
      assert.equal((await send(sign, { code })).status, 400);
    };
    await signInAs('wx-bob', 75, secondId);
    await signInAs('wx-bob', 35, secondId, trust);
    await signInAs('user-a', 2, aid);
    assert.deepEqual(await membership(), before);
    assert.equal(await userCount(), countBefore);
    console.log(
      'PASS: bound accounts on a new browser, prior browser proof ignored, no signup, key rotation invalidates only old codes, membership unchanged'
    );
    await receive(incoming('user-a', '绑定', 1));
    process.env.WECHAT_OA_LOGIN_ENABLED = '1';
    const expired = await receive(incoming('user-d', '登录'));
    await pg.exec(
      "update wechat_login_code set expires_at=now()-interval '1 minute'"
    );
    assert.equal((await send(sign, { code: expired })).status, 400);
    await pg.query('update "user" set banned=true where id=$1', [aid]);
    const denied = await receive(incoming('user-a', '登录', 0, '8877'));
    assert.match(denied, /^\d{10}$/);
    assert.equal((await send(sign, { code: denied })).status, 403);
    let last;
    for (let i = 0; i < 11; i++)
      last = await send(
        sign,
        { code: '0000000000' },
        '',
        origin,
        '198.51.100.1'
      );
    assert.equal(last.status, 429);
    console.log(
      'PASS: explicit new registration only, real session cookie, expiry, ban and rate limits'
    );
  } finally {
    await pg.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
