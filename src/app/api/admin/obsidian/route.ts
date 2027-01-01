import { cmsAdmin } from '@/lib/cms-auth';
import { syncArticle } from '@/lib/obsidian-article';

export async function POST(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (
    req.headers.get('origin') !== 'https://www.dlgzz.com' ||
    req.headers.get('content-type') !== 'application/json' ||
    !(await cmsAdmin())
  )
    return new Response(null, { status: 403, headers });
  try {
    const raw = await req.text();
    if (raw.length > 160000)
      return new Response(null, { status: 413, headers });
    return Response.json(await syncArticle(JSON.parse(raw)), { headers });
  } catch (e) {
    const code = e instanceof Error ? e.message : '';
    return new Response(null, {
      status: code === 'stale' ? 409 : code === 'unavailable' ? 404 : 422,
      headers,
    });
  }
}

// Only an explicit confirmation on our own origin can write. No tokens cross windows.
export async function GET() {
  return new Response(
    `<!doctype html><html lang="zh"><meta charset="utf-8"><title>独立工作者 · 当前文章</title>
<style>body{max-width:720px;margin:8vh auto;padding:20px;font:17px/1.7 system-ui;color:#222}button{background:#0066cc;color:white;border:none;border-radius:10px;padding:12px 20px;font-size:17px}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:48vh;overflow:auto}</style>
<h1>同步当前文章</h1><p id="status">请从 Obsidian 发起。</p><button hidden id="approve">确认更新正式文章</button><pre id="content"></pre>
<script>
const originLocal=location.hash.slice(1),parentTab=window.opener,msg=document.querySelector('#status'),approve=document.querySelector('#approve');
async function send(op){
 const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(op)});
 if(!r.ok)throw Error(({403:'请在此浏览器登录网站管理员，再从笔记重试。',409:'线上已变更，请重新拉取并手动合并。',404:'未上架、非公开或找不到文章。'})[r.status]||'请检查正文、编号或特殊组件。');
 return r.json();
}
if(parentTab&&/^http:\\/\\/127\\.0\\.0\\.1:[0-9]{1,5}$/.test(originLocal)){
 let handled=false;
 window.onmessage=async e=>{
  if(handled||e.source!==parentTab||e.origin!==originLocal)return;
  handled=true;
  const op=e.data;
  const finish=data=>{msg.textContent='网站记录已核对，请返回 Obsidian 查看回执。';parentTab.postMessage({data},originLocal)};
  const fail=error=>{msg.textContent=error.message;parentTab.postMessage({error:error.message},originLocal)};
  try{
   const old=await send({action:'pull',key:op.key});
   if(op.action==='pull')return finish(old);
   if(op.action!=='sync'||op.key!==old.id)throw Error('绑定不一致');
   if(JSON.stringify(old.text)===JSON.stringify(op.text))return finish(old);
   if(old.revision!==op.revision)throw Error('线上已变更，请重新拉取并手动合并。');
   msg.textContent='将更新：'+old.text.title+' · '+old.path+'。以下内容会公开，请确认没有私稿。';
   document.querySelector('#content').textContent=[op.text.title,op.text.summary,op.text.body].join('\\n\\n');
   approve.hidden=false;
   approve.onclick=async()=>{approve.disabled=true;try{finish(await send(op))}catch(err){fail(err)}};
  }catch(err){fail(err)}
 };
 parentTab.postMessage('ready',originLocal);
}
</script></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    }
  );
}
