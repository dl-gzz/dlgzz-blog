import { notFound } from 'next/navigation';
import {shortCode} from '@/lib/article-id';
import { publishedSkill, available } from '@/lib/xiaozhao';
import { policies } from '@/lib/cms-resources';
import { Install } from '../install';
export const dynamic = 'force-dynamic';
export default async function Detail({
  params,
}: { params: Promise<{ id: string }> }) {
  const skill = await publishedSkill();
  if (!skill) notFound();
  const rows = await policies();
  if ((await params).id !== skill.id || !(await available(rows, false)))
    notFound();
  return (
    <div className="bg-[#f6f8fa] text-[#23272f]">
      <main className="mx-auto max-w-[944px] px-6 py-10">
        <a href="/skills" className="text-sm text-slate-500">
          ← 技能库
        </a>
        {skill.articleUrl && (
          <a className="ml-6 text-sm text-[#0071E3]" href={skill.articleUrl}>
            {shortCode(skill.title)}
          </a>
        )}
        <header className="my-6 rounded-2xl bg-white p-6 sm:p-8">
          <div>
            <h1 className="text-[32px] font-semibold">{skill.name}</h1>
            <p className="my-3 leading-7">{skill.description}</p>
            <span className="rounded-md bg-[#f5f7fa] px-3 py-1 text-sm text-slate-600">
              {skill.category}
            </span>

            <p className="mt-5 text-sm leading-7 text-slate-500">
              {skill.author}　·　文件日期 {skill.date}　·　v{skill.version}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            {(await available(rows)) ? (
              <>
                <Install prompt={skill.prompt} />
                <span className="text-sm text-slate-500">
                  需要有效会员及 MCP 连接
                </span>
              </>
            ) : (
              <span>安装暂未开放</span>
            )}
          </div>
        </header>
        <section className="rounded-2xl bg-white p-6 sm:p-8">
          评分　<span className="text-sm text-slate-500">暂无评分</span>
        </section>
        <nav className="flex gap-8 py-6">
          {['介绍', '文件', '评论'].map((t) => (
            <a
              className="py-2 font-medium hover:text-[#0071E3]"
              key={t}
              href={'#' + t}
            >
              {t}
            </a>
          ))}
        </nav>
        {[
          [
            '介绍',
            <div key="intro" className="space-y-4">
              <h3 className="font-semibold">能做什么</h3>
              <p>{skill.capabilities}</p>
              <h3 className="pt-4 font-semibold">试试这样问</h3>
              <blockquote className="rounded-2xl bg-[#f6f8fa] p-5">
                {skill.example}
              </blockquote>
              <h3 className="pt-4 font-semibold">示例效果 · 文案示意</h3>
              <p>{skill.output}</p>
            </div>,
          ],
          ['文件', skill.files[0] + ' · ZIP ' + skill.sizeBytes + ' 字节'],
          ['评论', '暂无评论'],
        ].map(([title, content]) => (
          <section
            id={String(title)}
            key={String(title)}
            className="mb-5 grid scroll-mt-24 gap-5 rounded-2xl bg-white p-6 sm:p-8"
          >
            <h2 className="text-xl font-semibold">{title}</h2>
            <div className="min-w-0 break-words leading-7">{content}</div>
          </section>
        ))}
      </main>
    </div>
  );
}
