import { originalData } from '@/lib/cms-original';
import { catalog } from '@/lib/cms';
export const dynamic = 'force-dynamic';
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await catalog();
  const data = await originalData('/api/cms-original/' + (await params).id);
  return new Response(
    data ? Uint8Array.from(Buffer.from(data, 'base64')) : null,
    {
      status: data ? 200 : 404,
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    }
  );
}
