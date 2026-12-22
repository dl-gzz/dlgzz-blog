import { LocaleLink } from '@/i18n/navigation';
import { directoryTools, relatedArticles } from '@/lib/directory-tools';
import { blogSource } from '@/lib/source';
import { ArrowUpRight } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';

import { publication,listed } from '@/lib/content-state';
export const dynamic = 'force-dynamic';
export default async function DirectoryPage() {
  const t = await getTranslations('Marketing.navbar');
  const {directory}=await publication(); const posts=await listed(blogSource.getPages('zh'));
  const zh = (await getLocale()) === 'zh';
  return (
    <div className="mx-auto min-h-[60vh] max-w-6xl px-6 py-16">
      <h1 className="text-4xl font-semibold">{t('directory')}</h1>
      {!directory && directoryTools.length === 1 && <p className="mt-8 text-muted-foreground">{zh?'暂无已上架的网站':'No sites available'}</p>}
      {directoryTools.filter(tool=>tool.id!=='lovart'||directory).map((tool) => (
        <section key={tool.id} id={tool.id} className="mt-12 scroll-mt-24">
          <h2 className="mb-5 text-xl font-semibold">
            {zh ? tool.category : tool.categoryEn}
          </h2>
          <article className="max-w-sm rounded-2xl border bg-card p-6 shadow-sm">
            <h3 className="text-2xl font-semibold">{tool.name}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {zh ? 'AI 设计智能体' : 'AI design agent'}
            </p>
            <a
              href={tool.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              {new URL(tool.url).hostname}{' '}
              <ArrowUpRight aria-hidden="true" size={16} />
            </a>
            {relatedArticles(tool.id, posts).map((a) => (
              <LocaleLink
                key={a.href}
                locale="zh"
                href={a.href}
                className="mt-5 block border-t pt-4 hover:text-blue-600"
              >
                <span className="mb-2 block text-xs text-muted-foreground">
                  {zh ? '相关文章' : 'Tutorial · 中文'}
                </span>
                {a.title} →
              </LocaleLink>
            ))}
          </article>
        </section>
      ))}
    </div>
  );
}
