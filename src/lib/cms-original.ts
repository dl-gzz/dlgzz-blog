import 'server-only';
import { getDb } from '@/db';
import { sql } from 'drizzle-orm';
import { storedImage } from './template-label';

export async function decodeOriginal(url: string) {
  const m = /^data:image\/(jpeg|webp|png);base64,/.exec(url);
  if (!m || url.length > 1400000) throw Error('image');
  const payload = url.slice(m[0].length);
  const buffer = Buffer.from(payload, 'base64');
  if (buffer.length > 1048576 || buffer.toString('base64') !== payload)
    throw Error('image');
  const type =
    buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      ? 'png'
      : buffer.subarray(0, 3).toString('hex') === 'ffd8ff'
        ? 'jpeg'
        : buffer.toString('ascii', 0, 4) === 'RIFF' &&
            buffer.toString('ascii', 8, 12) === 'WEBP'
          ? 'webp'
          : '';
  if (type !== m[1]) throw Error('image');
  // sharp 0.35.0 omits its bundled declarations from the exports map.
  const sharp: typeof import('../../node_modules/sharp/lib/index') = require('sharp');
  const result = await sharp(buffer, { limitInputPixels: 16000000 })
    .timeout({ seconds: 5 })
    .rotate()
    .resize({ width: 2400, withoutEnlargement: true })
    .webp({ quality: 92 })
    .toBuffer();
  if (result.length > 1048576) throw Error('image');
  return result;
}

export async function originalData(path: string, member = false) {
  if (!storedImage.test(path)) return;
  const [row] = await (
    await getDb()
  ).execute(sql`select encode(o.data,'base64') as payload from onework_private.cms_original o,
      onework_private.cms c, jsonb_array_elements(c.doc->'items') a
      where o.id::text=${path.split('/').pop()} and c.id=1
      and a->>'kind'='article' and a->>'live'='true' and not (a ? 'deletedAt')
      and a->>'premium' is distinct from 'true'
      and (not ${member}::boolean or a->>'mcp'='true')
      and (a->'originals' @> ${JSON.stringify([{url:path}])}::jsonb
        or a->'originals' @> ${JSON.stringify([{pages:[path]}])}::jsonb
        or exists(select 1 from jsonb_each_text(a->'inlineImages') ref where ref.value=${path} and position(${path} in (a->>'body'))>0))`);
  return row?.payload ? String(row.payload).replace(/\s/g, '') : undefined;
}
