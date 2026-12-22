import { catalog } from '@/lib/cms';
import ReactMarkdown from 'react-markdown';
import { notFound } from 'next/navigation';
export const dynamic = 'force-dynamic';
export default async function Article({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await catalog();
  const a = c.items.find(
    (x) => x.id === id && !x.legacy && x.kind === 'article' && x.live
  );
  if (!a) notFound();
  return (
    <article className="prose mx-auto px-6 py-12 dark:prose-invert">
      {a.tags.length > 0 && <p>{a.tags.join(' · ')}</p>}
      <h1>{a.title}</h1>
      <p>{a.summary}</p>
      {a.cover && <img alt="" src={'/api/cms-cover/' + a.cover} />}
      {c.items
        .filter((s) => s.live && a.links.includes(s.id))
        .map((s) => (
          <p key={s.id}>
            <a href={s.url} rel="noreferrer" target="_blank">
              {s.title} 官网 ↗
            </a>{' '}
            · <a href={'/directory#' + s.id}>相关教程</a>
          </p>
        ))}
      <ReactMarkdown skipHtml>{a.body}</ReactMarkdown>
    </article>
  );
}
