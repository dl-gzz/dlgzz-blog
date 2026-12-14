import { DashboardHeader } from '@/components/dashboard/dashboard-header';
import { Button } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/navigation';
import { Routes } from '@/routes';
import { getTranslations } from 'next-intl/server';

export default async function OneWorkSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = await getTranslations('Dashboard.settings');
  const avatar = await getTranslations('Marketing.avatar');
  return (
    <>
      <DashboardHeader
        breadcrumbs={[
          { label: t('title'), isCurrentPage: false },
          { label: avatar('membership'), isCurrentPage: true },
        ]}
      />
      <div className="theme-blue mx-auto w-full max-w-4xl space-y-6 px-4 py-8 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight">
            {avatar('membership')}
          </h1>
          <Button asChild variant="outline">
            <LocaleLink href={Routes.OneWork}>{avatar('connect')}</LocaleLink>
          </Button>
        </div>
        {children}
      </div>
    </>
  );
}
