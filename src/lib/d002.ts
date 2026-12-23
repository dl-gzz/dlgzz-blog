export const templateIds = {poster:'海报01',ppt:'PPT01',cover:'封面01'} as const;
const legacy:Partial<Record<keyof typeof templateIds,string>> = {poster:'D002-01',ppt:'D002-02',cover:'D002-03'};
const labelPattern = /(?:^|[^a-z0-9_])((?:D?002配色[·、，, ]*|D002 +)?(?:海报|PPT|封面|杂志)0[0-9]+)(?![a-z0-9_])/gi;
export function numberedDesign(id:string) {
  const label=id.toUpperCase().replace(/^(?:D?002配色[·、，, ]*|D002 +)/,'').replace('杂志','封面').replace(/ /g,'');
  return (Object.keys(templateIds) as (keyof typeof templateIds)[]).find(k=>templateIds[k]===label || legacy[k]===label);
}
function labels(query:string) {
  query=query.normalize('NFKC').replace(/(海报|封面|杂志|PPT)\s*第?\s*(零?[一二]|0?[12])(?:号|款)?(?![0-9])/gi,(_,kind,n)=>kind+'0'+(/[一1]/.test(n)?1:2));
  return Array.from(query.matchAll(labelPattern),m=>m[1]);
}
export function isD002(query: string) {
  query=query.normalize('NFKC').replace(/配色\s*(?:002|零零二)(?![a-z0-9_])/gi,'D002 ');
  if (/^(?:请)?(?:打开|查看|看看|看一下)?\s*002(?:参考页|网页)?[。！]?$/u.test(query.trim())) return true;
  const names=labels(query);
  if(!names.length && /这[个套组]*配色/.test(query) && !/D\d/i.test(query))return true;
  const codes = query.match(/[a-z]*d\d+[a-z0-9_]*(?:-[a-z0-9_-]*)?/gi);
  if (names.length) return names.length===1 && !!numberedDesign(names[0]) && (!codes || (codes.length===1 && /^d002$/i.test(codes[0])));
  return codes?.length === 1 && (/^d002$/i.test(codes[0]) || !!numberedDesign(codes[0]));
}

export const d002 = {
  referenceUrl:'https://www.dlgzz.com/d002/index.html',
  id:'D002', title:'D002 配色', tool:'onework_design_d002' as const,
  palette:{cream:'#FFFBDC',teal:'#78C6C4',lemon:'#E8E760'},
  instructions:'展示可点击的D002 配色参考链接。已选模板时不要再问编号。缺少作品内容才询问主题或素材。先按三色和各自用途分配画面，再看所附唯一原稿的构图、质感和层次，用对话中的新内容创作。不要复制示例文字、品牌或数据。核对文案和可读性，使用可用工具直接交付文件，不返回白板。若无法生成请说明。'
};
export const designs = {
  poster:{
    name:'海报', reference:'海风音乐节平面原稿', output:'1080×1440 PNG',
    colors:'青绿铺底，柠檬黄做大焦点，奶油白做标题和插画高光。',
    layout:'上方是有力度的手写标题，中间主体占约三分之二，细密的曲线和纹理围绕黄色焦点形成动势。下方横排活动信息。按主题重画主物，保留插画细节和纸张质感，不画灯箱或街景。'
  },
  ppt:{
    name:'PPT', reference:'季度汇报第四版横版原页', output:'16:9 可编辑 PPTX',
    colors:'奶油白铺底，青绿显示常规数据，柠檬黄强调一项重点。文字用深青色保证对比度。',
    layout:'左上放结论标题，左四成突出关键数字及说明，右六成放可编辑图表。留足空白，无数据改用图文。保留横版整页，不加设备外框。'
  },
  cover:{
    name:'封面', reference:'这个冬天穿什么人物封面', output:'1080×1440 PNG',
    colors:'奶油白背景，青绿作为人物服装主色，柠檬黄点缀配饰。大字用深青色。',
    layout:'杂志式三层构图。左上超大刊头，人物全身居中偏右，自然跨步、反向摆臂，前景粗体标题横过衣摆，避开脸部。保持窄边距，字形不压扁。'
  }
};
export function designKind(text:string):keyof typeof designs {
  const exact = numberedDesign(labels(text)[0] ?? text.match(/D002-\d+/i)?.[0] ?? '');
  if (exact) return exact;
  if (/封面|杂志|雜誌|cover|magazine/i.test(text)) return 'cover';
  if (/ppt|演示文稿|幻灯片|汇报页|slides/i.test(text)) return 'ppt';
  return 'poster';
}

export function selection(text:string):{templateId?:string,format?:string} {
  const compact=text.normalize('NFKC').replace(/配色(?:002|零零二)/g,'配色').replace(/\s/g,'');
  if (/palette|(?:只|仅)(?:想|需要|要|取|看|给我|使用|用|拿|参考|借用|提供){0,3}(?:这[套组个])?(?:配色|色号|色卡|颜色)|不(?:想|需要)?(?:使用|套用|套|用|要|参考)(?:任何|你们的|这个|原)?模板|(?:版式|排版|布局|构图)(?:自由|自己|自行)/i.test(compact))
    return {format:'palette'};
  const exact=numberedDesign(labels(text)[0] ?? text.match(/D002-\d+/i)?.[0] ?? '');
  if(exact)return {templateId:templateIds[exact]};
  if(!/海报|poster|封面|杂志|雜誌|cover|magazine|ppt|演示文稿|幻灯片|汇报页|slides/i.test(text))return /色号|色卡|色值/.test(text)?{format:'palette'}:{};
  return {format:designKind(text)};
}
