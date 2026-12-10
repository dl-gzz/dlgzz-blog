import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { SMTPProvider } from '../src/mail/provider/smtp';
import { resolveDownloadFile } from '../src/lib/download-policy';
import { isBridgeAuthorized } from '../src/lib/hermes-bridge-security';
import { canAccessHermesAdmin } from '../src/lib/hermes-admin-access';
import { requireOwnedHermesAssistant } from '../src/lib/hermes-assistant-access';
import { deriveOneWorkRefreshSuccessor } from '../src/lib/onework-refresh-pair';
import { trustedClientAddress } from '../src/lib/request-rate-limit';

test('registration sends one verification message, verifies, then permits login', async () => {
  const origin = 'https://register.example.test';
  const sent: { to: string; html: string }[] = [];
  const smtp = Object.create(SMTPProvider.prototype) as SMTPProvider;
  Object.assign(smtp, {
    from: 'site@example.test',
    transporter: { sendMail: async (mail: { to: string; html: string }) => {
      sent.push(mail);
      return { accepted: [mail.to] };
    } },
  });
  const store = { user: [], account: [], session: [], verification: [] };
  const auth = betterAuth({
    baseURL: origin,
    secret: 'synthetic-verification-secret-used-only-by-this-test',
    database: memoryAdapter(store),
    rateLimit: { enabled: false },
    emailAndPassword: { enabled: true, requireEmailVerification: true },
    emailVerification: {
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        assert.equal(new URL(url).origin, origin);
        const result = await smtp.sendRawEmail({ to: user.email, subject: 'Verify', html: url });
        assert.equal(result.success, true);
      },
    },
  });
  const login = { email: 'reader@example.test', password: 'fixture-password-not-a-real-credential' };
  const request = (operation: string, data: unknown) =>
    auth.handler(new Request(origin + '/api/auth/' + operation, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    }));
  const signup = await request('sign-up/email', { ...login, name: 'Fixture Reader' });
  assert.equal(signup.status, 200);
  assert.equal((await signup.json()).token, null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, login.email);
  assert.equal((await request('sign-in/email', login)).status, 403);
  const verified = await auth.handler(new Request(sent[0].html));
  assert.equal(verified.status, 302);
  assert.equal(new URL(verified.headers.get('location')!, origin).origin, origin);
  assert.equal((await request('sign-in/email', login)).status, 200);
});

test('file permissions come from server-owned directories only', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'dlgzz-file-policy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [key, location, expected] of [
    ['manual.txt', 'public/files', 'public'],
    ['members/guide.txt', 'private-files', 'member'],
    ['pack.txt', 'private-files', 'premium'],
  ] as const) {
    const fixture = path.join(root, location, key);
    await mkdir(path.dirname(fixture), { recursive: true });
    await writeFile(fixture, 'test fixture');
    assert.equal((await resolveDownloadFile(root, key))?.access, expected);
  }
  assert.equal(await resolveDownloadFile(root, 'not-present.txt'), null);
});

test('Hermes authorization rejects missing credentials without blocking an authorized bridge', () => {
  assert.equal(isBridgeAuthorized({}, '/health', '', ''), false);
  assert.equal(isBridgeAuthorized({ authorization: 'Bearer fixture' }, '/health', 'fixture', ''), true);
  assert.equal(isBridgeAuthorized({ authorization: 'Bearer learning' }, '/health', 'fixture', 'learning'), false);
  assert.equal(canAccessHermesAdmin({ role: 'user', email: 'test@example.test', emailVerified: false }), false);
});

test('Hermes ownership comes from the bridge and fails closed when unavailable', async (t) => {
  const originalUrl = process.env.HERMES_BRIDGE_URL;
  const originalToken = process.env.HERMES_BRIDGE_TOKEN;
  process.env.HERMES_BRIDGE_URL = 'http://bridge.example.test';
  process.env.HERMES_BRIDGE_TOKEN = 'offline-fixture-only';
  t.after(() => {
    if (originalUrl === undefined) delete process.env.HERMES_BRIDGE_URL;
    else process.env.HERMES_BRIDGE_URL = originalUrl;
    if (originalToken === undefined) delete process.env.HERMES_BRIDGE_TOKEN;
    else process.env.HERMES_BRIDGE_TOKEN = originalToken;
  });
  let available = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).pathname, '/admin/assistants');
    assert.equal(options.redirect, 'error');
    return available ? Response.json({
      success: true, assistants: [{ assistantId: 'fixture-assistant', userId: 'owner' }],
    }) : Response.json({ success: false }, { status: 503 });
  });
  assert.equal(await requireOwnedHermesAssistant('fixture-assistant', { id: 'owner' }), null);
  assert.equal((await requireOwnedHermesAssistant('fixture-assistant', { id: 'another-user' }))?.status, 404);
  available = false;
  assert.equal((await requireOwnedHermesAssistant('fixture-assistant', { id: 'owner' }))?.status, 503);
});

test('retry derives the same private token pair; a different rotation uses distinct credentials', () => {
  const parent = 'test-parent-not-a-real-token';
  const pair = deriveOneWorkRefreshSuccessor(parent, 'rotation-one');
  assert.deepEqual(deriveOneWorkRefreshSuccessor(parent, 'rotation-one'), pair);
  assert.notEqual(deriveOneWorkRefreshSuccessor(parent, 'rotation-two').refreshToken, pair.refreshToken);
  assert.notEqual(deriveOneWorkRefreshSuccessor('another-fixture', 'rotation-one').accessToken, pair.accessToken);
  assert.notEqual(pair.refreshToken, pair.accessToken);
});

test('count requests by the trusted ingress peer or the single unknown bucket', () => {
  assert.equal(trustedClientAddress({ headers: new Headers({
    'x-real-ip': '192.0.2.10',
    'x-forwarded-for': '192.0.2.11',
  }) }), '192.0.2.10');
  assert.equal(trustedClientAddress({ headers: new Headers() }), 'unknown');
});
