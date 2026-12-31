import {shortCode} from './article-id';
import type { OneWorkMcpToolName as Legacy } from './onework-mcp';

// Only merge operations with the same grant and charging class. CMS, audit
// and execution continue to use the leaf names, including for old clients.
const groups = [
  ['onework_find_topic','文章、网站与互动课件',{topic:'onework_find_topic',courseware:'onework_find_courseware'}],
  ['onework_design','设计参考',{D02:'onework_design_d002',ranking:'onework_local_ranking'}],
  ['onework_local_skill','本机技能',{D01:'onework_local_quote',mono:'onework_local_mono'}],
  ['onework_knowledge','会员知识检索与原文（每次成功调用计次）',{search:'onework_search_knowledge',source:'onework_get_knowledge_source'}],
  ['onework_account','我的权益与用量',{entitlements:'onework_get_entitlements',usage:'onework_get_usage'}],
] as const satisfies readonly (readonly [string,string,Record<string,Legacy>])[];

// Two digits only: D80–D90 only; D080–D090 stay three digits. Never pad or renumber.
const systems = [
  ['D80','统一服务查询','onework_resolve_capability','按文章编号、名称或需求找服务'],
  ['D81','主题与课件查询','onework_find_topic','找文章、网站和互动课件'],
  ['D82','设计参考查询','onework_design','查配色或排行榜版式'],
  ['D83','本机技能交付','onework_local_skill','提供报价或排版的本机工具'],
  ['D84','技能安装指引','onework_get_skill_install','获同意后按技能标识获取安装说明'],
  ['D85','在线文章排版','onework_format_article','按用户提供的正文排版'],
  ['D86','知识包目录查询','onework_list_knowledge_catalog','查看可用知识包，不扣次'],
  ['D87','会员知识检索','onework_knowledge','检索或读取原文，单独调用会计次'],
  ['D88','权益与用量查询','onework_account','查看本人的权益或用量'],
  ['D89','数据分析服务','onework_query_analytics','验证或执行数据分析'],
  ['D90','专家额度使用','onework_begin_expert_use','明确确认后才可单独启动专家任务'],
] as const;

function titled<T extends {name:string;description:string}>(tool:T){
  const row=systems.find(r=>r[2]===tool.name);
  if(!row)throw Error('Missing system identifier: '+tool.name);
  const title=row[0]+' '+row[1];
  return {...tool,title,description:title+'。系统号只查说明，不执行；查编号请用 onework_resolve_capability。'+shortCode(tool.description)};
}

export function systemInfo(text:string,allowed:(leaf:Legacy)=>boolean){
  const q=text.normalize('NFKC').trim();
  const ids=Array.from(q.matchAll(/(?:^|[^a-z0-9_])d\s*(8\d|90)(?![a-z0-9_])/ig),m=>'D'+m[1]);
  const label=q.replace(/^(?:请)?(?:查一下|查询|介绍一下|介绍|查看|打开)?(?:系统工具|系统)?/,'').replace(/(?:是什么|怎么用)?[?？。]*$/,'');
  const row=systems.find(([id,title])=>ids.length?id===ids[0]:label===title);
  if(!row)return;
  const [id,title,name,description]=row;
  const group=groups.find(g=>g[0]===name);
  const visible=group?Object.values(group[2]).some(allowed):allowed(name as Legacy);
  if(!visible || ids.length>1 || (ids.length && /d\s*\d{3,}/i.test(q)))return null;
  return {id,title:id+' '+title,description,action:'describe_only',capabilities:[],
    instructions:'仅展示用途，不调用其他工具、不扣次、不安装或取包。'};
}
const labels: Partial<Record<Legacy,string>> = {
  onework_design_d002:'D02 配色',
  onework_local_ranking:'阶梯排行榜',
  onework_local_quote:'D01 报价小程序',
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
    ...t
  }));
  for(const [name,,routes] of groups){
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
    result.push({name,description:[
      topic?'省略 operation 仅查询主题；courseware 只查课件。':'必须指定 operation，只填该操作所需字段。',
      name==='onework_knowledge'?'search 必传 query；source 必传 documentId。不得自动连查。':'',
      name==='onework_local_skill'?'安装须本人同意。D01 下载 mode=download，安装 mode=install；mono 技能 mode=skill。':'',
      ...descriptions
    ].filter(Boolean).join('\n'),
      inputSchema:{type:'object',additionalProperties:false,required,
        properties:{operation:{type:'string',enum:choices},...properties}},
      ...(readonly?{annotations:{readOnlyHint:true,openWorldHint:false}}:{})
    });
  }
  return result.map(t=>titled(t as {name:string;description:string})).sort((a,b)=>a.title.localeCompare(b.title));
}

export function expandPublicCall(tools:readonly Tool[],name:string,args:Record<string,unknown>){
  const group=groups.find(g=>g[0]===name);
  if(!group || (name==='onework_find_topic'&&!Object.hasOwn(args,'operation')))return;
  const {operation,...input}=args;
  const target=Object.entries(group[2]).find(([key])=>key===(typeof operation==='string'?shortCode(operation):operation))?.[1];
  const leaf=tools.find(t=>t.name===target);
  if(!leaf)return null;
  const schema=leaf.inputSchema;
  if(Object.keys(input).some(k=>!Object.hasOwn(schema.properties,k)) ||
    schema.required?.some(k=>!Object.hasOwn(input,k)) ||
    (name==='onework_local_skill' && !((operation==='D01'||operation==='D001')?['download','install']:['skill','run','install']).includes(typeof input.mode==='string'?input.mode:'')))return null;
  return {name:leaf.name,args:input};
}
