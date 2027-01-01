import {GroupIndex} from '@/components/blog/group-index';
import { catalog, href } from '@/lib/cms';
import {shortCode} from '@/lib/article-id';
import { listed } from '@/lib/content-state';
import {authorSource} from '@/lib/source';
import { websiteConfig } from '@/config/website';

import { constructMetadata } from '@/lib/metadata';
import { blogSource } from '@/lib/source';
import { getUrlWithLocale } from '@/lib/urls/urls';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

export const dynamic='force-dynamic';
type Props={params:Promise<{locale:Locale;page?:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}
export async function generateMetadata({params}:Props){
 const {locale,page}=await params;
 const t=await getTranslations({locale,namespace:'Metadata'});
 return constructMetadata({title:'文章 | '+t('title'),description:'独立工作者的实践、工具和设计记录',canonicalUrl:getUrlWithLocale('/blog'+(page?'/page/'+page:''),locale)});
}
export default async function BlogPage({params,searchParams}:Props){
 const {locale,page}=await params;
 const snapshot=await catalog();
 const posts=(await listed(blogSource.getPages(locale),snapshot)).filter(p=>p.data.published)
 .sort((a,b)=>Date.parse(b.data.date)-Date.parse(a.data.date));
 const added=snapshot.items.filter(i=>i.kind==='article'&&!i.legacy&&i.live&&!i.deletedAt&&!i.premium);
 const rows=[...added.map(a=>({url:href(a),title:shortCode(a.title),summary:shortCode(a.summary),grouping:a.grouping,tags:a.tags,image:a.cover?'/api/cms-cover/'+a.cover:'',palette:a.palette,author:'独立工作者',date:''})),
 ...posts.map(({slugs,data:p})=>{
 const slug=slugs.join('/');
 const a=snapshot.items.find(i=>i.legacy&&i.id===slug);
 return {url:'/blog/'+slug,title:shortCode(p.title),summary:shortCode(p.description||''),grouping:a?.grouping,tags:a?.tags||[],image:p.image||'',author:authorSource.getPage([p.author],locale)?.data.name||'独立工作者',date:String(p.date).slice(0,10),premium:p.premium};
 })];
 const query=await searchParams;
 const value=(k:string)=>typeof query[k]==='string'?query[k]:'';
 return <GroupIndex rows={rows} size={websiteConfig.blog.paginationSize} initial={{section:value('section'),series:value('series'),tag:value('tag'),q:value('q'),page:Number(page||value('page'))||1}}/>
}
