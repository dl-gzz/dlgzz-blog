import { websiteConfig } from '@/config/website';
import { getDb } from '@/db/index';
import { defaultMessages } from '@/i18n/messages';
import { LOCALE_COOKIE_NAME, routing } from '@/i18n/routing';
import { getLocalClientOrigin } from '@/lib/local-client-origin';
import { sendEmail } from '@/mail';
import { subscribe } from '@/newsletter';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { membershipEntitlement, oneworkEntitlement, payment } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin } from 'better-auth/plugins';
import { parse as parseCookies } from 'cookie';
import type { Locale } from 'next-intl';
import { getBaseUrl, getUrlWithLocaleInCallbackUrl } from './urls/urls';

function normalizeTrustedOrigin(value: string) {
  try {
    const url = new URL(value);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function getTrustedOrigins(_request?: Request) {
  const envOrigins = (process.env.AUTH_TRUSTED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // Never trust Host/X-Forwarded-* from an arbitrary request. Production
  // aliases must be explicitly configured through AUTH_TRUSTED_ORIGINS.
  return Array.from(
    new Set(
      [
        getBaseUrl(),
        getLocalClientOrigin(),
        ...(process.env.NODE_ENV !== 'production'
          ? ['http://localhost:3000', 'http://127.0.0.1:3000']
          : []),
        ...envOrigins,
      ]
        .map(normalizeTrustedOrigin)
        .filter((origin): origin is string => Boolean(origin))
    )
  );
}

const socialProviders = {
  ...(websiteConfig.auth.enableGithubLogin &&
  process.env.GITHUB_CLIENT_ID &&
  process.env.GITHUB_CLIENT_SECRET
    ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID,
          clientSecret: process.env.GITHUB_CLIENT_SECRET,
        },
      }
    : {}),
  ...(websiteConfig.auth.enableGoogleLogin &&
  process.env.GOOGLE_CLIENT_ID &&
  process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        },
      }
    : {}),
};

const trustedSocialProviders = Object.keys(socialProviders);

/**
 * Better Auth configuration
 *
 * docs:
 * https://mksaas.com/docs/auth
 * https://www.better-auth.com/docs/reference/options
 */
export const auth = betterAuth({
  baseURL: getBaseUrl(),
  trustedOrigins: getTrustedOrigins,
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === '/delete-user' &&
          (typeof ctx.body?.password !== 'string' || !ctx.body.password)) {
        throw new APIError('BAD_REQUEST', { message: '请输入当前密码以确认删除账号' });
      }
    }),
  },
  appName: defaultMessages.Metadata.name,
  database: drizzleAdapter(await getDb(), {
    provider: 'pg', // or "mysql", "sqlite"
  }),
  session: {
    // https://www.better-auth.com/docs/concepts/session-management#cookie-cache
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60, // Cache duration in seconds
    },
    // https://www.better-auth.com/docs/concepts/session-management#session-expiration
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    // https://www.better-auth.com/docs/concepts/session-management#session-freshness
    // https://www.better-auth.com/docs/concepts/users-accounts#authentication-requirements
    // disable freshness check for user deletion
    freshAge: 0 /* 60 * 60 * 24 */,
  },
  emailAndPassword: {
    enabled: true,
    // https://www.better-auth.com/docs/concepts/email#2-require-email-verification
    requireEmailVerification: isEmailVerificationRequired(),
    // https://www.better-auth.com/docs/authentication/email-password#forget-password
    async sendResetPassword({ user, url }, request) {
      const locale = getLocaleFromRequest(request);
      const localizedUrl = getUrlWithLocaleInCallbackUrl(url, locale);

      const sent = await sendEmail({
        to: user.email,
        template: 'forgotPassword',
        context: {
          url: localizedUrl,
          name: user.name,
        },
        locale,
      });

      if (!sent) {
        throw new Error('重置密码邮件发送失败，请稍后重试或联系支持人员。');
      }
    },
  },
  emailVerification: {
    // https://www.better-auth.com/docs/concepts/email#auto-signin-after-verification
    autoSignInAfterVerification: true,
    // https://www.better-auth.com/docs/authentication/email-password#require-email-verification
    sendVerificationEmail: async ({ user, url, token }, request) => {
      const locale = getLocaleFromRequest(request);
      const localizedUrl = getUrlWithLocaleInCallbackUrl(url, locale);

      const sent = await sendEmail({
        to: user.email,
        template: 'verifyEmail',
        context: {
          url: localizedUrl,
          name: user.name,
        },
        locale,
      });
      if (!sent) {
        throw new Error('验证邮件发送失败，请稍后重试或联系支持人员。');
      }
    },
  },
  socialProviders,
  account: {
    // https://www.better-auth.com/docs/concepts/users-accounts#account-linking
    accountLinking: {
      enabled: true,
      trustedProviders: trustedSocialProviders,
    },
  },
  user: {
    // https://www.better-auth.com/docs/concepts/database#extending-core-schema
    additionalFields: {
      customerId: {
        type: 'string',
        required: false,
        input: false,
      },
    },
    // https://www.better-auth.com/docs/concepts/users-accounts#delete-user
    deleteUser: {
      enabled: true,
      async beforeDelete(account) {
        const db = await getDb();
        const records = await Promise.all([
          db.select({ id: payment.id }).from(payment).where(eq(payment.userId, account.id)).limit(1),
          db.select({ id: membershipEntitlement.id }).from(membershipEntitlement).where(eq(membershipEntitlement.userId, account.id)).limit(1),
          db.select({ id: oneworkEntitlement.id }).from(oneworkEntitlement).where(eq(oneworkEntitlement.userId, account.id)).limit(1),
        ]);
        if (records.some((items) => items.length > 0)) {
          throw new APIError('FORBIDDEN', { message: '此账号有关联支付或权益记录，请联系客服办理删除。' });
        }
      },
    },
  },
  databaseHooks: {
    // https://www.better-auth.com/docs/concepts/database#database-hooks
    user: {
      create: {
        after: async (user) => {
          // Auto subscribe user to newsletter after sign up if enabled in website config
          if (user.email && websiteConfig.newsletter.autoSubscribeAfterSignUp) {
            try {
              const subscribed = await subscribe(user.email);
              if (!subscribed) {
                console.error(
                  `Failed to subscribe user ${user.email} to newsletter`
                );
              } else {
                console.log(`User ${user.email} subscribed to newsletter`);
              }
            } catch (error) {
              console.error('Newsletter subscription error:', error);
            }
          }
        },
      },
    },
  },
  plugins: [
    // https://www.better-auth.com/docs/plugins/admin
    // support user management, ban/unban user, manage user roles, etc.
    admin({
      // https://www.better-auth.com/docs/plugins/admin#default-ban-reason
      // defaultBanReason: 'Spamming',
      defaultBanExpiresIn: undefined,
      bannedUserMessage:
        'You have been banned from this application. Please contact support if you believe this is an error.',
    }),
  ],
  onAPIError: {
    // https://www.better-auth.com/docs/reference/options#onapierror
    errorURL: '/auth/error',
    onError: (error, ctx) => {
      console.error('auth error:', error);
    },
  },
});

function isEmailVerificationRequired() {
  const value = (process.env.AUTH_REQUIRE_EMAIL_VERIFICATION || '')
    .trim()
    .toLowerCase();

  if (['1', 'true', 'yes', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'off'].includes(value)) return false;

  return false;
}

/**
 * Gets the locale from a request by parsing the cookies
 * If no locale is found in the cookies, returns the default locale
 *
 * @param request - The request to get the locale from
 * @returns The locale from the request or the default locale
 */
export function getLocaleFromRequest(request?: Request): Locale {
  const cookies = parseCookies(request?.headers.get('cookie') ?? '');
  return routing.locales.find((locale) => locale === cookies[LOCALE_COOKIE_NAME]) ?? routing.defaultLocale;
}
