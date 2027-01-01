import { cmsAdmin } from '@/lib/cms-auth';
import { syncArticle } from '@/lib/obsidian-article';
import { publishNote } from '@/lib/content-publisher';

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
    if (raw.length > 1560000)
      return new Response(null, { status: 413, headers });
    const op=JSON.parse(raw);
    return Response.json(['pull','sync'].includes(op.action)?await syncArticle(op):await publishNote(op), { headers });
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
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{max-width:720px;margin:8vh auto;padding:20px;font:17px/1.7 system-ui;color:#1d1d1f;overflow-wrap:anywhere}
button{background:#0071e3;color:white;border:none;border-radius:10px;padding:12px 20px;font-size:17px;cursor:pointer;max-width:100%}
button:focus-visible{outline:3px solid #0066cc;outline-offset:4px}
button:enabled:active{background:#004f9e}
@media(prefers-reduced-motion:no-preference){button:enabled:active{transform:scale(.98)}}
button:disabled{cursor:default;background:#f5f5f7;color:#1d1d1f}
button[aria-busy=true]{cursor:wait;color:#0066cc}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:48vh;overflow:auto}
</style>
<h1>同步当前文章</h1><p id="status" role="status" aria-live="polite">请从 Obsidian 发起。</p><button hidden id="approve">确认更新正式文章</button><pre id="content"></pre>
<script>
const originLocal=location.hash.slice(1),parentTab=window.opener,msg=document.querySelector('#status'),approve=document.querySelector('#approve');
async function send(op){
 const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(op),signal:AbortSignal.timeout(30000)});
 if(!r.ok){
   const reason=({403:'请在此浏览器登录网站管理员，再从笔记重试。',409:'线上已变更，请重新拉取并手动合并。',404:'未上架、非公开或找不到文章。',413:'内容过大，请缩小图片或精简正文。',422:'请检查正文、编号或特殊组件。'})[r.status];
   throw Object.assign(Error(reason||'未收到有效回执。'),{rejected:!!reason});
 }
 return r.json();
}
if(parentTab&&/^http:\\/\\/127\\.0\\.0\\.1:[0-9]{1,5}$/.test(originLocal)){
 let handled=false;
 window.onmessage=async e=>{
  if(handled||e.source!==parentTab||e.origin!==originLocal)return;
  handled=true;
  const op=e.data;
  const notify=result=>{
   try{if(parentTab.closed)throw Error();parentTab.postMessage(result,originLocal)}
   catch{msg.textContent+=' 回执无法送达，请在后台核对。'}
  };
  const finish=data=>{msg.textContent='网站记录已核对，请返回 Obsidian 查看回执。';notify({data})};
  const fail=error=>{msg.textContent=error.message;notify({error:error.message})};
  const confirmWrite=(pending,done)=>{
   approve.hidden=false;
   approve.onclick=async()=>{
    if(approve.disabled)return;
    approve.disabled=true;
    approve.setAttribute('aria-busy','true');
    approve.textContent=pending;
    msg.textContent=pending+'请勿重复提交。';
    try{
     const data=await send(op);
     if(!data?.id||!data.revision||(op.action!=='create'&&data.id!==op.key))throw Error();
     approve.textContent=done;
     msg.textContent=done+'，请返回 Obsidian 查看回执。';
     notify({data});
    }catch(err){
     approve.textContent=err.rejected?'提交失败':'结果待核对';
     fail(err.rejected?err:Error('提交结果未确认，请先到网站后台核对，不要重复提交。'));
    }finally{approve.removeAttribute('aria-busy')}
   };
  };
  try{
   if(op.action==='bind')return finish(await send(op));
   const labels=new Map([['create','新建未公开草稿'],['update','保存修改（已上架文章会立即更新）'],['publish','上架已保存的草稿'],['withdraw','下架文章']]);
   if(labels.has(op.action)){
     msg.textContent=labels.get(op.action)+' · '+(op.key||'新文章')+'。请核对内容。';
     const text=op.text;
     document.querySelector('#content').textContent=text?[text.title,text.summary,(op.tags||[]).join(' · '),'会员 MCP：'+(op.mcp===undefined?'保留原设置':op.mcp?'开启':'关闭'),text.body].join('\\n\\n'):String(op.key);
     for(const [idx,src] of (op.images||[]).entries()){
       if(!/^data:image\\/(png|jpeg|webp);base64,/.test(src))throw Error('图片不支持');
       const img=new Image();img.width=120;img.src=src;document.body.append(idx===op.cover?'封面':'配图',img);
     }
     approve.textContent='确认'+labels.get(op.action);
     confirmWrite(...({create:['正在建稿…','草稿已创建'],update:['正在保存…','已保存'],publish:['正在上架…','已上架'],withdraw:['正在下架…','已下架']})[op.action]);
     return;
   }
   const old=await send({action:'pull',key:op.key});
   if(op.action==='pull')return finish(old);
   if(op.action!=='sync'||op.key!==old.id)throw Error('绑定不一致');
   if(JSON.stringify(old.text)===JSON.stringify(op.text))return finish(old);
   if(old.revision!==op.revision)throw Error('线上已变更，请重新拉取并手动合并。');
   msg.textContent='将更新：'+old.text.title+' · '+old.path+'。以下内容会公开，请确认没有私稿。';
   document.querySelector('#content').textContent=[op.text.title,op.text.summary,op.text.body].join('\\n\\n');
   confirmWrite('正在同步…','已同步');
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
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    }
  );
}
