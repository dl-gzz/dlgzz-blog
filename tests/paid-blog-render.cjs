// node --conditions=react-server --test tests/paid-blog-render.cjs
// Real page + preview components, serialized by Next's production RSC encoder.
// Sources and permission outcomes are in-memory fixtures; no database, real
// membership or production-content change is needed to exercise this boundary.
process.env.NODE_ENV = 'production';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { PassThrough } = require('node:stream');
const { text } = require('node:stream/consumers');
const test = require('node:test');
const { compileFunction } = require('node:vm');
const { transformSync } = require('esbuild');
const { createElement: h } = require('react');
const { registerClientReference, renderToPipeableStream } = require('next/dist/compiled/react-server-dom-webpack/server.node');

const demo = {
  title: 'SYNTHETIC-PUBLIC-TITLE', description: 'SYNTHETIC-PUBLIC-SUMMARY',
  preview: 'SYNTHETIC-AUTHORED-TEASER', date: '2026-01-01', published: true,
  fullText: 'SYNTHETIC-MEMBERS-BODY', raw: 'SYNTHETIC-MEMBERS-COPY',
  heading: 'SYNTHETIC-MEMBERS-HEADING', img: '/SYNTHETIC-MEMBERS-IMAGE',
};
const root = resolve(__dirname, '..');
const page = 'src/app/[locale]/(marketing)/blog/[...slug]/page.tsx';
const compiled = new Map();
function load(relative, imports) {
  if (!compiled.has(relative)) {
    const { code } = transformSync(readFileSync(resolve(root, relative), 'utf8'), {
      sourcefile: relative, loader: 'tsx', format: 'cjs', jsx: 'automatic',
    });
    compiled.set(relative, compileFunction(code, ['require', 'module', 'exports']));
  }
  const m = { exports: {} };
  compiled.get(relative)((id) => {
    if (Object.hasOwn(imports, id)) return imports[id];
    if (id === 'react/jsx-runtime') return require(id);
    throw new Error('Unhandled test dependency: ' + id);
  }, m, m.exports);
  return m.exports;
}

async function inspect({ source = 'mdx', paid, viewer, authored = true }) {
  let bodyReads = 0, mdxRenders = 0, checks = 0;
  const manifest = {};
  // Record real Flight client references: assertions below inspect props sent
  // to the browser even when that component might hide them from visual HTML.
  function ref(name) {
    const id = 'fixture:' + name;
    manifest[id + '#' + name] = { id: name, name, chunks: [] };
    return registerClientReference(() => {}, id, name);
  }
  const article = {
    locale: 'zh', slugs: ['fixture'], data: {
      title: demo.title, description: demo.description,
      preview: authored ? demo.preview : undefined,
      published: true, premium: paid, date: demo.date, author: 'A',
      image: '/public-cover', images: [demo.img],
      toc: [{ title: demo.heading, url: '#private', depth: 2 }],
      body() {
        mdxRenders++;
        return h('p', {}, demo.fullText, h('img', { src: demo.img, alt: '' }));
      },
    },
  };
  const dbPost = {
    title: demo.title, description: demo.description, premium: paid, date: demo.date,
    slug: 'fixture', body: demo.fullText + ' ' + demo.raw + ' ' + demo.img,
  };
  const imports = {
    '@/styles/mdx.css': {},
    '@/components/docs/mdx-components': { getMDXComponents: () => ({}) },
    '@/config/website': { websiteConfig: { blog: { relatedPostsSize: 4 } } },
    '@/lib/premium-access': { hasPaidBlogAccess: async () => { checks++; return viewer === 'member'; } },
    '@/lib/edu-content': { getDatabaseCoursewarePost: async () => source === 'db' ? dbPost : null },
    '@/lib/source': {
      blogSource: { getPage: () => source === 'mdx' ? article : null, getPages: () => [] },
      authorSource: { getPage: () => null },
    },
    '@/lib/formatter': { formatDate: () => demo.date },
    '@/lib/metadata': { constructMetadata: input => input },
    '@/lib/urls/urls': { getUrlWithLocale: path => 'https://example.test' + path },
    '@/lib/blog-markdown': { readBlogMarkdown: async () => { bodyReads++; return demo.raw; } },
    '@/lib/article-copy': load('src/lib/article-copy.ts', {}),
    '@/i18n/navigation': { LocaleLink: ref('LocaleLink'), getLocalePathname: ({ href }) => href },
    'next-intl/server': { getTranslations: async () => key => key },
    'next/navigation': { notFound: () => { throw new Error('unexpected 404'); } },
    'lucide-react': { CalendarIcon: ref('CalendarIcon'), LockIcon: ref('LockIcon'), FileTextIcon: ref('FileTextIcon') },
    'next/image': ref('Image'),
    'react-markdown': ({ children }) => h('p', {}, children),
    'fumadocs-ui/components/inline-toc': { InlineTOC: ref('InlineTOC') },
  };
  for (const [file, name] of [
    ['blog/all-posts-button'], ['blog/blog-image-carousel', 'BlogImageCarousel'],
    ['blog/ArticleCircleToSearch'], ['blog/article-chat', 'ArticleChat'], ['blog/blog-grid'],
    ['blog/premium-badge', 'PremiumBadge'], ['blog/copy-article-button', 'CopyArticleButton'],
    ['newsletter/newsletter-card', 'NewsletterCard'], ['ui/button', 'Button'],
  ]) {
    imports['@/components/' + file] = name ? { [name]: ref(name) } : ref(file.split('/').pop());
  }
  imports['@/components/blog/premium-content-guard'] = load('src/components/blog/premium-content-guard.tsx', imports);
  const route = load(page, imports);
  const props = { params: Promise.resolve({ locale: 'zh', slug: ['fixture'] }) };
  const meta = JSON.stringify(await route.generateMetadata(props));
  const stream = new PassThrough();
  const errors = [];
  const wire = text(stream);
  renderToPipeableStream(h(route.default, props), manifest, { onError: error => { errors.push(error); } }).pipe(stream);
  const flight = await wire;
  assert.deepEqual(errors, []);
  assert.ok(meta.includes(demo.title) && meta.includes(demo.description));
  for (const secret of [demo.fullText, demo.raw, demo.heading, demo.img]) assert.ok(!meta.includes(secret));
  return { flight, checks, bodyReads, mdxRenders };
}

for (const source of ['mdx', 'db']) {
  for (const viewer of ['anonymous', 'nonmember', 'member']) {
    test(`${source}: paid article / ${viewer}`, async () => {
      const { flight, checks, bodyReads, mdxRenders } = await inspect({ source, paid: true, viewer });
      assert.equal(checks, 1, 'paid access must be evaluated for each request');
      assert.ok(flight.includes(demo.title));
      const full = viewer === 'member';
      if (!full) assert.ok(flight.includes(source === 'mdx' ? demo.preview : demo.description));
      for (const marker of [demo.fullText, demo.raw, demo.img, 'CopyArticleButton', 'ArticleChat']) {
        assert.equal(flight.includes(marker), full, marker);
      }
      if (source === 'mdx') {
        assert.equal(flight.includes(demo.heading), full);
        assert.equal(bodyReads, Number(full));
        assert.equal(mdxRenders, Number(full));
      } else {
        assert.equal(flight.includes('loadCoursewareSlug'), full);
      }
    });
  }
  test(`${source}: free article / anonymous`, async () => {
    const { flight, checks } = await inspect({ source, paid: false, viewer: 'anonymous' });
    assert.equal(checks, 0, 'free article should not need a membership lookup');
    for (const marker of [demo.title, demo.fullText, demo.raw, 'CopyArticleButton']) assert.ok(flight.includes(marker), marker);
  });
}
test('MDX without an authored teaser uses the public description', async () => {
  const { flight } = await inspect({ paid: true, viewer: 'anonymous', authored: false });
  assert.ok(flight.includes(demo.description));
  assert.ok(!flight.includes(demo.fullText));
});
