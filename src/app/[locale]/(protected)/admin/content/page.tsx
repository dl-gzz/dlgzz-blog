import { ContentPanel } from '@/components/dashboard/content-panel';
import { adminCatalog } from '@/lib/cms-resources';
import { cmsAdmin } from '@/lib/cms-auth';
import { notFound } from 'next/navigation';
export default async function ContentPage() {
  if (!(await cmsAdmin())) notFound();
  return <ContentPanel initial={await adminCatalog()} />;
}
