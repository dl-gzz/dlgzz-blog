import 'server-only';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';

type CheckoutTicket = {
  orderId: string;
  userId: string;
  qr: string;
  expiresAt: number;
};
const aad = Buffer.from('onework-xorpay-checkout-v1');

function key() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error('Checkout signing is not configured');
  return createHmac('sha256', secret).update(aad).digest();
}

export function sealCheckoutTicket(value: CheckoutTicket) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv, {
    authTagLength: 16,
  });
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString(
    'base64url'
  );
}

export function readCheckoutTicket(
  ticket: string,
  userId: string,
  orderId: string,
  now = Date.now()
) {
  if (!/^[A-Za-z0-9_-]{38,16000}$/.test(ticket)) return null;
  try {
    const bytes = Buffer.from(ticket, 'base64url');
    if (bytes.toString('base64url') !== ticket) return null;
    const cipher = createDecipheriv(
      'aes-256-gcm',
      key(),
      bytes.subarray(0, 12),
      { authTagLength: 16 }
    );
    cipher.setAAD(aad);
    cipher.setAuthTag(bytes.subarray(12, 28));
    const data: CheckoutTicket = JSON.parse(
      Buffer.concat([
        cipher.update(bytes.subarray(28)),
        cipher.final(),
      ]).toString('utf8')
    );
    if (
      data.userId !== userId ||
      data.orderId !== orderId ||
      !Number.isSafeInteger(data.expiresAt) ||
      data.expiresAt <= now ||
      typeof data.qr !== 'string' ||
      !data.qr ||
      data.qr.length > 8192
    )
      return null;
    return { qr: data.qr, expiresAt: data.expiresAt };
  } catch {
    return null;
  }
}
