import 'server-only';

import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { getDb } from '@/db';
import {
  wechatLoginCode as codes,
  wechatLoginIdentity as identities,
  user,
} from '@/db/schema';
import { and, eq, gt, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import type { OfficialConfig, Purpose, readMessage } from './protocol';

type DB = Awaited<ReturnType<typeof getDb>>;
type Message = NonNullable<ReturnType<typeof readMessage>>;

// Keep the identity stable, but never promote an outstanding trial code to
// a cross-device credential, or accept a code from before key rotation.
function codeKey(cfg: OfficialConfig) {
  return createHmac('sha256', cfg.secret)
    .update('wechat-oa:codes:v2:')
    .update(cfg.deviceOnly ? 'device' : cfg.boundOnly ? 'bound' : 'signup')
    .update(':')
    .update(cfg.token)
    .update(cfg.aesKey)
    .digest();
}

function digest(cfg: OfficialConfig, purpose: Purpose, code: string) {
  return createHmac('sha256', codeKey(cfg))
    .update(['wechat-oa:verify', cfg.appId, purpose, code].join(':'))
    .digest('hex');
}

export async function issueCode(db: DB, cfg: OfficialConfig, msg: Message) {
  const subject = createHash('sha256')
    .update(cfg.appId + ':' + msg.sender)
    .digest('hex');
  const { purpose, messageId } = msg;
  // The same WeChat delivery retry receives the same reply, never a fresh login.
  const raw = createHmac('sha256', codeKey(cfg))
    .update(
      ['wechat-oa:issue', subject, purpose, messageId, msg.created].join(':')
    )
    .digest();
  const code = String(raw.readUIntBE(0, 6) % 10_000_000_000).padStart(10, '0');
  const issuedAt = new Date(msg.created * 1000);
  const expiry = new Date(issuedAt.getTime() + 300_000);
  const values = {
    subject,
    purpose,
    issuedAt,
    expiresAt: expiry,
    digest: digest(cfg, purpose, code),
    usedAt: null,
  };
  await db
    .delete(codes)
    .where(lt(codes.expiresAt, sql`now() - interval '5 minutes'`));
  const [saved] = await db
    .insert(codes)
    .values(values)
    .onConflictDoUpdate({
      target: codes.subject,
      set: values,
      setWhere: and(
        lt(codes.issuedAt, issuedAt),
        or(
          ne(codes.purpose, purpose),
          lte(codes.issuedAt, new Date(issuedAt.getTime() - 30000))
        )
      ),
    })
    .returning({ subject: codes.subject });

  if (!saved) {
    const [previous] = await db
      .select({ digest: codes.digest, usedAt: codes.usedAt })
      .from(codes)
      .where(eq(codes.subject, subject));
    if (previous?.digest !== values.digest || previous.usedAt) {
      return '请勿重复操作。请在 30 秒后重新发送「登录」或「绑定」。';
    }
  }
  const keyword = purpose === 'login' ? '登录' : '绑定';
  return (
    '独立工作者' +
    keyword +
    '验证码：' +
    code +
    '\n5 分钟内有效，仅限本人在 www.dlgzz.com 使用，请勿转发。'
  );
}

export async function isLinked(db: DB, userId: string) {
  const [found] = await db
    .select({ userId: identities.userId })
    .from(identities)
    .where(eq(identities.userId, userId))
    .limit(1);
  return Boolean(found);
}

type Action =
  | { purpose: 'login'; confirmNew: boolean; trustedUserId?: string }
  | { purpose: 'bind'; userId: string };
type Result =
  | { state: 'invalid' | 'confirm' | 'conflict' | 'untrusted' | 'unlinked' }
  | { state: 'ok'; userId: string };

export function redeemCode(
  db: DB,
  cfg: OfficialConfig,
  code: string,
  action: Action
): Promise<Result> {
  return db.transaction(async (tx): Promise<Result> => {
    const [record] = await tx
      .select({ subject: codes.subject })
      .from(codes)
      .where(
        and(
          eq(codes.digest, digest(cfg, action.purpose, code)),
          eq(codes.purpose, action.purpose),
          isNull(codes.usedAt),
          gt(codes.expiresAt, sql`now()`)
        )
      )
      .for('update');
    if (!record) return { state: 'invalid' };
    const { subject } = record;
    const [existing] = await tx
      .select({ userId: identities.userId })
      .from(identities)
      .where(eq(identities.subject, subject));

    if (
      action.purpose === 'login' &&
      cfg.deviceOnly &&
      (!existing || existing.userId !== action.trustedUserId)
    ) {
      return { state: 'untrusted' };
    }
    if (
      action.purpose === 'login' &&
      !existing &&
      !cfg.boundOnly &&
      !action.confirmNew
    ) {
      return { state: 'confirm' };
    }
    await tx
      .update(codes)
      .set({ usedAt: new Date() })
      .where(eq(codes.subject, subject));
    if (action.purpose === 'bind') {
      if (cfg.deviceOnly && existing?.userId === action.userId)
        return { state: 'ok', userId: existing.userId };
      // The only allowed target is the authenticated website account. No transfers.
      const [linked] = await tx
        .insert(identities)
        .values({ subject, userId: action.userId })
        .onConflictDoNothing()
        .returning({ userId: identities.userId });
      return linked
        ? { state: 'ok', userId: linked.userId }
        : { state: 'conflict' };
    }
    if (existing) return { state: 'ok', userId: existing.userId };
    // Even an explicit confirmNew from an older client cannot opt into signup.
    if (cfg.boundOnly) return { state: 'unlinked' };

    // The schema requires a unique email. Never infer or mark a real address verified.
    const userId = randomUUID();
    const now = new Date();
    await tx.insert(user).values({
      id: userId,
      name: '微信用户',
      email: randomUUID() + '@wechat.invalid',
      emailVerified: false,
      role: 'user',
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(identities).values({ subject, userId });
    return { state: 'ok', userId };
  });
}
