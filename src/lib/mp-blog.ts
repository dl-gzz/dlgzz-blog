import {keywords,type Grouping} from './article-groups';
import {
  listed,
  publicArticles,
  matchesArticle,
  articleColumn,
} from '@/lib/content-state';
import { catalog, href, type Entry } from '@/lib/cms';
import { shortCode, articleId } from '@/lib/article-id';
import 'server-only';

import { createHash } from 'node:crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { userHasPaidBlogAccess } from '@/lib/premium-access';
import { authorSource, blogSource } from '@/lib/source';
import matter from 'gray-matter';
import { buildArticleCopy } from '@/lib/article-copy';
import { getUrlWithLocale } from '@/lib/urls/urls';
import type { BlogColumnId } from '@/lib/blog-columns';

export interface MiniappBlogListItem {
  grouping?:Grouping; tags?:string[];
  slug: string;
  locale: string;
  title: string;
  description: string;
  image?: string;
  images?: string[];
  date: string;
  premium: boolean;
  authorName?: string;
  authorAvatar?: string;
  excerpt: string;
  format: 'article' | 'gallery';
  column?: BlogColumnId;
  subcategory?: string;
}

export type MiniappArticleBlock =
  | {
      type: 'heading';
      level: number;
      text: string;
    }
  | {
      type: 'paragraph' | 'quote' | 'code';
      text: string;
      language?: string;
    }
  | {
      type: 'list';
      ordered: boolean;
      items: string[];
    }
  | {
      type: 'image';
      url: string;
      alt: string;
    }
  | {
      type: 'divider';
    };

export interface MiniappBlogDetail extends MiniappBlogListItem {
  contentHash: string;
  locked: boolean;
  copyContent: string | null;
  contentParagraphs: string[];
  previewParagraphs: string[];
  contentBlocks: MiniappArticleBlock[];
  previewBlocks: MiniappArticleBlock[];
}

function normalizeLocale(locale?: string) {
  return locale === 'en' ? 'en' : 'zh';
}

async function resolveBlogArticlePath(locale: string, slug: string) {
  const normalizedSlug = slug.trim();
  const candidates = [
    path.join(
      process.cwd(),
      'content',
      'blog',
      `${normalizedSlug}.${locale}.mdx`
    ),
    path.join(process.cwd(), 'content', 'blog', `${normalizedSlug}.mdx`),
  ];

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try next candidate.
    }
  }

  return null;
}

function cleanMdxToText(content: string) {
  return content
    .replace(/^import\s+.*$/gm, '')
    .replace(/^export\s+.*$/gm, '')
    .replace(/```[\s\S]*?```/g, (block) =>
      block
        .replace(/```[a-zA-Z0-9_-]*\n?/, '')
        .replace(/```/g, '')
        .trim()
    )
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitParagraphs(content: string) {
  return cleanMdxToText(content)
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function cleanInlineMdx(content: string) {
  return content
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function shouldSkipMdxLine(line: string) {
  const trimmed = line.trim();
  return (
    /^import\s+/.test(trimmed) ||
    /^export\s+/.test(trimmed) ||
    /^<[A-Z][^>]*\/?>$/.test(trimmed) ||
    /^<\/[A-Z][^>]*>$/.test(trimmed)
  );
}

function parseMdxToArticleBlocks(content: string): MiniappArticleBlock[] {
  const lines = content.replace(/\r/g, '').split('\n');
  const blocks: MiniappArticleBlock[] = [];
  let index = 0;

  const pushParagraph = (paragraphLines: string[]) => {
    const text = cleanInlineMdx(paragraphLines.join(' '));
    if (text) {
      blocks.push({ type: 'paragraph', text });
    }
  };

  while (index < lines.length) {
    const line = lines[index] || '';
    const trimmed = line.trim();

    if (!trimmed || shouldSkipMdxLine(line)) {
      index += 1;
      continue;
    }

    const codeMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
    if (codeMatch) {
      const language = codeMatch[1] || undefined;
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      const text = codeLines.join('\n').trim();
      if (text) {
        blocks.push({ type: 'code', text, language });
      }
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'divider' });
      index += 1;
      continue;
    }

    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imageMatch) {
      blocks.push({
        type: 'image',
        alt: cleanInlineMdx(imageMatch[1] || ''),
        url: imageMatch[2],
      });
      index += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: Math.min(headingMatch[1].length, 3),
        text: cleanInlineMdx(headingMatch[2]),
      });
      index += 1;
      continue;
    }

    const listMatch = trimmed.match(/^((?:[-*+])|(?:\d+\.))\s+(.+)$/);
    if (listMatch) {
      const ordered = /^\d+\./.test(listMatch[1]);
      const items: string[] = [];
      while (index < lines.length) {
        const itemMatch = lines[index]
          .trim()
          .match(/^((?:[-*+])|(?:\d+\.))\s+(.+)$/);
        if (!itemMatch || /^\d+\./.test(itemMatch[1]) !== ordered) break;
        const item = cleanInlineMdx(itemMatch[2]);
        if (item) items.push(item);
        index += 1;
      }
      if (items.length) {
        blocks.push({ type: 'list', ordered, items });
      }
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ''));
        index += 1;
      }
      const text = cleanInlineMdx(quoteLines.join(' '));
      if (text) {
        blocks.push({ type: 'quote', text });
      }
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length) {
      const current = lines[index] || '';
      const currentTrimmed = current.trim();
      if (
        !currentTrimmed ||
        shouldSkipMdxLine(current) ||
        /^```/.test(currentTrimmed) ||
        /^---+$/.test(currentTrimmed) ||
        /^!\[([^\]]*)\]\(([^)]+)\)$/.test(currentTrimmed) ||
        /^(#{1,4})\s+/.test(currentTrimmed) ||
        /^((?:[-*+])|(?:\d+\.))\s+/.test(currentTrimmed) ||
        /^>\s?/.test(currentTrimmed)
      ) {
        break;
      }
      paragraphLines.push(currentTrimmed);
      index += 1;
    }
    pushParagraph(paragraphLines);
  }

  return blocks;
}

function getPreviewBlocks(blocks: MiniappArticleBlock[]) {
  const previewBlocks: MiniappArticleBlock[] = [];

  for (const block of blocks) {
    if (block.type === 'image' || block.type === 'divider') {
      continue;
    }
    previewBlocks.push(block);
    if (previewBlocks.length >= 4) {
      break;
    }
  }

  return previewBlocks;
}

function postMeta(items:Entry[],slug:string){
 const a=items.find(i=>i.legacy&&i.id===slug&&i.live&&!i.deletedAt);
 return {grouping:a?.grouping,tags:a?.tags??[]};
}
function card(a: Entry, locale: string): MiniappBlogListItem {
  const images = a.originals?.flatMap((t) => [t.url, ...(t.pages ?? [])]);
  const description = shortCode(a.summary);
  return {
    slug: a.id, grouping:a.grouping,tags:a.tags,
    locale,
    title: shortCode(a.title),
    description,
    excerpt: description,
    date: '',
    premium: false,
    ...articleColumn(a),
    image: a.cover
      ? '/api/cms-cover/' + a.cover
      : a.palette?.length === 3
        ? '/api/mp/posts/' + a.id + '/palette'
        : images?.[0],
    images,
    format: (images?.length ?? 0) > 1 ? 'gallery' : 'article',
  };
}

function cmsDetail(a: Entry, locale: string): MiniappBlogDetail {
  const meta = card(a, locale);
  const body = [a.palette?.join(' · '), a.body].filter(Boolean).join('\n\n');
  const contentBlocks = parseMdxToArticleBlocks(body);
  const contentParagraphs = splitParagraphs(body);
  return {
    ...meta,
    locked: false,
    contentBlocks,
    contentParagraphs,
    previewBlocks: getPreviewBlocks(contentBlocks),
    previewParagraphs: contentParagraphs.slice(0, 3),
    contentHash: createHash('sha256')
      .update(JSON.stringify([meta, body]))
      .digest('hex'),
    copyContent: buildArticleCopy({
      ...meta,
      body,
      sourceUrl: getUrlWithLocale(href(a), locale),
    }),
  };
}

export async function getMiniappBlogPosts(
  locale?: string,
  column?: BlogColumnId,
  subcategory?: string,
  query = ''
) {
  const normalizedLocale = normalizeLocale(locale);
  const snapshot = await catalog();
  const posts = (await listed(blogSource.getPages(normalizedLocale), snapshot))
    .filter((post) => post.data.published)
    .filter((post) => !column || post.data.column === column)
    .filter((post) => !subcategory || post.data.subcategory === subcategory)
    .sort(
      (a, b) =>
        new Date(b.data.date).getTime() - new Date(a.data.date).getTime()
    );

  // The catalog only needs compiled frontmatter. Read/parse the body on detail
  // requests, not every time somebody opens or paginates the public homepage.
  const results = posts.map((post) => {
    const slug = post.slugs.join('/');
    const authorSlug =
      typeof post.data.author === 'string' ? post.data.author : '';
    const author = authorSlug
      ? authorSource.getPage([authorSlug], normalizedLocale) ||
        authorSource.getPage([authorSlug])
      : null;

    return {
      slug,
      locale: normalizedLocale,
      title: shortCode(post.data.title),
      description: shortCode(post.data.description || ''),
      image: post.data.image || undefined,
      images: post.data.premium ? undefined : post.data.images || undefined,
      date: post.data.date,
      premium: Boolean(post.data.premium),
      authorName: author?.data.name,
      authorAvatar: author?.data.avatar,
      excerpt: shortCode(post.data.description || ''),
      format: (post.data.images?.length || 0) > 1 ? 'gallery' : 'article',
      ...postMeta(snapshot.items,post.slugs.join('/')),
    column: post.data.column,
      subcategory: post.data.subcategory,
    } satisfies MiniappBlogListItem;
  });

  const added = publicArticles(snapshot)
    .filter(
      (a) => !query || matchesArticle(query, a.title, a.summary, keywords(a), a.body)
    )
    .map((a) => card(a, normalizedLocale))
    .filter(
      (a) =>
        (!column || a.column === column) &&
        (!subcategory || a.subcategory === subcategory)
    );
  return [
    ...added,
    ...results.filter(
      (p) => !query || matchesArticle(query, p.title, p.description, keywords(p),
        p.premium ? '' : snapshot.items.find(a=>a.legacy && a.id===p.slug)?.body)
    ),
  ];
}

export async function getMiniappBlogDetail(
  locale: string | undefined,
  slug: string,
  userId?: string | null
) {
  const normalizedLocale = normalizeLocale(locale);
  const snapshot = await catalog();
  const token = slug.trim();
  const code = /^d\d{2,}$/i.test(token) ? articleId(token) : '';
  const entry = publicArticles(snapshot).find(
    (a) => a.id === token || (code && articleId(a.title) === code)
  );
  if (entry) return cmsDetail(entry, normalizedLocale);
  const normalizedSlug = code === 'D001' ? 'quote-local' : token;
  const source = blogSource.getPage([normalizedSlug], normalizedLocale);
  const [post] = source ? await listed([source], snapshot) : [];
  if (!post || !post.data.published) {
    return null;
  }

  const articlePath = await resolveBlogArticlePath(
    normalizedLocale,
    normalizedSlug
  );
  if (!articlePath) {
    return null;
  }

  const premium = Boolean(post.data.premium);
  const hasAccess =
    !premium || Boolean(userId && (await userHasPaidBlogAccess(userId)));
  const teaser = (
    post.data.preview?.trim() ||
    post.data.description ||
    ''
  ).slice(0, 800);
  // Never parse a paid body into an anonymous API payload, even for very
  // short single-paragraph articles which a block-based preview would expose.
  const override = hasAccess && normalizedLocale==='zh' ? post.data.syncedMarkdown : undefined;
  const raw = hasAccess ? override || await fs.readFile(articlePath, 'utf8') : '';
  const parsed = override ? {content:override} : matter(raw);
  const paragraphs = splitParagraphs(parsed.content);
  const blocks = parseMdxToArticleBlocks(parsed.content);
  const previewParagraphs = premium
    ? teaser
      ? [teaser]
      : []
    : paragraphs.slice(0, 3);
  const previewBlocks: MiniappArticleBlock[] = premium
    ? previewParagraphs.map((text) => ({ type: 'paragraph', text }))
    : getPreviewBlocks(blocks);
  const authorSlug =
    typeof post.data.author === 'string' ? post.data.author : '';
  const author = authorSlug
    ? authorSource.getPage([authorSlug], normalizedLocale) ||
      authorSource.getPage([authorSlug])
    : null;

  return {
    slug: normalizedSlug,
    contentHash: createHash('sha256')
      .update(hasAccess ? raw : teaser)
      .digest('hex'),
    locale: normalizedLocale,
    title: shortCode(post.data.title),
    description: shortCode(post.data.description || ''),
    image: post.data.image || undefined,
    images: hasAccess ? post.data.images || undefined : undefined,
    date: post.data.date,
    premium,
    authorName: author?.data.name,
    authorAvatar: author?.data.avatar,
    excerpt: previewParagraphs[0] || post.data.description || '',
    format: (post.data.images?.length || 0) > 1 ? 'gallery' : 'article',
    ...postMeta(snapshot.items,post.slugs.join('/')),
    column: post.data.column,
    subcategory: post.data.subcategory,
    locked: premium && !hasAccess,
    copyContent: hasAccess
      ? buildArticleCopy({
          title: shortCode(post.data.title),
          description: post.data.description,
          body: parsed.content,
          sourceUrl: getUrlWithLocale(
            `/blog/${normalizedSlug}`,
            normalizedLocale
          ),
          images: post.data.images?.length
            ? post.data.images
            : post.data.image
              ? [post.data.image]
              : [],
        })
      : null,
    contentParagraphs: hasAccess ? paragraphs : previewParagraphs,
    previewParagraphs,
    contentBlocks: hasAccess ? blocks : previewBlocks,
    previewBlocks,
  } satisfies MiniappBlogDetail;
}
