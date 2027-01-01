import '../../article-reading.css';
import {shortCode} from '@/lib/article-id';
import { catalog } from '@/lib/cms';
import { ArticleGallery } from '@/components/article-gallery';
import ReactMarkdown from 'react-markdown';
import { notFound } from 'next/navigation';
export const dynamic = 'force-dynamic';
export default async function Article({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await catalog();
  const a = c.items.find(
    (x) => x.id === id && !x.legacy && x.kind === 'article' && x.live && !x.deletedAt && !x.premium
  );
  if (!a) notFound();
  const isPalette = a.id === 'd002' || (a.palette?.length===3 && !!a.originals?.length);
  return (
    <article
      className={
        isPalette
          ? 'mx-auto w-[90%] max-w-[860px] py-12 text-[#123c40] dark:text-white'
          : 'reader-page mx-auto px-6 py-12'
      }
    >
      {a.grouping&&<p>{a.grouping.section} · {a.grouping.series}</p>}
      {a.tags.length > 0 && <p>{a.tags.join(' · ')}</p>}
      <h1
        className={
          isPalette
            ? 'mb-6 text-[clamp(32px,5vw,48px)] font-semibold tracking-tight'
          : 'reader-title'
        }
      >
        {shortCode(a.title)}
      </h1>
      {!isPalette && <p className="reader-summary">{shortCode(a.summary)}</p>}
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
      <ArticleGallery palette={a.palette} originals={a.originals} />
      <div
        className={
          isPalette
            ? 'mt-12 reader-mono'
            : 'reader-mono'
        }
      >
        <ReactMarkdown skipHtml components={a.skillId?{a:({href,children})=><a href={href} className="inline-flex rounded-xl bg-[#0071E3] px-6 py-3 font-semibold text-white no-underline">{children}</a>}:undefined}>{a.body}</ReactMarkdown>
      </div>
    </article>
  );
}
