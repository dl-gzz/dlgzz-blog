import 'server-only';
import { getDb } from '@/db';
import { sql } from 'drizzle-orm';
import { cache } from 'react';

type Item = 'article' | 'directory';
let ready: Promise<void> | undefined;
async function store() {
  const db = await getDb();
  ready ??= db
    .transaction(async (tx) => {
      await tx.execute(sql`CREATE SCHEMA IF NOT EXISTS onework_private`);
      await tx.execute(sql`CREATE TABLE IF NOT EXISTS onework_private.lovart_publication (
   item text PRIMARY KEY CHECK (item IN ('directory','article')),
   live boolean NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
 )`);
    })
    .catch((err) => {
      ready = undefined;
      throw err;
    });
  await ready;
  return db;
}

export const publication = cache(async () => {
  try {
    const rows = await (await store()).execute<{ item: Item; live: boolean }>(
      sql`SELECT item,live FROM onework_private.lovart_publication`
    );
    const state = { article: true, directory: true, available: true };
    for (const row of rows) state[row.item] = row.live;
    return state;
  } catch {
    console.error('Lovart publication status unavailable');
    return { article: false, directory: false, available: false };
  }
});

export async function setLive(item: Item, live: boolean) {
  await (
    await store()
  ).execute(sql`INSERT INTO onework_private.lovart_publication(item,live)
 VALUES (${item},${live}) ON CONFLICT (item) DO UPDATE SET live=excluded.live, changed_at=now()`);
}
export function visiblePost(post: { slugs: string[] }, live: boolean) {
  return live || post.slugs.join('/') !== 'lovart-cover';
}
export async function listed<T extends { slugs: string[] }>(posts: T[]) {
  const { article } = await publication();
  return posts.filter((post) => visiblePost(post, article));
}
