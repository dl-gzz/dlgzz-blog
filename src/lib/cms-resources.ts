import 'server-only';
import { getDb } from '@/db';
import { sql } from 'drizzle-orm';
import { findPublishedCourseware } from './courseware-catalog';
import { catalog, type Catalog, type Asset } from './cms';
export async function adminCatalog(input?: Catalog) {
  const c = input ?? (await catalog());
  const { TOOLS } = await import('./onework-mcp');
  const db = await getDb();
  const [r] = await db.execute(
    sql`select to_regclass('public.knowledge_packs') as packs`
  );
  const packs = r.packs
    ? await db.execute(
        sql`select id,name,status from public.knowledge_packs order by name`
      )
    : [];
  const registry: Asset[] = [
    ...findPublishedCourseware().map((p) => ({
      id: 'board:' + p.id,
      title: p.title,
      live: true,
    })),
    { id: 'skill:workbuddy-automation', title: 'WorkBuddy 自动化', live: true },
    { id: 'skill:quote-local', title: 'D001 · 报价小程序', live: true },
    { id: 'skill:mono-local', title: '黑白极简 · 公众号排版', live: true },
    ...TOOLS.map((t) => ({ id: 'tool:' + t.name, title: t.name, live: true })),
    ...packs.map((p) => ({
      id: 'pack:' + p.id,
      title: String(p.name),
      live: p.status === 'active',
      locked: p.status !== 'active',
    })),
  ];
  const assets = registry.map<Asset>((a) => {
    const saved = c.assets?.find((i) => i.id === a.id);
    return {
      ...a,
      ...saved,
      title: a.id.startsWith('pack:') ? a.title : saved?.title ?? a.title,
      locked: a.locked,
      live: !a.locked && (saved?.live ?? a.live),
    };
  });
  assets.push(...(c.assets || []).filter((a) => a.board));
  return { ...c, assets: assets.filter((a) => !a.retired) };
}
export async function policies() {
  if (!process.env.DATABASE_URL) return [] as Asset[];
  const db = await getDb();
  const [r] = await db.execute(
    sql`select to_regclass('onework_private.cms') as cms`
  );
  if (!r.cms) return [] as Asset[];
  const [row] = await db.execute(
    sql`select doc->'assets' as assets from onework_private.cms where id=1`
  );
  return (row?.assets || []) as Asset[];
}
export const disabled = (rows: Asset[], id: string) =>
  rows.some((a) => a.id === id && (!a.live || a.deletedAt));
export const toolEnabled = (rows: Asset[], name: string) =>
  !disabled(rows, 'tool:' + name) &&
  !disabled(
    rows,
    'skill:' +
      (
        {
          onework_local_quote: 'quote-local',
          onework_local_mono: 'mono-local',
          onework_get_skill_install: 'workbuddy-automation',
        } as Record<string, string>
      )[name]
  );
