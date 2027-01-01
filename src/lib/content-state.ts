import { catalog, type Catalog, type Entry } from './cms';
import { shortCode } from './article-id';
import { BLOG_COLUMNS, BLOG_SUBCATEGORIES } from './blog-columns';

export function publicArticles(c: Catalog) {
  return c.items.filter(
    (a) =>
      a.kind === 'article' && !a.legacy && a.live && !a.deletedAt && !a.premium
  );
}

export function matchesArticle(
  query: string,
  title: string,
  description: string,
  tags: string[] = [],
  body = ''
) {
  const key = shortCode(query.trim()).toLowerCase();
  return [title, description, ...tags, body].some((value) =>
    shortCode(value).toLowerCase().includes(key)
  );
}

export function articleColumn(a: Entry) {
  const tagged = (item: { id: string; name: string }) =>
    a.tags.some((t) => t === item.name || t === item.id);
  const sub = BLOG_SUBCATEGORIES.find(tagged);
  return {
    column: sub?.column ?? BLOG_COLUMNS.find(tagged)?.id,
    subcategory: sub?.id,
  };
}
export async function publication() {
  const c = await catalog();
  return {
    article: [
      ...(c.retiredPosts ?? []),
      ...c.items.filter((i) => i.legacy && !i.live).map((i) => i.id),
    ],
    directory: c.items.filter((i) => i.kind === 'site' && i.live),
  };
}
export function visiblePost(p: { slugs: string[] }, hidden: string[]) {
  return !hidden.includes(p.slugs.join('/'));
}
export async function listed<
  T extends {
    slugs: string[];
    data: { title: string; description?: string; image: string };
  },
>(posts: T[], snapshot?: Catalog): Promise<Array<T & {data:{syncedMarkdown?:string; groupLabel?:string}}>> {
  const c = snapshot ?? (await catalog());
  return posts.flatMap((p) => {
    if (c.retiredPosts?.includes(p.slugs.join('/'))) return [];
    const i = c.items.find((i) => i.legacy && i.id === p.slugs.join('/'));
    if (!i) return [p];
    if (!i.live||i.deletedAt) return [];
    return [
      {
        ...p,
        data: {
          ...p.data,
          title: i.title,
          groupLabel:i.grouping?[i.grouping.section,i.grouping.series,...i.tags].join(' · '):undefined,
          syncedMarkdown: i.body || undefined,
          description: i.summary,
          image: i.cover ? '/api/cms-cover/' + i.cover : p.data.image,
          tools: i.links,
        },
      },
    ];
  });
}
