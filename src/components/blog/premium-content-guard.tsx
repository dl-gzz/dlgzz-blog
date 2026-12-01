import AllPostsButton from '@/components/blog/all-posts-button';
import { PremiumBadge } from '@/components/blog/premium-badge';
import { Button } from '@/components/ui/button';
import { LocaleLink, getLocalePathname } from '@/i18n/navigation';
import { formatDate } from '@/lib/formatter';
import { CalendarIcon, LockIcon } from 'lucide-react';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

// Strict allowlist: this server component never takes children, MDX, raw
// markdown, or a post object. Preview text is expressly published by the author.
type PremiumArticlePreviewProps = {
  title: string;
  preview?: string;
  date: string;
  slug: string;
  locale: Locale;
};

export async function PremiumArticlePreview({
  title,
  preview,
  date,
  slug,
  locale,
}: PremiumArticlePreviewProps) {
  const t = await getTranslations({ locale, namespace: 'Blog' });
  const callbackUrl = getLocalePathname({ href: `/blog/${slug}`, locale });
  return (
    <article className="mx-auto w-full max-w-3xl space-y-8">
      <header className="space-y-4">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <CalendarIcon className="size-4" aria-hidden />
          <time dateTime={date}>{formatDate(new Date(date))}</time>
          <PremiumBadge />
        </div>
        <h1 className="text-4xl font-bold">{title}</h1>
      </header>
      {preview && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {t('publicPreview')}
          </h2>
          <p className="whitespace-pre-line text-lg leading-relaxed">
            {preview}
          </p>
        </section>
      )}
      <section className="space-y-4 rounded-xl border bg-card p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <LockIcon className="size-5" aria-hidden />
          {t('premiumContentTitle')}
        </h2>
        <p className="text-muted-foreground">
          {t('premiumContentDescription')}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <LocaleLink href="/pricing">{t('upgradeToPremium')}</LocaleLink>
          </Button>
          <Button asChild variant="outline">
            <LocaleLink
              href={{ pathname: '/auth/login', query: { callbackUrl } }}
            >
              {t('signInToRead')}
            </LocaleLink>
          </Button>
        </div>
      </section>
      <AllPostsButton />
    </article>
  );
}
