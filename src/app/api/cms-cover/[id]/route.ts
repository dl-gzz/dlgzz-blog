import { catalog } from '@/lib/cms';
import { cmsAdmin } from '@/lib/cms-auth';
import { getDb } from '@/db';
import { sql } from 'drizzle-orm';
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const row = (await catalog()).items.find((i) => i.cover === id);
  if (!row || (!row.live && !(await cmsAdmin())))
    return new Response(null, { status: 404 });
  const [r] = await (await getDb()).execute(
    sql`select data from onework_private.cms_cover where id=${id}`
  );
  return new Response(new Uint8Array(r.data as Buffer), {
    headers: {
      'Content-Type': 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private,no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
