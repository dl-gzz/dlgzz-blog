import {ArticleLinks} from '@/components/blog/article-links';
import '../article-reading.css';
import {shortCode} from '@/lib/article-id';
import { articleTools } from '@/lib/directory-tools';
import AllPostsButton from '@/components/blog/all-posts-button';
import { BlogImageCarousel } from '@/components/blog/blog-image-carousel';
import { ArticleChat } from '@/components/blog/article-chat';
import BlogGrid from '@/components/blog/blog-grid';
import { PremiumArticlePreview } from '@/components/blog/premium-content-guard';
import { CopyArticleButton } from '@/components/blog/copy-article-button';
import { quoteTask } from '@/lib/quote-local/spec';
import { buildArticleCopy } from '@/lib/article-copy';
import { readBlogMarkdown } from '@/lib/blog-markdown';
import { CoursewareLaunch } from '@/components/blog/courseware-launch';
import { QuoteDownload } from '@/components/blog/quote-download';
import { getMDXComponents } from '@/components/docs/mdx-components';
import { NewsletterCard } from '@/components/newsletter/newsletter-card';
import { websiteConfig } from '@/config/website';
import { LocaleLink } from '@/i18n/navigation';
import { formatDate } from '@/lib/formatter';
import {
  type DatabaseCoursewarePost,
  getDatabaseCoursewarePost,
} from '@/lib/edu-content';
import { constructMetadata } from '@/lib/metadata';
import { hasPaidBlogAccess } from '@/lib/premium-access';
import { type BlogType, authorSource, blogSource } from '@/lib/source';
import { getUrlWithLocale } from '@/lib/urls/urls';
import { CalendarIcon, FileTextIcon } from 'lucide-react';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import ReactMarkdown from 'react-markdown';

import '@/styles/mdx.css';
import { InlineTOC } from 'fumadocs-ui/components/inline-toc';

import { visiblePost, publication, listed } from '@/lib/content-state';
export const dynamic = 'force-dynamic';
export const dynamicParams = true;
export const revalidate = 0;

async function getRelatedPosts(post: BlogType) {
  const relatedPosts = (await listed(blogSource.getPages(post.locale)))
    .filter((p) => p.data.published)
    .filter((p) => p.slugs.join('/') !== post.slugs.join('/'))
    .sort(() => Math.random() - 0.5)
    .slice(0, websiteConfig.blog.relatedPostsSize);

  return relatedPosts;
}

function toSlugSegments(slug: string | string[]) {
  return Array.isArray(slug) ? slug : [slug];
}

async function getDatabasePostFromSlug(
  slug: string | string[],
  locale: Locale
) {
  const segments = toSlugSegments(slug);
  if (segments.length !== 1) return null;
  return getDatabaseCoursewarePost(segments[0], locale);
}

function stripSavedHtmlFromMdxBody(body: string) {
  return body
    .replace(
      /\{\/\*\s*dlgzz-courseware-html:start\s*\*\/\}[\s\S]*?\{\/\*\s*dlgzz-courseware-html:end\s*\*\/\}/g,
      ''
    )
    .trim();
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata | undefined> {
  const { locale, slug } = await params;
  const slugSegments = toSlugSegments(slug);
  if (!visiblePost({ slugs: slugSegments }, (await publication()).article))
    notFound();
  const raw = blogSource.getPage(slugSegments, locale);
  const post = raw ? (await listed([raw]))[0] : undefined;
  if (!post) {
    const dbPost = await getDatabasePostFromSlug(slugSegments, locale);
    if (!dbPost) {
      notFound();
    }

    const t = await getTranslations({ locale, namespace: 'Metadata' });
    return constructMetadata({
      title: `${dbPost.title} | ${t('title')}`,
      description: dbPost.description,
      canonicalUrl: getUrlWithLocale(`/blog/${slugSegments.join('/')}`, locale),
      image: '/images/blog/interactive-math-game.png',
    });
  }

  const t = await getTranslations({ locale, namespace: 'Metadata' });

  return constructMetadata({
    title: `${shortCode(post.data.title)} | ${t('title')}`,
    description: post.data.description,
    canonicalUrl: getUrlWithLocale(`/blog/${slugSegments.join('/')}`, locale),
    image: post.data.image,
  });
}

interface BlogPostPageProps {
  params: Promise<{
    locale: Locale;
    slug: string[] | string;
  }>;
}

export default async function BlogPostPage(props: BlogPostPageProps) {
  const { locale, slug } = await props.params;
  const slugSegments = toSlugSegments(slug);
  if (!visiblePost({ slugs: slugSegments }, (await publication()).article))
    notFound();
  const raw = blogSource.getPage(slugSegments, locale);
  const post = raw ? (await listed([raw]))[0] : undefined;
  if (!post) {
    const dbPost = await getDatabasePostFromSlug(slugSegments, locale);
    if (!dbPost) {
      notFound();
    }

    if (dbPost.premium && !(await hasPaidBlogAccess())) {
      return (
        <PremiumArticlePreview
          title={dbPost.title}
          preview={dbPost.description}
          date={dbPost.date}
          slug={dbPost.slug}
          locale={locale}
        />
      );
    }
    return <DatabaseCoursewareBlogPage post={dbPost} locale={locale} />;
  }

  const {
    date,
    title,
    description,
    image,
    images,
    author,
    premium = false,
  } = post.data;
  // Branch on the server before building the MDX tree, copy text, gallery,
  // TOC or chat: none of those belong in a visitor's HTML or RSC response.
  if (premium && !(await hasPaidBlogAccess())) {
    return (
      <PremiumArticlePreview
        title={title}
        preview={post.data.preview || description}
        date={date}
        slug={slugSegments.join('/')}
        locale={locale}
      />
    );
  }
  const heroImages = (images?.length ? images : image ? [image] : []).filter(src=>!src.startsWith('/api/cms-cover/')&&!/\/og\.png(?:$|[?#])/i.test(src));
  const publishDate = formatDate(new Date(date));

  const blogAuthor = authorSource.getPage([author], locale);

  const MDX = post.data.body;
  const override = locale==='zh' ? post.data.syncedMarkdown : undefined;
  const t = await getTranslations('BlogPage');
  const relatedPosts = await getRelatedPosts(post);
  let copyText: string | null = null;
  if (post.data.published) {
    try {
      copyText =
        slugSegments.join('/') === 'quote-local'
          ? quoteTask
          : buildArticleCopy({
              title,
              description,
              body: override || await readBlogMarkdown(locale, slugSegments.join('/')),
              sourceUrl: getUrlWithLocale(
                `/blog/${slugSegments.join('/')}`,
                locale
              ),
              images: heroImages,
            });
    } catch {
      // Do not label a truncated DOM fallback as the full article.
      console.error('[blog/copy] Article source unavailable');
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 flex flex-col">
          <div className="space-y-8">
            <BlogImageCarousel images={heroImages} title={title} />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarIcon className="size-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground leading-none my-auto">
                  {publishDate}
                </span>
              </div>
            </div>

            {post.data.image.startsWith('/api/cms-cover/') && (
              <img alt="" src={post.data.image} className="rounded-xl" />
            )}
            <ArticleLinks {...post.data.articleLinks}/>
            <h1 className="reader-title">{shortCode(title)}</h1>
            <p className="reader-summary">{description}</p>
            {articleTools(post.data.tools, (await publication()).directory).map(
              (tool) => (
                <div
                  key={tool.id}
                  className="flex flex-wrap items-center gap-4 text-sm"
                >
                  <a
                    className="rounded-lg bg-blue-600 px-4 py-2 text-white"
                    href={tool.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {tool.name} 官网 ↗
                  </a>
                  <LocaleLink
                    className="text-blue-600"
                    href={'/directory#' + tool.id}
                  >
                    查看相关教程 →
                  </LocaleLink>
                </div>
              )
            )}
          </div>

          {copyText ? <CopyArticleButton text={copyText} /> : null}

          <div className="mt-8 reader-mono">
            {override ? override.split(/^(<CoursewareLaunch id="[a-z0-9-]+" \/>|<QuoteDownload \/>)$/gm).map((part,index)=>{
              const launch=part.match(/^<CoursewareLaunch id="([a-z0-9-]+)" \/>$/);
              if(launch)return <CoursewareLaunch key={index} id={launch[1]} />;
              if(part==='<QuoteDownload />')return <QuoteDownload key={index}/>;
              return <ReactMarkdown key={index} skipHtml>{part}</ReactMarkdown>;
            }) : <MDX components={getMDXComponents()} />}
          </div>

          <div className="flex items-center justify-start my-16">
            <AllPostsButton />
          </div>
        </div>

        <div>
          <div className="space-y-4 lg:sticky lg:top-24">
            {blogAuthor && (
              <div className="bg-card rounded-xl border p-6">
                <h2 className="text-lg font-semibold mb-4">{t('author')}</h2>
                <div className="flex items-center gap-4">
                  <div className="relative h-8 w-8 shrink-0">
                    <Image
                      src="/logo.png"
                      alt="独立工作者 LOGO"
                      className="rounded-full object-cover border"
                      fill
                    />
                  </div>
                  <span className="line-clamp-1">{blogAuthor.data.name}</span>
                </div>
              </div>
            )}
            <div className="max-h-[calc(100vh-18rem)] overflow-y-auto">
              {post.data.toc && (
                <InlineTOC
                  items={post.data.toc}
                  open={true}
                  defaultOpen={true}
                  className="bg-card rounded-xl border"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {relatedPosts && relatedPosts.length > 0 && (
        <div className="flex flex-col gap-8 mt-8">
          <div className="flex items-center gap-2">
            <FileTextIcon className="size-4 text-muted-foreground" />
            <h2 className="text-lg tracking-wider font-semibold">
              {t('morePosts')}
            </h2>
          </div>

          <BlogGrid posts={relatedPosts} locale={locale} />
        </div>
      )}

      <div className="flex items-center justify-start my-8">
        <NewsletterCard />
      </div>

      <ArticleChat
        slug={slugSegments.join('/')}
        locale={locale}
        articleTitle={title}
      />
    </div>
  );
}

function DatabaseCoursewareBlogPage({
  post,
  locale,
}: {
  post: DatabaseCoursewarePost;
  locale: Locale;
}) {
  const publishDate = formatDate(new Date(post.date));
  const body = stripSavedHtmlFromMdxBody(post.body);
  const copyText = buildArticleCopy({
    title: post.title,
    description: post.description,
    body,
    sourceUrl: getUrlWithLocale(`/blog/${post.slug}`, locale),
  });
  const whiteboardHref = `/own-whiteboard?loadCoursewareSlug=${encodeURIComponent(
    post.slug
  )}`;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 flex flex-col">
          <div className="space-y-8">
            <BlogImageCarousel
              images={['/images/blog/interactive-math-game.png']}
              title={post.title}
            />

            <div className="flex items-center gap-2">
              <CalendarIcon className="size-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground leading-none my-auto">
                {publishDate}
              </span>
            </div>

            <ArticleLinks />
            <h1 className="reader-title">{shortCode(post.title)}</h1>
            <p className="reader-summary">{post.description}</p>

            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  数据库课件
                </span>
                <span className="rounded-full border px-3 py-1 text-xs font-semibold text-muted-foreground">
                  可复用互动课件
                </span>
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                这篇文章保存在数据库里，白板可以直接读取保存好的互动课件，不需要重新调用大模型。
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <LocaleLink
                  href={whiteboardHref}
                  className="inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  在白板打开课件
                </LocaleLink>
              </div>
            </div>
          </div>

          <CopyArticleButton text={copyText} />
          <div className="mt-8 reader-mono">
            <ReactMarkdown>{body}</ReactMarkdown>
          </div>

          <div className="flex items-center justify-start my-16">
            <AllPostsButton />
          </div>
        </div>

        <div>
          <div className="space-y-4 lg:sticky lg:top-24">
            <div className="bg-card rounded-xl border p-6">
              <h2 className="text-lg font-semibold mb-2">课件来源</h2>
              <p className="text-sm text-muted-foreground">
                已保存的互动课件，可直接在白板打开。
              </p>
            </div>
          </div>
        </div>
      </div>

      <ArticleChat slug={post.slug} locale={locale} articleTitle={post.title} />
    </div>
  );
}
