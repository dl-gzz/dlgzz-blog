import Container from '@/components/layout/container';
import { MembershipPanel } from '@/components/membership/membership-panel';
import { OneWorkAccessPanel } from '@/components/onework/onework-access-panel';
import { LocaleLink } from '@/i18n/navigation';
import { constructMetadata } from '@/lib/metadata';
import { getUrlWithLocale } from '@/lib/urls/urls';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata | undefined> {
  const { locale } = await params;
  return constructMetadata({
    title:
      locale === 'en'
        ? 'OneWorkOS membership and MCP setup'
        : 'OneWorkOS 会员与 WorkBuddy 连接',
    description:
      locale === 'en'
        ? 'Check your account access, copy the WorkBuddy setup prompt and authorize it in your browser.'
        : '确认账号权益，复制 WorkBuddy 接入提示，从客户端发起网页授权，无需 API Key。',
    canonicalUrl: getUrlWithLocale('/onework', locale),
  });
}

export default async function OneWorkPage({
  params,
}: { params: Promise<{ locale: Locale }> }) {
  const english = (await params).locale === 'en';
  return (
    <Container className="px-4 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="space-y-3">
          <p className="text-sm font-medium text-primary">OneWorkOS</p>
          <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
            {english
              ? 'Connect your AI client to OneWorkOS'
              : '连接你的 AI 客户端到 OneWorkOS'}
          </h1>
          <p className="max-w-3xl text-lg leading-8 text-muted-foreground">
            {english
              ? 'With an active membership or search credits, copy the setup prompt into WorkBuddy and approve the connection in your browser.'
              : '会员有效或次数包有余额，就可以复制接入提示给 WorkBuddy，从客户端发起网页授权。不需要下载 ZIP，也不用复制 API Key。'}
          </p>
          <LocaleLink
            className="text-primary underline"
            href="/docs/workbuddy-connection"
          >
            {english
              ? 'Read the WorkBuddy setup guide'
              : '查看 WorkBuddy 接入教程'}
          </LocaleLink>
        </div>
        <MembershipPanel />
        <OneWorkAccessPanel showRedeem={false} />
      </div>
    </Container>
  );
}
