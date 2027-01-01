import {keywords} from '@/lib/article-groups';
import { articleId } from '@/lib/article-id';
import { shortCode } from '@/lib/article-id';
import { byCode } from '@/lib/article-search';
import { catalog, href } from '@/lib/cms';
import { matchesArticle, publicArticles } from '@/lib/content-state';
import { docsI18nConfig } from '@/lib/docs/i18n';
import { blogSource, changelogSource, source } from '@/lib/source';
import { createTokenizer } from '@orama/tokenizers/mandarin';
import { createI18nSearchAPI } from 'fumadocs-core/search/server';

/**
 * Fumadocs i18n search configuration
 *
 * 1. For internationalization, use createI18nSearchAPI:
 * https://fumadocs.dev/docs/headless/search/orama#internationalization
 *
 * 2. For special languages like Chinese, configure custom tokenizers:
 * https://fumadocs.dev/docs/headless/search/orama#special-languages
 * https://docs.orama.com/open-source/supported-languages/using-chinese-with-orama
 */
import { publication, visiblePost } from '@/lib/content-state';
const buildSearch = (live: string[]) =>
  createI18nSearchAPI('advanced', {
    // Pass the i18n config for proper language detection
    i18n: docsI18nConfig,

    // Get all pages from all languages and map them to search indexes
    // Include docs, blog, and changelog
    indexes: [
      // Docs
      ...source.getLanguages().flatMap(({ language, pages }) =>
        pages.map((page) => ({
          title: shortCode(page.data.title),
          description: page.data.description,
          structuredData: page.data.structuredData,
          id: page.url,
          url: page.url,
          locale: language,
        }))
      ),
      // Blog posts
      ...blogSource.getLanguages().flatMap(({ language, pages }) =>
        pages
          .filter((page) => visiblePost(page, live) && page.data.published)
          .map((page) => ({
            title: shortCode(page.data.title),
            description: page.data.description,
            // This index is shared by all visitors; only title and description
            // are searchable for a paid article, never full text or headings.
            structuredData: page.data.premium
              ? { headings: [], contents: [] }
              : page.data.structuredData,
            id: page.url,
            url: page.url,
            locale: language,
          }))
      ),
      // Changelog
      ...changelogSource.getLanguages().flatMap(({ language, pages }) =>
        pages.map((page) => ({
          title: shortCode(page.data.title),
          description: page.data.description,
          structuredData: page.data.structuredData,
          id: page.url,
          url: page.url,
          locale: language,
        }))
      ),
    ],

    // Configure special language tokenizers and search options
    localeMap: {
      // Chinese configuration with Mandarin tokenizer
      zh: {
        components: {
          tokenizer: createTokenizer(),
        },
        search: {
          // Lower threshold for better matches with Chinese text
          threshold: 0,
          // Lower tolerance for better precision
          tolerance: 0,
        },
      },

      // Use the default English tokenizer for English content
      en: 'english',
    },

    // Global search configuration
    search: {
      limit: 20,
    },
  });

/**
 * Fumadocs 15.2.8 fixed the bug that the `locale` is not passed to the search API
 *
 * ref:
 * https://x.com/indie_maker_fox/status/1913457083997192589
 *
 * NOTICE:
 * Fumadocs 15.1.2 has a bug that the `locale` is not passed to the search API
 * 1. Wrap the GET handler for debugging docs search
 * 2. Detect locale from referer header, and add the locale parameter to the search API
 * 3. Fumadocs core searchAPI get `locale` from searchParams, and pass it to the search API
 * https://github.com/fuma-nama/fumadocs/blob/dev/packages/core/src/search/orama/create-endpoint.ts#L19
 */
let cached: { live: string[]; api: ReturnType<typeof buildSearch> } | undefined;
export const GET = async (request: Request) => {
  const id = articleId(new URL(request.url).searchParams.get('query') ?? '');
  if (id) {
    if (id === 'D001'){
      const quote=(await catalog()).items.find(a=>a.legacy&&a.id==='quote-local'&&a.live&&!a.deletedAt);
      return Response.json(
        (await publication()).article.includes('quote-local')
          ? []
          : [
              {
                id: shortCode(id),
                type: 'page',
                content: quote?shortCode(quote.title):'D01 · 报价小程序',
                url: '/blog/quote-local',
              },
            ]
      );
    }
    const a = await byCode(id);
    if (a || id !== 'D001')
      return Response.json(
        a
          ? [
              {
                id: shortCode(id),
                type: 'page',
                content: shortCode(a.title),
                url: href(a),
              },
            ]
          : []
      );
  }
  const live = (await publication()).article;
  if (!cached || cached.live.join() !== live.join())
    cached = { live, api: buildSearch(live) };
  const response = await cached.api.GET(request);
  const query = new URL(request.url).searchParams.get('query')?.trim();
  if (!query || !response.ok) return response;
  const snapshot=await catalog();
  const overrides=snapshot.items.filter(a=>a.kind==='article'&&a.legacy&&a.body&&a.live&&!a.premium&&!a.deletedAt&&!live.includes(a.id));
  const added = [...publicArticles(snapshot),...overrides,...snapshot.items.filter(a=>a.kind==="article"&&a.legacy&&a.live&&!a.deletedAt&&!a.premium&&live.includes(a.id)&&matchesArticle(query,"","",keywords(a)))]
    .filter((a) => matchesArticle(query, a.title, a.summary, keywords(a), a.body))
    .map((a) => ({
      id: a.id,
      type: 'page',
      content: shortCode(a.title),
      url: href(a),
    }));
  const results = await response.json();
  return Response.json(
    Array.isArray(results) ? [...added, ...results.filter(r=>!added.some(a=>r.url?.split('#')[0]?.replace(/^\/zh\//,'/')===a.url))].slice(0, 20) : results,
    { headers: { 'Cache-Control': 'no-store' } }
  );
};
