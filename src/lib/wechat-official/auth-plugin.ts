import 'server-only';

import type { getDb } from '@/db';
import { isWechatPlaceholder } from '@/lib/login-label';
import { reserveRequest, trustedClientAddress } from '@/lib/request-rate-limit';
import {
  APIError,
  createAuthEndpoint,
  getAuthoritativeSessionFromCtx,
  sensitiveSessionMiddleware,
} from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { isLinked, redeemCode } from './codes';
import { officialAccountConfig } from './protocol';

const code = z.string().regex(/^\d{10}$/);
const deviceCookie = '__Host-oa-device';
const deviceSeconds = 7 * 24 * 3600;

// A signed, expiring browser proof is independent of both callback secrets.
function deviceUser(value: string | false | null | undefined) {
  if (!value) return;
  const [prefix, expires, id, extra] = value.split(':');
  if (
    prefix === 'oa-device-v1' &&
    id &&
    extra === undefined &&
    Number.isSafeInteger(Number(expires)) &&
    Number(expires) > Date.now()
  )
    return id;
}

function checkRequest(
  request: Request | undefined,
  baseURL: string,
  userId?: string
) {
  const cfg = officialAccountConfig();
  if (!cfg) throw new APIError('NOT_FOUND');
  if (
    !request ||
    request.headers.get('origin') !== new URL(baseURL).origin ||
    request.headers.get('content-type')?.split(';')[0].trim() !==
      'application/json'
  ) {
    throw new APIError('FORBIDDEN');
  }
  if (
    !reserveRequest('oa:ip', trustedClientAddress(request), 10, 60_000)
      .allowed ||
    (userId && !reserveRequest('oa:account', userId, 5, 300_000).allowed) ||
    !reserveRequest('oa:total', 'all', 300, 60_000).allowed
  ) {
    throw new APIError('TOO_MANY_REQUESTS', {
      message: '操作频繁，请稍后再试。',
    });
  }
  return cfg;
}

function invalidCode() {
  return new APIError('BAD_REQUEST', {
    code: 'INVALID_OA_CODE',
    message: '验证码有误或已过期，请检查口令和最新验证码。',
  });
}

// Use the same adapter, session hooks and signed cookies as password sign-in.
export function wechatLogin(db: Awaited<ReturnType<typeof getDb>>) {
  return {
    id: 'wechat-official',
    endpoints: {
      wechatStatus: createAuthEndpoint(
        '/wechat/status',
        { method: 'GET' },
        async (ctx) => {
          ctx.setHeader('Cache-Control', 'private, no-store');
          const cfg = officialAccountConfig();
          if (!cfg) return ctx.json({ enabled: false });
          const current = await getAuthoritativeSessionFromCtx(ctx);
          const linked = current ? await isLinked(db, current.user.id) : false;
          // An anonymous visitor is not an unlinked email account. Only offer
          // binding to someone who can actually confirm their website password.
          const canBind =
            current &&
            !linked &&
            !isWechatPlaceholder(current.user.email) &&
            (!ctx.context.options.emailAndPassword?.requireEmailVerification ||
              current.user.emailVerified) &&
            !(
              'impersonatedBy' in current.session &&
              current.session.impersonatedBy
            ) &&
            !('banned' in current.user && current.user.banned) &&
            (
              await ctx.context.internalAdapter.findAccounts(current.user.id)
            ).some(
              (account) =>
                account.providerId === 'credential' && !!account.password
            );
          const trusted =
            cfg.deviceOnly &&
            deviceUser(await ctx.getSignedCookie(deviceCookie, cfg.secret));
          return ctx.json({
            enabled: true,
            linked,
            ...(canBind && { canBind: true }),
            qrPath: cfg.qrPath,
            ...(cfg.boundOnly && { boundOnly: true }),
            ...(cfg.deviceOnly && {
              deviceOnly: true,
              trusted: !!trusted && (!current || trusted === current.user.id),
            }),
          });
        }
      ),
      signInWechat: createAuthEndpoint(
        '/sign-in/wechat-code',
        {
          method: 'POST',
          body: z.object({ code, confirmNew: z.boolean().optional() }).strict(),
        },
        async (ctx) => {
          const cfg = checkRequest(ctx.request, ctx.context.baseURL);
          if (await getAuthoritativeSessionFromCtx(ctx))
            throw new APIError('CONFLICT');
          const result = await redeemCode(db, cfg, ctx.body.code, {
            purpose: 'login',
            confirmNew: ctx.body.confirmNew === true,
            trustedUserId: cfg.deviceOnly
              ? deviceUser(await ctx.getSignedCookie(deviceCookie, cfg.secret))
              : undefined,
          });
          if (result.state === 'untrusted')
            throw new APIError('FORBIDDEN', {
              code: 'OA_DEVICE',
              message: '请先用邮箱登录，在「设置 → 安全」确认本浏览器。',
            });
          if (result.state === 'unlinked')
            throw new APIError('FORBIDDEN', {
              code: 'OA_UNLINKED',
              message:
                '此微信尚未绑定。请先用邮箱登录，在「设置 → 安全」绑定微信。',
            });
          if (result.state === 'confirm')
            return ctx.json({ needsConfirmation: true });
          if (result.state !== 'ok') throw invalidCode();
          const adapter = ctx.context.internalAdapter;
          const user = await adapter.findUserById(result.userId);
          if (!user) throw invalidCode();
          // Never bypass an existing account's email verification requirement.
          if (
            ctx.context.options.emailAndPassword?.requireEmailVerification &&
            !user.emailVerified &&
            !isWechatPlaceholder(user.email)
          ) {
            throw new APIError('FORBIDDEN', {
              code: 'OA_VERIFY_EMAIL',
              message: '请先验证原账号的邮箱。',
            });
          }
          const session = await adapter.createSession(user.id);
          if (!session) throw new APIError('UNAUTHORIZED');
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ success: true });
        }
      ),
      bindWechat: createAuthEndpoint(
        '/wechat/bind',
        {
          method: 'POST',
          use: [sensitiveSessionMiddleware],
          body: z
            .object({ code, password: z.string().min(1).max(256) })
            .strict(),
        },
        async (ctx) => {
          const current = ctx.context.session;
          const userId = current.user.id;
          const cfg = checkRequest(ctx.request, ctx.context.baseURL, userId);
          if (
            ('impersonatedBy' in current.session &&
              current.session.impersonatedBy) ||
            ('banned' in current.user && current.user.banned)
          ) {
            throw new APIError('FORBIDDEN');
          }
          if (
            ctx.context.options.emailAndPassword?.requireEmailVerification &&
            !current.user.emailVerified
          ) {
            throw new APIError('FORBIDDEN', {
              code: 'OA_VERIFY_EMAIL',
              message: '请先验证原账号的邮箱。',
            });
          }
          const accounts =
            await ctx.context.internalAdapter.findAccounts(userId);
          const hash = accounts.find(
            (item) => item.providerId === 'credential'
          )?.password;
          if (
            !hash ||
            !(await ctx.context.password.verify({
              hash,
              password: ctx.body.password,
            }))
          ) {
            throw new APIError('BAD_REQUEST', {
              code: 'OA_PASSWORD',
              message: '请检查当前网站账号的密码。',
            });
          }
          const result = await redeemCode(db, cfg, ctx.body.code, {
            purpose: 'bind',
            userId,
          });
          if (result.state === 'conflict')
            throw new APIError('CONFLICT', {
              code: 'OA_CONFLICT',
              message: '该微信或网站账号已有绑定，无法覆盖。原账号及权益未变。',
            });
          if (result.state !== 'ok') throw invalidCode();
          if (cfg.deviceOnly)
            await ctx.setSignedCookie(
              deviceCookie,
              'oa-device-v1:' +
                (Date.now() + deviceSeconds * 1000) +
                ':' +
                userId,
              cfg.secret,
              {
                httpOnly: true,
                secure: true,
                sameSite: 'lax',
                path: '/',
                maxAge: deviceSeconds,
              }
            );
          return ctx.json({ success: true });
        }
      ),
    },
  };
}
