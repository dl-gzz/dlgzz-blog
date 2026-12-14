import Container from '@/components/layout/container';
import { OneWorkAccessPanel } from '@/components/onework/onework-access-panel';
import { LocaleLink } from '@/i18n/navigation';
import { constructMetadata } from '@/lib/metadata';
import { getUrlWithLocale } from '@/lib/urls/urls';
import { Routes } from '@/routes';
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
        ? 'Connect an agent to OneWorkOS'
        : '连接智能体 · OneWorkOS',
    description:
      locale === 'en'
        ? 'Check your account access, copy the WorkBuddy setup prompt and authorize it in your browser.'
        : '选择智能体，按提示添加 OneWorkOS、确认授权并测试连接。',
    canonicalUrl: getUrlWithLocale('/onework', locale),
  });
}

export default async function OneWorkPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ client?: string }>;
}) {
  const english = (await params).locale === 'en';
  const { client } = await searchParams;
  return (
    <Container className="theme-blue max-w-4xl space-y-7 px-4 py-10 sm:py-14">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {english ? 'Connect an agent' : '连接智能体'}
        </h1>
        <LocaleLink
          href={Routes.SettingsOneWork}
          className="text-sm font-medium text-primary hover:underline"
        >
          {english ? 'My membership' : '我的会员'} →
        </LocaleLink>
      </header>
      <OneWorkAccessPanel initialClient={client} />
    </Container>
  );
}
