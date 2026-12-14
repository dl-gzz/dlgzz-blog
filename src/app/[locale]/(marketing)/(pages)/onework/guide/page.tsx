import { localeRedirect } from '@/i18n/navigation';
import { Routes } from '@/routes';

export default async function OneWorkGuidePage({
  params,
}: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return localeRedirect({ locale, href: Routes.OneWork });
}
