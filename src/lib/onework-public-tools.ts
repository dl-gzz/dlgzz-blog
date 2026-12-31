import type { OneWorkMcpToolName as Legacy } from './onework-mcp';

// Only merge operations with the same grant and charging class. CMS, audit
// and execution continue to use the leaf names, including for old clients.
const groups = [
  ['onework_find_topic','文章、网站与互动课件',{topic:'onework_find_topic',courseware:'onework_find_courseware'}],
  ['onework_design','设计参考',{D002:'onework_design_d002',ranking:'onework_local_ranking'}],
  ['onework_local_skill','本机技能',{D001:'onework_local_quote',mono:'onework_local_mono'}],
  ['onework_knowledge','会员知识检索与原文（每次成功调用计次）',{search:'onework_search_knowledge',source:'onework_get_knowledge_source'}],
  ['onework_account','我的权益与用量',{entitlements:'onework_get_entitlements',usage:'onework_get_usage'}],
] as const satisfies readonly (readonly [string,string,Record<string,Legacy>])[];

const titles: Partial<Record<Legacy,string>> = {
  onework_resolve_capability:'统一入口 · 按 D 编号、名称或需求找服务',
  onework_list_knowledge_catalog:'可用知识包目录（不扣次）',
  onework_query_analytics:'数据分析 · 验证或执行',
  onework_begin_expert_use:'专家任务 · 确认使用一次额度',
};
const labels: Partial<Record<Legacy,string>> = {
  onework_design_d002:'D002 配色',
  onework_local_ranking:'阶梯排行榜',
  onework_local_quote:'D001 报价小程序',
  onework_local_mono:'黑白极简公众号排版',
};
type Tool = {
  name:Legacy; description:string; annotations?:{readOnlyHint?:boolean};
  inputSchema:{properties:Record<string,unknown>;required?:readonly string[]};
};
const grouped=new Set<string>(groups.flatMap(([, ,routes])=>Object.values(routes)));

export function listPublicTools(tools:readonly Tool[],enabled:(name:Legacy)=>boolean){
  const visible=tools.filter(t=>enabled(t.name));
  const result: unknown[]=visible.filter(t=>!grouped.has(t.name)).map(t=>({
    ...t,...(titles[t.name]?{title:titles[t.name]}:{})
  }));
  for(const [name,title,routes] of groups){
    const choices:string[]=[];
    const descriptions:string[]=[];
    const properties:Record<string,unknown>={};
    let readonly=true;
    for(const [key,leaf] of Object.entries(routes)){
      const t=visible.find(t=>t.name===leaf);
      if(!t)continue;
      choices.push(key);
      readonly &&= t.annotations?.readOnlyHint===true;
      for(const [field,value] of Object.entries(t.inputSchema.properties)){
        if(field==='mode' && properties.mode){
          properties.mode={type:'string',enum:['download','install','skill','run']};
        }else properties[field]=value;
      }
      descriptions.push(key+' '+(labels[t.name]??'')+'：'+t.description);
    }
    if(!choices.length)continue;
    const topic=name==='onework_find_topic';
    const required=topic&&choices.includes('topic')?['query']:['operation'];
    if(topic&&!required.includes('query'))required.push('query');
    if(name==='onework_local_skill')required.push('mode');
    result.push({name,title:choices.includes('D001')?'D001 报价小程序 · '+title:choices.includes('D002')?'D002 配色 · '+title:title,description:[
      topic?'省略 operation 仅查询主题；courseware 只查课件。':'必须指定 operation，只填该操作所需字段。',
      name==='onework_knowledge'?'search 必传 query；source 必传 documentId。不得自动连查。':'',
      name==='onework_local_skill'?'安装须本人同意。D001 下载 mode=download，安装 mode=install；mono 技能 mode=skill。':'',
      ...descriptions
    ].filter(Boolean).join('\n'),
      inputSchema:{type:'object',additionalProperties:false,required,
        properties:{operation:{type:'string',enum:choices},...properties}},
      ...(readonly?{annotations:{readOnlyHint:true,openWorldHint:false}}:{})
    });
  }
  return result;
}

export function expandPublicCall(tools:readonly Tool[],name:string,args:Record<string,unknown>){
  const group=groups.find(g=>g[0]===name);
  if(!group || (name==='onework_find_topic'&&!Object.hasOwn(args,'operation')))return;
  const {operation,...input}=args;
  const target=Object.entries(group[2]).find(([key])=>key===operation)?.[1];
  const leaf=tools.find(t=>t.name===target);
  if(!leaf)return null;
  const schema=leaf.inputSchema;
  if(Object.keys(input).some(k=>!Object.hasOwn(schema.properties,k)) ||
    schema.required?.some(k=>!Object.hasOwn(input,k)) ||
    (name==='onework_local_skill' && !(operation==='D001'?['download','install']:['skill','run','install']).includes(typeof input.mode==='string'?input.mode:'')))return null;
  return {name:leaf.name,args:input};
}
