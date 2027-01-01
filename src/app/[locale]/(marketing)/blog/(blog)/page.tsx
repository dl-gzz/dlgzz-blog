import {GroupIndex} from '@/components/blog/group-index';
import { catalog, href } from '@/lib/cms';
import {shortCode} from '@/lib/article-id';
import { listed } from '@/lib/content-state';
import BlogGridWithPagination from '@/components/blog/blog-grid-with-pagination';
import { websiteConfig } from '@/config/website';
import { LOCALES } from '@/i18n/routing';
import { constructMetadata } from '@/lib/metadata';
import { blogSource } from '@/lib/source';
import { getUrlWithLocale } from '@/lib/urls/urls';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: BlogPageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  const pt = await getTranslations({ locale, namespace: 'BlogPage' });

  return constructMetadata({
    title: `${pt('title')} | ${t('title')}`,
    description: pt('description'),
    canonicalUrl: getUrlWithLocale('/blog', locale),
  });
}

interface BlogPageProps {
  params: Promise<{
    locale: Locale;
  }>;
}

export default async function BlogPage({ params }: BlogPageProps) {
  const { locale } = await params;
  const localePosts = await listed(blogSource.getPages(locale));
  const publishedPosts = localePosts.filter((post) => post.data.published);
  const sortedPosts = publishedPosts.sort((a, b) => {
    return new Date(b.data.date).getTime() - new Date(a.data.date).getTime();
  });
  const snapshot=await catalog();
  const added = snapshot.items.filter(
    (i) => i.kind === 'article' && !i.legacy && i.live
  );
  const currentPage = 1;
  const blogPageSize = websiteConfig.blog.paginationSize;
  const paginatedLocalePosts = sortedPosts.slice(
    (currentPage - 1) * blogPageSize,
    currentPage * blogPageSize
  );
  const totalPages = Math.ceil(sortedPosts.length / blogPageSize);

  return (
    <>
      <GroupIndex rows={snapshot.items.flatMap(i=>i.kind==='article'&&i.live&&!i.deletedAt&&!i.premium&&i.grouping?[{title:shortCode(i.title),url:href(i),grouping:i.grouping,tags:i.tags}]:[])}/>
      {added.length > 0 && (
        <div className="mb-8 grid gap-6 md:grid-cols-3">
          {added.map((a) => (
            <a key={a.id} className="rounded-xl border p-5" href={href(a)}>
              {a.cover ? (
                <img
                  alt=""
                  className="mb-4 aspect-video rounded-lg object-cover"
                  src={'/api/cms-cover/' + a.cover}
                />
              ) : !a.premium && a.palette?.length === 3 ? (
                <div
                  role="img"
                  aria-label={`配色：${a.palette.join('、')}`}
                  className="mb-4 grid aspect-video grid-cols-3 overflow-hidden rounded-lg ring-1 ring-black/5"
                >
                  {a.palette.map((color, index) => (
                    <span key={index} style={{ backgroundColor: color }} />
                  ))}
                </div>
              ) : null}
              <h2 className="my-2 text-xl font-semibold">{shortCode(a.title)}</h2>
              {shortCode(a.summary)}
            </a>
          ))}
        </div>
      )}
      <BlogGridWithPagination
        locale={locale}
        posts={paginatedLocalePosts}
        totalPages={totalPages}
        routePrefix={'/blog'}
      />
    </>
  );
}
export const dynamic = 'force-dynamic';
