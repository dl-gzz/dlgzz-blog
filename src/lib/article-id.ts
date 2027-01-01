import {keyOf,labelPattern} from './template-label';
// Only whole article tokens. Never rewrite links, asset paths or protocol names.
export function shortCode(text:string){
  return text.replace(/(?<![a-z0-9_/#])D0(0[1-9]|[1-7]\d|9[1-9])(?![a-z0-9_])/gi,'D$1');
}
export function storageCode(text:string){
  return text.replace(/(?<![a-z0-9_/#])D(0[1-9]|[1-7]\d|9[1-9])(?![a-z0-9_])/gi,'D0$1');
}
export function articleCodes(text: string) {
  const codes = [
    ...new Set(
      Array.from(
        storageCode(text.normalize('NFKC'))
          .matchAll(/(?:^|[^a-z0-9_])d\s*(\d{3,})(?![a-z0-9_])/gi),
        (m) => 'D' + m[1]
      )
    ),
  ];
  return codes;
}
export function articleId(text:string) {
  const codes=articleCodes(text);
  return codes.length === 1 ? codes[0] : '';
}
export function validateArticle(
  items: { id: string; title: string }[],
  row: {
    id: string;
    title: string;
    kind: string;
    legacy?: boolean;
    skillId?: string;
    textService?: boolean;
    body: string;
    mcp?: boolean;
    usage?: string;
    palette?: string[];
    originals?: {label:string;url:string}[];
    links?: string[];
  },
  old?: { title: string }
) {
  const id = articleId(row.title);
  const colors=row.palette??[];
  const templates=row.originals??[];
  if(row.id==='d002' && (id!=='D002'||colors.length!==3||templates.length<3||
    !['海报01','PPT01','封面01'].every(label=>templates.some(t=>t.label===label))))
    throw Error('请检查三色、模板编号或关联网站');
  if (row.kind === 'article' && !row.legacy && (articleCodes(row.title).length > 1 ||
      (id && !/^D(?:\d{3}|[1-9]\d{3,})$/.test(id)))) throw Error('编号无效');
  if(new Set(templates.map(t=>keyOf(t.label))).size!==templates.length ||
    templates.some(t=>!labelPattern.test(t.label) || t.label!==t.label.normalize('NFKC') ||
      (/^https:/i.test(t.url) && (new URL(t.url).username || new URL(t.url).password))))
    throw Error('请检查三色、模板编号或关联网站');
  if (row.mcp && (
    (!colors.length && !row.links?.length && !templates.length && !row.skillId && !row.textService) ||
    (colors.length && (colors.length!==3 || new Set(colors.map(s=>s.toUpperCase())).size!==3))
  )) throw Error('请检查三色、模板编号或关联网站');
  if (
    row.mcp &&
    (row.kind !== 'article' ||
      row.legacy ||
      !id ||
      !storageCode(row.title).startsWith(id) ||
      !/[\p{L}\p{N}]/u.test(row.title.slice(id.length)) ||
      !/[\p{L}\p{N}]/u.test(row.body) ||
      !/[\p{L}\p{N}]/u.test(row.usage??''))
  )
    throw Error('请填写 D 编号、标题、正文与使用规则');
  if (row.kind !== 'article' || row.legacy) return;
  if (/(?:^|[^a-z0-9_])d\s*(8\d|90)(?![a-z0-9_])/i.test(row.title.normalize('NFKC'))) throw Error('系统工具编号不可用作文章编号');
  if (old && articleId(old.title) && articleId(old.title) !== id)
    throw Error('编号不可变');
  if (
    id &&
    (['D000', 'D001'].includes(id) || (id==='D002' && row.id!=='d002') ||
      items.some((i) => i.id !== row.id && articleId(i.title) === id))
  )
    throw Error('编号已占用');
}
