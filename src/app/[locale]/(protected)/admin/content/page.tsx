import { ContentPanel } from '@/components/dashboard/content-panel';
import { canAccessHermesAdmin } from '@/lib/hermes-admin-access';
import { getSession } from '@/lib/server';
import { notFound } from 'next/navigation';

export default async function ContentPage() {
  if (!canAccessHermesAdmin((await getSession())?.user)) notFound();
  return <ContentPanel />;
}
