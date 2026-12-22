import { publication, setLive } from '@/lib/content-state';
import { directoryTopics } from '@/lib/directory-tools';
import { canAccessHermesAdmin } from '@/lib/hermes-admin-access';
import { getSession } from '@/lib/server';
import { revalidatePath } from 'next/cache';
import { notFound } from 'next/navigation';

export async function ContentPanel() {
  async function change(data: FormData) {
    'use server';
    if (!canAccessHermesAdmin((await getSession())?.user)) notFound();
    const item = data.get('item');
    const next = data.get('live');
    if (
      (item !== 'article' && item !== 'directory') ||
      (next !== 'true' && next !== 'false')
    )
      notFound();
    await setLive(item, next === 'true');
    revalidatePath('/', 'layout');
  }
  const state = await publication();
  if (!state.available) return <p>数据库不可用，请稍后重试</p>;
  const topics = await directoryTopics('Lovart', 'https://www.dlgzz.com');
  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-12">
      <p className="text-sm font-medium text-blue-600">
        独立工作者 · 管理工作台
      </p>
      <h1 className="mt-3 text-3xl font-bold">内容管理</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        文章和导航可独立上下架。下架保留原稿，重新上架即可恢复。
      </p>
      <div className="mt-8 divide-y rounded-2xl border bg-card shadow-sm">
        {(['directory', 'article'] as const).map((item) => {
          const live = state[item];
          const site = item === 'directory';
          return (
            <form
              action={change}
              key={item}
              className="flex flex-wrap items-center gap-4 p-6"
            >
              <input type="hidden" name="item" value={item} />
              <input type="hidden" name="live" value={String(!live)} />
              <div className="min-w-48 flex-1">
                <div className="text-xs text-muted-foreground">
                  {site ? '网站导航 · AI设计' : '博客文章'}
                </div>
                <h2 className="mt-2 font-semibold">
                  {site ? 'Lovart' : '用 Lovart 做 AI 刊封面：先给标题留个位置'}
                </h2>
              </div>
              <span
                className={
                  live
                    ? 'rounded-full bg-emerald-50 px-3 py-1 text-sm text-emerald-700'
                    : 'text-sm text-muted-foreground'
                }
              >
                {live ? '已上架' : '已下架'}
              </span>
              {live && (
                <a
                  href={site ? '/directory#lovart' : '/blog/lovart-cover'}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-blue-600"
                >
                  查看 ↗
                </a>
              )}
              <button
                type="submit"
                className="rounded-lg border px-4 py-2 text-sm hover:border-blue-500"
              >
                {live ? '下架' : '上架'}
              </button>
            </form>
          );
        })}
      </div>
      <section className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/50 p-6">
        <h2 className="font-semibold">MCP 查询预览 · Lovart</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          按当前状态生成，下一次查询生效。
        </p>
        {topics[0]?.resources.map((r) => (
          <a
            key={r.url}
            href={
              r.type === 'website'
                ? r.url
                : r.url.replace('https://www.dlgzz.com', '')
            }
            target="_blank"
            rel="noreferrer"
            className="mt-3 block text-sm text-blue-600"
          >
            {r.title} ↗
          </a>
        ))}
        {!topics.length && <p className="mt-4 text-sm">暂无可返回的内容</p>}
      </section>
    </main>
  );
}
