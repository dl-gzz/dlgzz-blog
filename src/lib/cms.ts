import {seedGroups} from './group-seed.cjs';
import {grouping} from './article-groups';
import 'server-only';
import { createHash } from 'node:crypto';
import { release } from './skill-release';
import seed from '../../skill-releases/onework-xiaozhao/article.json';
import {labelPattern,storedImage} from './template-label';
import {decodeOriginal} from './cms-original';
import {validateArticle} from './article-id';
import {migrateD002} from './d002-cms';
import { getDb } from '@/db';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const name = z.string().trim().min(1).max(120);
const pageUrl = z.string().max(1400000).refine(s=>s.startsWith('data:image/')||storedImage.test(s));
const images = (t:{url:string;pages?:string[]})=>[t.url,...(t.pages??[])];
const fields = z.object({
  templateRules:z.record(z.string().regex(labelPattern),z.object({
    name:z.string().trim().max(120).optional(),
    reference:z.string().trim().max(240).optional(),
    output:z.string().trim().max(240).optional(),
    colors:z.string().trim().max(2000).optional(),
    layout:z.string().trim().min(1).max(4000),
  })).optional(),
  kind: z.enum(['article', 'site']),
  title: name,
  summary: z.string().trim().max(600),
  grouping: grouping.optional(),
  tags: z.array(name).max(20),
  links: z.array(z.string().max(100)).max(30),
  url: z.string().max(1000),
  palette:z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).max(12).optional(),
  originals:z.array(z.object({label:name,pages:z.array(pageUrl).max(7).optional(),url:z.string().max(1400000).refine(s=>s.startsWith('data:image/')||storedImage.test(s)||(s.length<=2048&&s.startsWith('https://')&&URL.canParse(s)))})).max(99).optional(),
  mcp:z.boolean().optional(),
  usage:z.string().trim().max(8000).optional(),
  body: z.string().max(80000),
});
export type Entry = z.infer<typeof fields> & {
  publishing?: { origin: string; draft: boolean; receipt: string };
  inlineImages?: Record<string,string>;
  textService?: boolean;
  id: string;
  live: boolean;
  deletedAt?: string;
  legacy?: boolean;
  skillId?: string;
  premium?: boolean;
  cover?: string;
};
export type Asset = {
  id: string;
  title: string;
  live: boolean;
  deletedAt?: string;
  board?: string;
  locked?: boolean;
  retired?: boolean;
};
export type Catalog = {
  d002Migrated?: boolean;
  retiredPosts?: string[];
  assets?: Asset[];
  items: Entry[];
  tags: string[];
  version: number;
};
export const href = (i: Entry) =>
  i.kind === 'site'
    ? '/directory#' + i.id
    : i.legacy
      ? '/blog/' + i.id
      : '/blog/read/' + i.id;
let ready: Promise<void> | undefined;
async function init() {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(490816,1)`);
    await tx.execute(sql`create schema if not exists onework_private`);
    await tx.execute(
      sql`create table if not exists onework_private.cms (id int primary key, doc jsonb not null)`
    );
    await tx.execute(
      sql`create table if not exists onework_private.cms_cover (id uuid primary key, data bytea not null)`
    );
    await tx.execute(sql`create table if not exists onework_private.cms_original (id uuid primary key, data bytea not null)`);
    const [existing]=await tx.execute(sql`select doc from onework_private.cms where id=1 for update`);
    if(existing){
      const current=existing.doc as Catalog;
      if(!migrateD002(current))await seedGroups(tx,current);
      else await tx.execute(sql`update onework_private.cms set doc=${JSON.stringify(current)}::jsonb where id=1`);
      return;
    }
    await tx.execute(
      sql`create table if not exists onework_private.lovart_publication(item text primary key,live boolean not null)`
    );
    const old = await tx.execute(
      sql`select item,live from onework_private.lovart_publication`
    );
    const { blogSource } = await import('./source');
    const items: Entry[] = blogSource
      .getPages('zh')
      .filter((p) => p.data.published)
      .map((p) => {
        const id = p.slugs.join('/');
        return {
          id,
          kind: 'article',
          title: p.data.title,
          summary: p.data.description || '',
          tags:
            id === 'lovart-cover'
              ? ['Lovart', '封面设计']
              : id.startsWith('workbuddy')
                ? ['WorkBuddy']
                : [],
          links: p.data.tools || [],
          body: '',
          url: '',
          premium: p.data.premium,
          legacy: true,
          live:
            id !== 'lovart-cover' ||
            !old.some((r) => r.item === 'article' && !r.live),
        };
      });
    items.unshift({
      kind: 'site',
      id: 'lovart',
      title: 'Lovart',
      url: 'https://lovart.ai/',
      summary: 'AI 设计智能体',
      tags: ['Lovart', '封面设计'],
      links: [],
      body: '',
      live: !old.some((r) => r.item === 'directory' && !r.live),
    });
    const doc = {
      items,
      tags: ['Lovart', '封面设计', 'WorkBuddy'],
      version: 1,
    };
    migrateD002(doc);
    await tx.execute(
      sql`insert into onework_private.cms values(1,${JSON.stringify(doc)}::jsonb) on conflict do nothing`
    );
  });
}
export async function catalog(): Promise<Catalog> {
  ready ??= init().catch((e) => {
    ready = undefined;
    throw e;
  });
  await ready;
  const [r] = await (await getDb()).execute(
    sql`select doc from onework_private.cms where id=1`
  );
  const doc = r.doc as Catalog & { categories?: string[] };
  // Retire the old taxonomy on the next normal save, without touching tags.
  delete doc.categories;
  for (const item of doc.items) delete (item as Entry & { category?: string }).category;
  return doc;
}
export async function mutate(input: unknown, file?: File, legacyText?: string, panel?:{
  publishing:NonNullable<Entry['publishing']>;
  textService?:boolean;
  images?:Record<string,string>;
  uploads?:Map<string,Buffer>;
}) {
  const op = z
    .object({
      action: z.enum([
        'save',
        'importSkill',
        'trash',
        'restore',
        'purge',
        'resource',
        'toggle',
        'tags',
      ]),
      operation: z
        .enum(['trash', 'restore', 'toggle', 'edit', 'upload'])
        .optional(),
      title: name.optional(),
      board: z.string().max(500000).optional(),
      version: z.number().int(),
      target: z.enum(['entry', 'asset']).optional(),
      confirmation: z.string().optional(),
      id: z.string().optional(),
      live: z.boolean().optional(),
      from: name.optional(),
      to: name.optional(),
      entry: fields.optional(),
      clear: z.boolean().optional(),
    })
    .parse(input);
  const c = await catalog();
  if (op.version !== c.version) throw Error('stale');
  let image: Buffer | undefined;
  const uploads=panel?.uploads??new Map<string,Buffer>();
  const priorImages=Object.values(c.items.find(i=>i.id===op.id)?.inlineImages??{});
  const previous=c.items.find(i=>i.id===op.id)?.originals??[];
  let key = '';
  let unusedCover: string | undefined;
  let archive: Buffer | undefined;
  if (op.action==='importSkill') {
    if(!file || file.size!==release.sizeBytes || op.title!==seed.title || c.items.some(i=>i.skillId===release.id))throw Error('invalid');
    archive=Buffer.from(await file.arrayBuffer());
    if(createHash('sha256').update(archive).digest('hex')!==release.sha256)throw Error('invalid');
    const row:Entry={...seed,id:randomUUID(),kind:'article',skillId:release.id,live:true,mcp:true,
      tags:[],links:[],url:'',usage:'先检查本机小招，用户明确要求安装时调用 onework_get_skill_install，skillId 为 '+release.id+'。不覆盖已有文件。'};
    validateArticle(c.items,row);
    c.items.unshift(row);
  } else if (op.action === 'purge') {
    if (!op.id || !op.target) throw Error('invalid');
    const asset = op.target === 'asset';
    const rows = asset
      ? (await (await import('./cms-resources')).adminCatalog(c)).assets
      : c.items;
    const item = rows.find((row) => row.id === op.id);
    if (!item?.deletedAt || item.live || ('locked' in item && item.locked)
      || op.confirmation !== item.title) throw Error('purge');
    if (asset) {
      c.assets = (c.assets ?? []).filter((row) => row.id !== item.id);
      // Built-ins are regenerated from the registry. Keep only a denial rule.
      if (!('board' in item && item.board))
        c.assets.push({ id: item.id, title: '', live: false, retired: true });
    } else if ('kind' in item) {
      c.items = c.items.filter((row) => row.id !== item.id);
      if (item.legacy) (c.retiredPosts ??= []).push(item.id);
      if (item.cover && !c.items.some((row) => row.cover === item.cover))
        unusedCover = item.cover;
    } else throw Error('invalid');
  } else if (op.action === 'resource') {
    const { assets } = await (await import('./cms-resources')).adminCatalog(c);
    const a = assets.find((i) => i.id === op.id);
    if (
      op.operation === 'upload' ||
      (op.operation === 'edit' && a?.board && op.board)
    ) {
      if (!op.title || !op.board || a?.deletedAt) throw Error('invalid');
      const raw = JSON.parse(op.board);
      const { validateDocument } = await import(
        '@/components/own-whiteboard/core/model'
      );
      const doc = validateDocument(
        raw.format === 'oneworker-whiteboard-bundle' &&
          raw.version === 1 &&
          raw.assets?.length === 0
          ? raw.document
          : raw
      );
      if (
        doc.pages.some((p) =>
          p.shapes.some(
            (s) =>
              ![
                'text',
                'note',
                'rectangle',
                'rect',
                'ellipse',
                'triangle',
                'line',
                'arrow',
                'draw',
                'highlight',
                'frame',
              ].includes(s.type) || s.props.assetId
          )
        )
      )
        throw Error('board');
      const board = JSON.stringify(doc);
      if (op.operation === 'upload')
        assets.unshift({
          id: 'board:' + randomUUID(),
          title: op.title,
          board,
          live: false,
        });
      else if (a) {
        a.title = op.title;
        a.board = board;
      }
    } else if (!a || a.locked) throw Error('invalid');
    else if (op.operation === 'restore' && a.deletedAt) {
      delete a.deletedAt;
      a.live = false;
    } else if (a.deletedAt) throw Error('invalid');
    else if (op.operation === 'trash') {
      a.deletedAt = new Date().toISOString();
      a.live = false;
    } else if (op.operation === 'toggle' && op.live !== undefined)
      a.live = op.live;
    else if (op.operation === 'edit' && a.id.startsWith('board:') && op.title)
      a.title = op.title;
    else throw Error('invalid');
    // Persist only the edited item, never a snapshot of membership or source status.
    const changed = op.operation === 'upload' ? assets[0] : a;
    if (!changed) throw Error('invalid');
    c.assets = [...(c.assets ?? []).filter(row => row.id !== changed.id), changed];
  } else if (op.action === 'tags') {
    const list = c[op.action];
    const { from, to } = op;
    if (
      (!from && !to) ||
      (from && !list.includes(from)) ||
      (to && list.includes(to))
    )
      throw Error('invalid');
    if (from) {
      for (const row of c.items) {
        if (row.tags.includes(from)) {
          row.tags = to
            ? row.tags.map((t) => (t === from ? to : t))
            : row.tags.filter((t) => t !== from);
        }
      }
      list.splice(list.indexOf(from), 1);
    }
    if (to) list.push(to);
  } else {
    const old = c.items.find((i) => i.id === op.id);
    if (op.id && !old) throw Error('missing');
    if (old?.deletedAt && op.action !== 'restore') throw Error('invalid');
    if (op.action === 'restore' && old?.deletedAt) {
      delete old.deletedAt;
      old.live = false;
    } else if (old?.deletedAt) throw Error('invalid');
    else if (op.action === 'trash' && old) {
      if(old.publishing)old.publishing.draft=false;
      old.deletedAt = new Date().toISOString();
      old.live = false;
      if (old.kind === 'site')
        for (const row of c.items)
          row.links = row.links.filter((id) => id !== old.id);
    } else if (op.action === 'toggle') {
      if (!old || op.live === undefined) throw Error('invalid');
      if (op.live && old.mcp) validateArticle(c.items,old,old);
      old.live = op.live;
      if(old.publishing) old.publishing.draft=false;
    } else {
      if (op.action !== 'save') throw Error('invalid');
      const e = fields.parse(op.entry);
      if (old && old.kind !== e.kind) throw Error('invalid');
      if (
        (!panel && e.tags.some((t) => !c.tags.includes(t))) ||
        e.links.some(
          (id) =>
            !c.items.some(
              (i) => !i.deletedAt && i.kind === 'site' && i.id === id
            )
        )
      )
        throw Error('invalid');
      if (e.kind === 'site') {
        const u = new URL(e.url);
        if (u.protocol !== 'https:' || u.username || u.password)
          throw Error('url');
        e.url = u.href;
        e.links = [];
        e.body = '';
      } else {
        e.url = '';
        if (old?.legacy) e.body = legacyText ?? old.body;
        else if (!e.body.trim()) throw Error('body');
      }
      const row: Entry = {
        ...(old || { id: randomUUID(), live: false }),
        ...e,
      };
      if(panel){
        row.publishing=panel.publishing;
        row.inlineImages=panel.images;
        row.textService=panel.textService;
        for(const tag of row.tags)if(!c.tags.includes(tag))c.tags.push(tag);
      }
      if(row.originals?.length && (row.kind!=='article'||row.legacy||row.premium))throw Error('invalid');
      const slots=(row.originals??[]).flatMap(t=>images(t).map((url,index)=>({t,index,url})));
      if(slots.reduce((n,{url})=>n+(url.startsWith('data:')?Buffer.byteLength(url.slice(url.indexOf(',')+1),'base64'):0),0)>1048576)throw Error('image');
      for(const {t,url,index} of slots){
        if(url.startsWith('https:')&&storedImage.test(new URL(url).pathname))throw Error('invalid');
        if(storedImage.test(url)&&!previous.some(o=>o.label===t.label&&images(o).includes(url)))throw Error('invalid');
        if(url.startsWith('data:')){
          const id=randomUUID();
          uploads.set(id,await decodeOriginal(url));
          if(index) t.pages![index-1]='/api/cms-original/'+id;
          else t.url='/api/cms-original/'+id;
        }
      }
      validateArticle(c.items,row,old);
      if(row.templateRules){
        const labels=new Set(row.originals?.map(t=>t.label));
        if(Object.keys(row.templateRules).some(k=>!labels.has(k)))throw Error('请检查三色、模板编号或关联网站');
      }
      if(row.originals?.some(t=>(row.id==='d002'||storedImage.test(t.url)||old?.templateRules?.[t.label]||!previous.some(p=>p.label===t.label)&&row.mcp)&&!row.templateRules?.[t.label]?.layout))
        throw Error('请检查三色、模板编号或关联网站');
      if (op.clear) delete row.cover;
      if (file?.size) {
        if (file.size > 1024 * 1024) throw Error('size');
        image = Buffer.from(await file.arrayBuffer());
        if (
          image.toString('ascii', 0, 4) !== 'RIFF' ||
          image.toString('ascii', 8, 16) !== 'WEBPVP8 ' ||
          image.readUInt32LE(4) !== image.length - 8 ||
          image.readUInt16LE(26) > 2048 ||
          image.readUInt16LE(28) > 2048
        )
          throw Error('image');
        key = randomUUID();
        row.cover = key;
      }
      if (old) c.items[c.items.indexOf(old)] = row;
      else c.items.unshift(row);
    }
  }
  c.version++;
  await (await getDb()).transaction(async (tx) => {
    if (image)
      await tx.execute(
        sql`insert into onework_private.cms_cover values(${key},decode(${image.toString('base64')},'base64'))`
      );
    const rows = await tx.execute(
      sql`update onework_private.cms set doc=${JSON.stringify(c)}::jsonb where id=1 and (doc->>'version')::int=${op.version} returning id`
    );
    if (!rows.length) throw Error('stale');
    if(archive){
      await tx.execute(sql`create table if not exists onework_private.skill_zip (digest text primary key, data bytea not null)`);
      await tx.execute(sql`insert into onework_private.skill_zip values(${release.sha256},decode(${archive.toString('base64')},'base64'))`);
    }
    for(const [id,bytes] of uploads)await tx.execute(sql`insert into onework_private.cms_original values(${id},decode(${bytes.toString('base64')},'base64'))`);
    for(const url of [...previous.flatMap(images),...priorImages])if(storedImage.test(url)&&!c.items.some(i=>i.originals?.some(t=>images(t).includes(url))||Object.values(i.inlineImages??{}).includes(url)))
      await tx.execute(sql`delete from onework_private.cms_original where id::text=${url.split('/').pop()}`);
    if (unusedCover)
      await tx.execute(sql`delete from onework_private.cms_cover where id=${unusedCover}::uuid`);
  });
  return c;
}
