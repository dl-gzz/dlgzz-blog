import { catalog, href } from '@/lib/cms';
export const dynamic = 'force-dynamic';
export default async function Directory() {
  const c = await catalog();
  const sites = c.items.filter((s) => s.live && s.kind === 'site');
  return (
    <main className="mx-auto min-h-[65vh] max-w-6xl px-6 py-16">
      <h1 className="text-4xl font-semibold">网站导航</h1>
      {!sites.length && <p className="mt-8">暂无已上架的网站</p>}
      {c.categories
        .filter((k) => sites.some((s) => s.category === k))
        .map((k) => (
          <section key={k} className="mt-10">
            <h2 className="mb-5 text-xl font-semibold">{k}</h2>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {sites
                .filter((s) => s.category === k)
                .map((s) => (
                  <article
                    id={s.id}
                    key={s.id}
                    className="scroll-mt-24 rounded-2xl border p-6 shadow-sm"
                  >
                    {s.cover && (
                      <img
                        className="mb-5 aspect-video w-full rounded-xl object-cover"
                        src={'/api/cms-cover/' + s.cover}
                        alt=""
                      />
                    )}
                    <h3 className="text-2xl font-semibold">{s.title}</h3>
                    <p className="my-3 text-sm text-muted-foreground">
                      {s.summary}
                    </p>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600"
                    >
                      {new URL(s.url).hostname} ↗
                    </a>
                    {c.items
                      .filter((a) => a.live && a.links.includes(s.id))
                      .map((a) => (
                        <a
                          key={a.id}
                          className="mt-5 block border-t pt-4 hover:text-blue-600"
                          href={href(a)}
                        >
                          {a.title} →
                        </a>
                      ))}
                  </article>
                ))}
            </div>
          </section>
        ))}
    </main>
  );
}
