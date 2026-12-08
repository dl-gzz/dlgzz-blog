import assert from 'node:assert/strict';
import test from 'node:test';
import { SMTPProvider } from '../src/mail/provider/smtp';

const message = {
  to: 'reader@example.com',
  subject: 'Test message',
  html: '<p>Example content</p>',
};

function mockProvider(sendMail: (mail: { to: string }) => Promise<unknown>) {
  const provider = Object.create(SMTPProvider.prototype) as SMTPProvider;
  Object.assign(provider, {
    from: 'sender@example.com',
    transporter: { sendMail },
  });
  return provider;
}

test('reports success only when SMTP accepts the requested recipient', async () => {
  let calls = 0;
  const provider = mockProvider(async (mail) => {
    calls++;
    assert.equal(mail.to, message.to);
    return { accepted: ['Reader@example.com'], messageId: 'receipt' };
  });
  assert.deepEqual(await provider.sendRawEmail(message), {
    success: true,
    messageId: 'receipt',
  });
  assert.equal(calls, 1);
});

test('does not report delivery acceptance when no requested recipient was accepted', async () => {
  const provider = mockProvider(async () => ({
    accepted: ['someone-else@example.com'],
  }));
  assert.equal((await provider.sendRawEmail(message)).success, false);
});

test('does not return the upstream SMTP error body', async () => {
  const provider = mockProvider(async () => {
    throw Object.assign(new Error('private upstream text'), {
      responseCode: 550,
    });
  });
  assert.deepEqual(await provider.sendRawEmail(message), {
    success: false,
    error: 'SMTP send failed.',
  });
});
