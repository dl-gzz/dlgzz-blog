import {keywords} from './article-groups';
import { catalog, href, type Entry } from './cms';
export function articleTools(ids: string[] | undefined, sites: Entry[]) {
  return sites
    .filter((s) => ids?.includes(s.id))
    .map((s) => ({ ...s, name: s.title }));
}
export async function directoryTopics(query: string, origin: string) {
  if (!process.env.DATABASE_URL || /\bd\s*\d+/i.test(query)) return [];
  const norm = (s: string) =>
    s.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  const q = norm(query);
  if (q.length < 2) return [];
  const c = await catalog();
  const rows = c.items.filter((i) => i.live && !i.deletedAt && !i.premium && i.mcp !== false);
  return rows
    .filter((i) =>
      [i.title, ...keywords(i), i.url].some(
        (t) => t && (norm(t).includes(q) || q.includes(norm(t)))
      )
    )
    .slice(0, 5)
    .map((i) => ({
      id: i.id, grouping:i.grouping,tags:i.tags,
      title: i.title,
      resources: [
        ...(i.kind === 'site'
          ? [{ type: 'website', title: i.title + ' 官网', url: i.url }]
          : []),
        {
          type: i.kind === 'site' ? 'directory' : 'article',
          title: i.title,
          url: new URL(href(i), origin).href,
        },
        ...rows
          .filter((a) => a.links.includes(i.id) || i.links.includes(a.id))
          .slice(0, 3)
          .map((a) => ({
            type: a.kind === 'site' ? 'website' : 'article',
            title: a.title,
            url: a.url || new URL(href(a), origin).href,
          })),
      ],
    }));
}
