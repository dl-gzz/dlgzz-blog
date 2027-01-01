import { catalog } from '@/lib/cms';
import { publicArticles } from '@/lib/content-state';
const sharp: typeof import(
  '../../../../../../../node_modules/sharp/lib/index'
) = require('sharp');

export async function GET(
  _: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const colors = publicArticles(await catalog()).find(
    (a) => a.id === slug
  )?.palette;
  const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'image/png' };
  if (colors?.length !== 3 || !colors.every((c) => /^#[a-f0-9]{6}$/i.test(c)))
    return new Response(null, { status: 404, headers });
  const pixels = Buffer.from(colors.map((c) => c.slice(1)).join(''), 'hex');
  const png = await sharp(pixels, { raw: { width: 3, height: 1, channels: 3 } })
    .resize(480, 270, { fit: 'fill', kernel: 'nearest' })
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), { headers });
}
