'use client';
import {useEffect,useState} from 'react';
import {Search} from 'lucide-react';
import {groups,collections,type Grouping} from '@/lib/article-groups';
import './journal.css';

type Row={url:string;title:string;summary:string;grouping?:Grouping;tags:string[];author:string;date:string;image:string;premium?:boolean;palette?:string[]};
type Filters={section:string;series:string;tag:string;q:string;page:number};
const clean={section:'',series:'',tag:'',q:'',page:1};
function Cover({r}:{r:Row}){
 const [failed,set]=useState(false);
 if(r.image&&!/\/og\.png(?:$|[?#])/i.test(r.image)&&!failed)return <img src={r.image} alt="" loading="lazy" onError={()=>set(true)}/>;
 if(r.palette?.length===3)return <div className="swatches">{r.palette.map((color,i)=><span key={i} style={{backgroundColor:color}}/>)}</div>;
 return <div className="type-cover"><small>{r.grouping?.series||'独立工作者'}</small><strong>{r.title.replace(/^WorkBuddy\s*/i,'').slice(0,26)}</strong></div>
}
export function GroupIndex({rows,initial,size}:{rows:Row[];initial:Filters;size:number}){
 const [f,set]=useState(initial);
 useEffect(()=>{
 function back(){
 const s=new URLSearchParams(location.search);
 set({section:s.get('section')||'',series:s.get('series')||'',q:s.get('q')||'',tag:s.get('tag')||'',page:Number(s.get('page')||location.pathname.match(/\/page\/(\d+)/)?.[1])||1});
 }
 window.addEventListener('popstate',back);
 return ()=>window.removeEventListener('popstate',back);
 },[]);
 function change(part:Partial<Filters>,replace=false){
 const next={...f,page:1,...part};
 const u=new URL(location.href);
 u.pathname=u.pathname.replace(/\/page\/\d+\/?$/,'');
 for(const [key,v] of Object.entries(next))if(!v||key==='page'&&v===1)u.searchParams.delete(key);else u.searchParams.set(key,String(v));
 history[replace?'replaceState':'pushState'](null,'',u);
 set(next);
 if(part.page)window.scrollTo(0,0);
 }
 const bySection=rows.filter(r=>!f.section||r.grouping?.section===f.section);
 const names=new Set(bySection.flatMap(r=>r.grouping?[r.grouping.series]:[]));
 const q=f.q.trim().toLowerCase().replace(/^d0(\d\d)$/,'d$1');
 const filtered=bySection.filter(r=>(!f.series||r.grouping?.series===f.series)&&(!f.tag||r.tags.includes(f.tag))&&[r.title,r.summary,r.grouping?.section,r.grouping?.series,...r.tags].join(' ').toLowerCase().includes(q));
 const pages=Math.ceil(filtered.length/size),page=Math.max(1,Math.min(pages,Math.floor(f.page)));
 return <section className="journal">
 <header><h1>文章</h1><label><Search size={18}/><input type="search" aria-label="搜索文章" placeholder="搜索文章、合集或标签" value={f.q} onChange={e=>change({q:e.target.value},!!f.q)}/></label></header>
 <nav aria-label="分类">{['',...groups].map(x=><button key={x} aria-pressed={x===f.section} onClick={()=>change({...clean,section:x})}>{x||'全部'}</button>)}</nav>
 {names.size>0&&<nav aria-label="合集">{['',...new Set([...collections,...names])].filter(x=>!x||names.has(x)).map(x=><button key={x} aria-pressed={f.series===x} onClick={()=>change({series:x,tag:''})}>{x||'全部合集'}</button>)}</nav>}
 <div className="results" role="status">{f.tag&&'#'+f.tag+' · '}共 {filtered.length} 篇 {(f.q||f.series||f.tag||f.section)&&<button onClick={()=>change(clean)}>重置</button>}</div>
 {!pages&&<p className="py-16 text-center">暂无匹配文章</p>}
 <div className="grid gap-x-7 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{filtered.slice((page-1)*size,page*size).map(r=><a className="story" href={r.url} key={r.url}>
 <div className="cover"><Cover r={r}/></div>
 <small>{[r.grouping?.section,r.grouping?.series,r.premium?'会员':''].filter(Boolean).join(' / ')}</small>
 <h2>{r.title}</h2><p>{r.summary}</p><footer>{r.author}{r.date&&' · '+r.date}</footer></a>)}</div>
 {pages>1&&<nav aria-label="分页"><button disabled={page===1} onClick={()=>change({page:page-1})}>上一页</button>第 {page} / {pages} 页<button disabled={page===pages} onClick={()=>change({page:page+1})}>下一页</button></nav>}
 </section>
}
