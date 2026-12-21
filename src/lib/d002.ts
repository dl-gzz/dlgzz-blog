export function isD002(query: string) {
  const codes = query.match(/[a-z]*d\d+[a-z0-9_]*/gi);
  return codes?.length === 1 && /^d002$/i.test(codes[0]);
}

export const d002 = {
  id:'D002', title:'当配色走进生活', tool:'onework_design_d002' as const,
  palette:{background:'#FFFBDC',main:'#78C6C4',accent:'#E8E760',ink:'#123C40'},
  instructions:'使用本次对话中的原文和素材，默认海报，明确要求演示文稿时用PPT。缺少主题才询问。调用本机可用的绘图或演示工具，交付PNG或可编辑PPTX，勿返回白板或参数代替成品。无法生成时说明限制。保留原文事实，不杜撰日期、地点或数据。导出前核对文字、数字、裁切和对比度。',
  typography:'中文粗黑体标题，中黑体正文，奶油底深青字，黄色只点亮一个焦点。长标题优先语义换行，不压扁字形。',
  poster:{
    canvas:[1080,1440], margin:64,
    layout:'顶部约四分之一放主标题，字号116px起，最多两行。中段用青绿主体占画宽约七成，背景留奶油色。底部左对齐排时间地点等，字号40px。用独立文字图层排字。',
    reference:'海风音乐节用青绿海浪托起一轮柠檬黄太阳。按新主题替换主物和点睛物，保留简洁平面插画、大色块和轻微纸纹。'
  },
  ppt:{
    canvas:[1920,1080],margin:108,
    layout:'每页一句结论，标题44pt，正文24pt。左侧四成放核心信息，右侧六成放图表或主题图。图表、文字可编辑。',
    reference:'季度汇报左侧突出增长数字，右侧青绿柱形中用黄标出重点月份。没有数据就用图文，不虚构图表。'
  }
};
