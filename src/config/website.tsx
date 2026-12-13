import { PaymentTypes, PlanIntervals } from '@/payment/types';
import type { WebsiteConfig } from '@/types';

const oneWorkCreditPriceId =
  process.env.NEXT_PUBLIC_ONEWORK_CREDIT_PRICE_ID?.trim() || '';
const oneWorkCreditAmount = Number(
  process.env.NEXT_PUBLIC_ONEWORK_CREDIT_AMOUNT_MINOR || 0
);
const oneWorkCreditCount = Number(
  process.env.NEXT_PUBLIC_ONEWORK_CREDIT_COUNT || 0
);
const oneWorkCreditConfigured =
  oneWorkCreditPriceId.length > 0 &&
  Number.isSafeInteger(oneWorkCreditAmount) &&
  oneWorkCreditAmount > 0 &&
  Number.isSafeInteger(oneWorkCreditCount) &&
  oneWorkCreditCount > 0 &&
  oneWorkCreditCount <= 10_000_000;

/**
 * 独立工作者 website configuration
 *
 * docs:
 * https://mksaas.com/docs/config/website
 */
export const websiteConfig: WebsiteConfig = {
  metadata: {
    theme: {
      defaultTheme: 'default',
      enableSwitch: true,
    },
    mode: {
      defaultMode: 'system',
      enableSwitch: true,
    },
    images: {
      ogImage: '/og.png',
      logoLight: '/logo.png',
      logoDark: '/logo-dark.png',
    },
    social: {
      github: 'https://github.com/dl-gzz',
      twitter: '',
      blueSky: '',
      discord: '',
      mastodon: '',
      linkedin: '',
      youtube: '',
    },
  },
  features: {
    enableDiscordWidget: false,
    enableUpgradeCard: true,
    enableAffonsoAffiliate: false,
    enablePromotekitAffiliate: false,
  },
  routes: {
    defaultLoginRedirect: '/dashboard',
  },
  analytics: {
    enableVercelAnalytics: false,
    enableSpeedInsights: false,
  },
  auth: {
    enableEmailLogin: true,
    enableGoogleLogin: false,
    enableGithubLogin: false,
  },
  i18n: {
    defaultLocale: 'zh',
    locales: {
      en: {
        flag: '🇺🇸',
        name: 'English',
      },
      zh: {
        flag: '🇨🇳',
        name: '中文',
      },
    },
  },
  blog: {
    paginationSize: 6,
    relatedPostsSize: 3,
  },
  mail: {
    provider: 'smtp',
    fromEmail: 'OneWorkOS <395887347@qq.com>',
    supportEmail: '395887347@qq.com',
  },
  newsletter: {
    provider: 'resend',
    autoSubscribeAfterSignUp: false,
  },
  storage: {
    provider: 's3',
  },
  payment: {
    provider: 'xorpay', // Changed from 'stripe' to 'xorpay'
  },
  price: {
    plans: {
      free: {
        id: 'free',
        prices: [],
        isFree: true,
        isLifetime: false,
        // 保留免费方案标识，避免影响现有用户权限；不在会员页提供免费体验入口。
        disabled: true,
      },
      // 仅 365 元年卡可新购。保留月卡和旧年卡 ID，用于历史订单、回调与续期。
      pro: {
        id: 'pro',
        name: 'OneWorkOS 会员',
        prices: [
          {
            type: PaymentTypes.SUBSCRIPTION,
            priceId:
              process.env.NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY ||
              'xorpay_pro_monthly',
            amount: Number(
              process.env.NEXT_PUBLIC_PRO_MONTHLY_AMOUNT_CENTS || 1990
            ),
            currency: 'CNY',
            interval: PlanIntervals.MONTH,
            disabled: true,
          },
          {
            type: PaymentTypes.SUBSCRIPTION,
            priceId:
              process.env.NEXT_PUBLIC_STRIPE_PRICE_PRO_YEARLY ||
              'xorpay_pro_yearly',
            amount: Number(
              process.env.NEXT_PUBLIC_PRO_YEARLY_AMOUNT_CENTS || 9900
            ),
            currency: 'CNY',
            interval: PlanIntervals.YEAR,
            disabled: true,
          },
          {
            type: PaymentTypes.SUBSCRIPTION,
            priceId: 'xorpay_pro_yearly_365',
            amount: 36_500,
            currency: 'CNY',
            interval: PlanIntervals.YEAR,
          },
        ],
        isFree: false,
        isLifetime: false,
        recommended: true,
      },
      onework_credits: {
        id: 'onework_credits',
        name: 'OneWorkOS 调用次数包',
        prices: [
          {
            type: PaymentTypes.ONE_TIME,
            priceId: oneWorkCreditPriceId || 'onework_credits_unconfigured',
            amount: oneWorkCreditAmount,
            currency: 'CNY',
            usageCredits: oneWorkCreditCount,
            disabled: !oneWorkCreditConfigured,
          },
        ],
        isFree: false,
        isLifetime: false,
        disabled: !oneWorkCreditConfigured,
      },
    },
  },
};
