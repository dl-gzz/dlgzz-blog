import { listed, publication } from './content-state';
export const directoryTools = [
  {
    id: 'lovart',
    name: 'Lovart',
    url: 'https://lovart.ai/',
    category: 'AI设计',
    categoryEn: 'AI Design',
  },
];

export function articleTools(ids: string[] | undefined, directory: boolean) {
  return directoryTools.filter(
    (tool) => ids?.includes(tool.id) && (tool.id !== 'lovart' || directory)
  );
}

export function relatedArticles(
  id: string,
  posts: readonly {
    slugs: string[];
    data: { published: boolean; tools?: string[]; title: string; date: string };
  }[]
) {
  return posts
    .filter((p) => p.data.published && p.data.tools?.includes(id))
    .sort((a, b) => b.data.date.localeCompare(a.data.date))
    .map((p) => ({ title: p.data.title, href: '/blog/' + p.slugs.join('/') }));
}

export async function directoryTopics(query: string, origin: string) {
  const normalize = (s: string) =>
    s.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  if (/\bd\s*\d+/i.test(query.normalize('NFKC'))) return [];
  const tools = directoryTools.filter((tool) =>
    [tool.name, tool.category, tool.categoryEn].some((key) =>
      normalize(query).includes(normalize(key))
    )
  );
  if (!tools.length) return [];
  const { blogSource } = await import('./source');
  const posts = await listed(blogSource.getPages('zh'));
  const { directory } = await publication();
  return tools
    .map((tool) => ({
      id: tool.id,
      title: tool.name,
      resources: [
        ...(tool.id !== 'lovart' || directory
          ? [
              { type: 'website', title: tool.name + ' 官网', url: tool.url },
              {
                type: 'directory',
                title: '相关教程',
                url: new URL('/directory#' + tool.id, origin).href,
              },
            ]
          : []),
        ...relatedArticles(tool.id, posts)
          .slice(0, 3)
          .map((a) => ({
            type: 'article',
            title: a.title,
            url: new URL(a.href, origin).href,
          })),
      ],
    }))
    .filter((topic) => topic.resources.length);
}
