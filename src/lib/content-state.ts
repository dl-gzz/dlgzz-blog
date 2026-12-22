import { catalog } from './cms';
export async function publication() {
  const c = await catalog();
  return {
    article: [...(c.retiredPosts ?? []), ...c.items.filter((i) => i.legacy && !i.live).map((i) => i.id)],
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
>(posts: T[]) {
  const c = await catalog();
  return posts.flatMap((p) => {
    if (c.retiredPosts?.includes(p.slugs.join('/'))) return [];
    const i = c.items.find((i) => i.legacy && i.id === p.slugs.join('/'));
    if (!i) return [p];
    if (!i.live) return [];
    return [
      {
        ...p,
        data: {
          ...p.data,
          title: i.title,
          description: i.summary,
          image: i.cover ? '/api/cms-cover/' + i.cover : p.data.image,
          tools: i.links,
        },
      },
    ];
  });
}
