import { ArrowUpRight } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';

export default async function DirectoryPage() {
  const t = await getTranslations('Marketing.navbar');
  const zh = (await getLocale()) === 'zh';
  return (
    <div className="mx-auto min-h-[60vh] max-w-6xl px-6 py-16">
      <h1 className="text-4xl font-semibold">{t('directory')}</h1>
      <section className="mt-12">
        <h2 className="mb-5 text-xl font-semibold">
          {zh ? 'AI设计' : 'AI Design'}
        </h2>
        <article className="max-w-sm rounded-2xl border bg-card p-6 shadow-sm">
          <h3 className="text-2xl font-semibold">Lovart</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {zh ? 'AI 设计智能体' : 'AI design agent'}
          </p>
          <a
            href="https://lovart.ai/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            lovart.ai <ArrowUpRight aria-hidden="true" size={16} />
          </a>
        </article>
      </section>
    </div>
  );
}
