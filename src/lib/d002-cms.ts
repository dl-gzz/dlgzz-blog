import type { Catalog, Entry } from './cms';
import { articleId } from './article-id';
import { d002, templateIds, designs } from './d002';

function defaults(){
  return Object.fromEntries((Object.keys(templateIds) as (keyof typeof templateIds)[])
    .map(k=>[templateIds[k],{...designs[k]}]));
}

export const paths = {
  poster: 'poster.png',
  ppt: 'slide.png',
  cover: 'portrait.png',
};
export function seedD002(): Entry {
  return {
    kind: 'article',
    id: 'd002',
    title: d002.title,
    live: true,
    mcp: true,
    summary: '一组配色，三种用法：海报、PPT 和杂志封面。',
    body: '点击色卡或原稿放大查看。在已连接的智能体中说「打开 D002 配色」，选择海报01、PPT01、封面01，或只用配色自由排版。',
    usage: d002.instructions,
    templateRules:defaults(),
    tags: [],
    links: [],
    url: '',
    palette: [d002.palette.teal, d002.palette.lemon, d002.palette.cream],
    originals: (Object.keys(paths) as (keyof typeof paths)[]).map((key) => ({
      label: templateIds[key],
      url: new URL(paths[key], d002.referenceUrl).href,
    })),
  };
}
export function migrateD002(c: Catalog) {
  if (c.d002Migrated) {
    const row=c.items.find(i=>i.kind==='article' && i.id==='d002');
    if(!row || row.templateRules!==undefined)return false;
    row.templateRules=defaults();
    c.version++;
    return true;
  }
  if (!c.items.some((a) => a.id === 'd002' || articleId(a.title) === 'D002'))
    c.items.unshift(seedD002());
  c.d002Migrated = true;
  c.version++;
  return true;
}
