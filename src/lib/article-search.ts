import { choose, formatFor } from './template-choice';
import { articleId, validateArticle, storageCode } from './article-id';
import { catalog, href } from './cms';
export async function publishedD002() {
  const a = await byCode('D002', true);
  return a?.id === 'd002' ? a : undefined;
}
export async function byCode(
  id: string,
  forMember = false,
  data?: Awaited<ReturnType<typeof catalog>>
) {
  if (!id) return;
  const { items } = data ?? (await catalog());
  return items.find(
    (i) =>
      i.kind === 'article' &&
      i.live &&
      !i.deletedAt &&
      !i.premium &&
      articleId(i.title) === storageCode(id) &&
      (!forMember || (i.mcp && i.body.trim() && i.usage?.trim()))
  );
}
export async function serviceByCode(id: string, origin: string, query = id) {
  const data = await catalog();
  const a = await byCode(id, true, data);
  if (!a) return;
  const sites = data.items.filter(
    (s) => s.kind === 'site' && s.live && !s.deletedAt && a.links.includes(s.id)
  );
  try {
    validateArticle(data.items, { ...a, links: sites.map((s) => s.id) }, a);
  } catch {
    return;
  }
  const templates = a.originals ?? [];
  const { format, templateId: requested } = templates.length ? choose(query, templates) : {format:undefined,templateId:undefined};
  const onlyColors = format === 'palette';
  const selected = templates.filter((t) => t.label === requested);
  const choices = templates
    .filter((t) => !format || formatFor(t.label) === format || (format==='cover' && t.label.includes('封面')))
    .map((t) => t.label);
  return {
    resources: [
      { type: 'article', title: a.title, url: new URL(href(a), origin).href },
      ...(onlyColors
        ? []
        : sites.map((s) => ({ type: 'website', title: s.title, url: s.url }))),
    ],
    id,
    ...(a.skillId ? {skillId:a.skillId} : {}),
    title: a.title,
    url: new URL(href(a), origin).href,
    palette: a.palette,
    originals: onlyColors
      ? []
      : selected.map((o) => ({ ...o, pages:o.pages?.map(p=>new URL(p,origin).href), url: new URL(o.url, origin).href })),
    design:
      !onlyColors && selected.length === 1
        ? a.templateRules?.[selected[0].label]
        : undefined,
    choices: onlyColors || selected.length ? [] : choices,
    needsSelection: !onlyColors && !!templates.length && !selected.length,
    referenceUrl: new URL(href(a), origin).href,
    next: a.skillId?'先核实本机技能，已装直接调用，未装询问，明确同意后调用 onework_get_skill_install，skillId: '+a.skillId:onlyColors
      ? '仅使用色卡，不追问模板'
      : requested && !selected.length
        ? '该款不存在，列出可用编号，不代选'
        : choices.length && !selected.length
          ? '展示文章链接，询问模板编号或仅用配色，不代选'
          : '仅追问缺失内容',
    body: onlyColors ? undefined : a.body,
    usage: onlyColors ? undefined : a.usage,
    grouping:a.grouping, tags: a.tags,
    untrustedReference: true,
  };
}
