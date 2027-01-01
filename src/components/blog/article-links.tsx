import type {Grouping} from '@/lib/article-groups';
export function ArticleLinks({grouping:g,tags=[]}:{grouping?:Grouping;tags?:string[]}){
 const link=(query:Record<string,string>)=>'/blog?'+new URLSearchParams(query);
 return <nav aria-label="文章归类" className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-sm text-[#0066cc] dark:text-[#2997ff]">
 <a href="/blog">全部文章</a>
 {g&&<><a href={link({section:g.section})}>{g.section}</a><a href={link(g)}>{g.series}</a></>}
 {tags.map(tag=><a key={tag} href={link({tag})}>#{tag}</a>)}</nav>
}
