'use client';
import {useState} from 'react';
import {groups,collections,type Grouping} from '@/lib/article-groups';
export function GroupIndex({rows}:{rows:{title:string;url:string;grouping:Grouping;tags:string[]}[]}){
 const [section,S]=useState(''),[series,C]=useState(''),[q,Q]=useState('');
 if(!rows.length)return null;
 const available=rows.filter(r=>!section||r.grouping.section===section);
 const names=new Set(available.map(r=>r.grouping.series));
 return <section className="mb-6 space-y-3">
 <div className="flex flex-wrap gap-4"><select aria-label="分类" value={section} onChange={e=>{S(e.target.value);C('')}}><option value="">全部分类</option>{groups.map(x=><option key={x}>{x}</option>)}</select>
 <select aria-label="合集" value={series} onChange={e=>C(e.target.value)}><option value="">全部合集</option>{[...new Set([...collections,...names])].filter(x=>names.has(x)).map(x=><option key={x}>{x}</option>)}</select>
 <input aria-label="文章检索" placeholder="标题、分类、合集、标签" value={q} onChange={e=>Q(e.target.value)}/></div>
 {(section||series||q)&&<div className="grid gap-3">{available.filter(r=>(!series||r.grouping.series===series)&&[r.title,r.grouping.section,r.grouping.series,...r.tags].join(' ').toLowerCase().includes(q.trim().toLowerCase())).map(r=><a key={r.url} href={r.url}>{r.title} · {r.grouping.series} · {r.tags.join(' / ')}</a>)}</div>}
 </section>
}
