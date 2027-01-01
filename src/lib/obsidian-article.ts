import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { catalog, mutate, href } from './cms';
import { articleId, shortCode } from './article-id';
import { readBlogMarkdown } from './blog-markdown';
import { blogSource } from '@/lib/source';

export const editable = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^\r\n]+$/),
    summary: z.string().max(600),
    body: z.string().trim().min(1).max(80000),
  })
  .strict();
const request = z.discriminatedUnion('action', [
  z
    .object({ action: z.literal('pull'), key: z.string().min(1).max(200) })
    .strict(),
  z
    .object({
      action: z.literal('sync'),
      key: z.string().min(1).max(200),
      revision: z.string().length(64),
      text: editable,
    })
    .strict(),
]);
export const widgets = (s: string) =>
  s.match(/^<(?:CoursewareLaunch id="[a-z0-9-]+"|QuoteDownload) \/>$/gm) ?? [];
export const digest = (v: unknown) =>
  createHash('sha256').update(JSON.stringify(v)).digest('hex');

export async function syncArticle(
  input: unknown
): Promise<{
  id: string;
  path: string;
  revision: string;
  text: z.infer<typeof editable>;
}> {
  const op = request.parse(input);
  const c = await catalog();
  const a = c.items.find(
    (x) =>
      x.kind === 'article' &&
      (x.id === op.key ||
        href(x) === op.key ||
        (/^d\d{2,}$/i.test(op.key) &&
          articleId(op.key) &&
          articleId(x.title) === articleId(op.key)))
  );
  if (
    !a ||
    a.deletedAt ||
    a.premium ||
    !a.live ||
    c.retiredPosts?.includes(a.id)
  )
    throw Error('unavailable');
  if (a.legacy) {
    const source = blogSource.getPage([a.id], 'zh');
    if (!source?.data.published || source.data.premium)
      throw Error('unavailable');
  }
  const body = a.body || (a.legacy ? await readBlogMarkdown('zh', a.id) : '');
  if (
    a.legacy &&
    /^(?:<(?!CoursewareLaunch |QuoteDownload )|import |export )/m.test(body)
  )
    throw Error('unsupported');
  const text = editable.parse({
    title: shortCode(a.title),
    summary: a.summary,
    body,
  });
  const revision = digest([a, body]);
  const result = { id: a.id, path: href(a), revision, text };
  if (op.action === 'pull' || digest(text) === digest(op.text)) return result;
  if (op.revision !== revision) throw Error('stale');
  const v = op.text;
  if (
    articleId(v.title) !== articleId(a.title) ||
    (articleId(a.title) &&
      !shortCode(v.title).startsWith(shortCode(articleId(a.title)))) ||
    JSON.stringify(widgets(body)) !== JSON.stringify(widgets(v.body)) ||
    /\[\[|%%|<!--|(?:file|obsidian):\/\/|\/Users\//i.test(
      [v.title, v.summary, v.body].join('\n')
    ) ||
    /^---\s*\n/.test(v.body) ||
    JSON.stringify(body.match(/!\[[^\]]*\]\([^)]+\)/g)) !==
      JSON.stringify(v.body.match(/!\[[^\]]*\]\([^)]+\)/g))
  )
    throw Error('invalid');
  const title = v.title === text.title ? a.title : v.title;
  await mutate(
    {
      action: 'save',
      id: a.id,
      version: c.version,
      entry: { ...a, ...v, title },
    },
    undefined,
    a.legacy ? v.body : undefined
  );
  const after = await syncArticle({ action: 'pull', key: a.id });
  if (digest(after.text) !== digest({ ...v, title: shortCode(v.title) }))
    throw Error('stale');
  return after;
}
