const rows = `installation 安装教程、Mac、Windows
interface 入门、操作界面
task-bar 任务创建、入门
first-task 任务执行、实操
right-sidebar 操作界面、功能介绍
projects 项目管理、上下文
assistant 智能助手、个性化
expert-center 智能体、专家中心
skill Skill、技能安装
connectors MCP、连接器、数据接入
automation 自动化、工作流
inspiration 灵感、内容创作
model-settings 大模型、模型配置
design-ideas AI设计、创意
system-settings 系统设置、个性化
data-management 数据管理、文件管理
help-feedback 常见问题、使用帮助`.split('\n').map(x=>{const [id,t]=x.split(' ');return ['workbuddy-'+id,'AI','WorkBuddy',t]});
rows.push(['af555d8b-b533-4f23-ad63-396e754810bd','AI','智能助手','小招、Skill、自媒体获客、选题、WorkBuddy'],
['lovart-cover','AI','AI 设计','Lovart、AI绘图、封面设计'],
['d002','独特品味','配色','色彩搭配、视觉设计、设计模板'],
['c60b5cb1-39ae-4387-b3a0-1f324f6d82b4','独特品味','配色','黑铜白、色彩搭配、视觉设计'],
['mono-local','独特品味','排版','黑白极简、公众号排版、设计模板'],
['quote-local','独立项目','独立生意','报价管理、客户询价、销售工具、小程序']);
function plan(snapshot,version){
 if(snapshot.version!==version)throw Error('stale');
 if(snapshot.groupSeed===1)return snapshot;
 const c=structuredClone(snapshot);
 for(const [id,section,series,labels] of rows){
  const found=c.items.filter(a=>a.id===id&&a.kind==='article');
  const a=found[0];
  if(found.length!==1||!a.live||a.deletedAt||a.grouping)throw Error('review '+id);
  a.grouping={section,series};
  a.tags=[...new Set([...a.tags,...labels.split('、')])];
  if(a.tags.length>20)throw Error('review tags '+id);
  c.tags=[...new Set([...c.tags,...a.tags])];
 }
 c.groupSeed=1;c.version++;
 return c;
}

async function seedGroups(tx,doc){
 if(doc.groupSeed===1||!rows.every(([id])=>doc.items.some(i=>i.id===id&&i.kind==='article')))return false;
 let next;
 try{next=plan(doc,doc.version)}catch{console.warn('Article grouping skipped: review required');return false}
 const {sql}=require('drizzle-orm');
 await tx.execute(sql`create table if not exists onework_private.article_groups_backup (id int primary key, snapshot jsonb not null)`);
 const inserted=await tx.execute(sql`insert into onework_private.article_groups_backup values(1,${JSON.stringify(doc)}::jsonb) on conflict do nothing returning id`);
 if(!inserted.length)return false;
 const result=await tx.execute(sql`update onework_private.cms set doc=${JSON.stringify(next)}::jsonb where id=1 and doc=${JSON.stringify(doc)}::jsonb and (doc->>'version')::int=${doc.version} returning id`);
 if(!result.length)throw Error('stale');
 return true;
}
module.exports={rows,plan,seedGroups};
