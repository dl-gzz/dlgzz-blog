import { createHash } from 'node:crypto';

export function rankingPage(theme: 'purple' | 'wine') {
  const html = `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>阶梯排行榜 · 独立工作者</title>
<style>
*{box-sizing:border-box}body{background:#f7f5ef;color:#22251e;font:16px system-ui;margin:5vw}main{max-width:1260px;margin:auto;display:grid;grid-template-columns:310px 1fr;gap:4vw}canvas{width:100%;box-shadow:0 8px 32px #20100015}label{display:flex;align-items:center;gap:8px;margin:10px 0}input,button,select{font:inherit;padding:10px;border:1px solid #ddd8cd;background:white;border-radius:9px;min-width:0}input{flex:1}button{cursor:pointer}#save{background:#223e33;color:white;padding:12px 24px}small{color:#686559}h1{margin:8px 0 24px}p{line-height:1.7} @media(max-width:800px){main{display:flex;flex-direction:column}section{order:-1}}
</style>
<main><aside><small>独立工作者　/　文章即服务</small><h1>阶梯排行榜</h1>
<label>标题<input id="headline" maxlength="14" value="人气咖啡榜"></label>
<label>副题<input id="sub" maxlength="24" value="本季甄选 · 排名示例"></label>
<label>配色<select id="theme"><option value="purple">深紫 × 玫红</option><option value="wine">米白 × 酒红</option></select></label>
<p>按第一名到第五名填写</p><div id="rows"></div><small>照片居中裁圆，仅在本机处理。</small></aside>
<section><canvas width="1680" height="1200"></canvas><p><button id="save">导出 PNG</button>　<small>1680 × 1200</small></p><div id="msg" role="status">当前使用示意杯图，可逐张替换。</div></section></main>
<script>
const el=id=>document.getElementById(id), canvas=document.querySelector('canvas'),c=canvas.getContext('2d'),pics=[],names=[];
el('theme').value='${theme}';
function draw(){
 const [base,step,ink,gold,title]=el('theme').value==='purple'?['#30236b','#be164e','#fff6ad','#fff6ad','#fff6ad']:['#fff2dc','#740e20','#740e20','#f6d991','#fff2dc'];
 function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function text(t,x,y,size,color,w){c.fillStyle=color;c.font='bold '+size+'px "Songti SC",serif';c.textAlign='center';c.fillText(t,x,y,w)}
 function disk(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
 rect(0,0,1680,1200,base);
 const order=[3,1,0,2,4], heights=[700,585,485,585,700];
 heights.forEach((h,i)=>rect(i*336,h,336,1200-h,step));
 order.forEach((k,i)=>{
  const x=168+i*336,r=i===2?182:138,y=heights[i]-r+32;
  text(names[k].value,x,y-r-40,42,ink,295);rect(x-54,y-r-24,108,4,gold);
  c.save();c.shadowBlur=18;c.shadowColor='#0004';disk(x,y,r,'#fffaf0');c.restore();
  if(pics[k]){const img=pics[k],s=Math.min(img.width,img.height);c.save();disk(x,y,r-4,base);c.clip();c.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,x-r+4,y-r+4,2*r-8,2*r-8);c.restore()}
  else{disk(x,y,r*.80,'#e4d1bc');disk(x,y,r*.76,'#fffdf6');disk(x,y,r*.66,['#c98955','#48291d','#b77340','#754631','#d6a373'][k]);if(k!==1){c.save();c.translate(x,y);c.scale(r,r);c.rotate(-.32);c.beginPath();c.moveTo(0,.38);c.bezierCurveTo(-.86,-.19,-.22,-.55,0,-.21);c.bezierCurveTo(.22,-.55,.86,-.19,0,.38);c.fillStyle='#fff1d5';c.fill();c.restore()}}
  text(k+1,x,heights[i]+130,110,gold,150)
 });
 text(el('headline').value,840,1025,162,title,1450);text(el('sub').value,840,1130,46,gold,1400);
}
['燕麦拿铁','美式咖啡','馥芮白','摩卡','卡布奇诺'].forEach((v,i)=>{
 const row=document.createElement('label'),name=document.createElement('input'),file=document.createElement('input'),btn=document.createElement('button');
 name.value=v;name.maxLength=12;names.push(name);file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;btn.textContent='选图';btn.onclick=()=>file.click();
 file.onchange=async()=>{const f=file.files[0];if(!f)return;try{const p=await createImageBitmap(f);pics[i]?.close();pics[i]=p;btn.textContent='换图';draw();el('msg').textContent='已选 '+pics.filter(Boolean).length+' / 5 张照片'}catch{el('msg').textContent='图片读取失败，请换一张 JPG 或 PNG。'}};
 row.append(String(i+1),name,btn,file);el('rows').append(row)
});
document.oninput=draw;draw();el('save').onclick=()=>{draw();const a=document.createElement('a');a.href=canvas.toDataURL();a.download='阶梯排行-'+el('theme').value+'.png';a.click()}
</script></html>`;
  return {html, sha256:createHash('sha256').update(html).digest('hex')};
}

// Match design requests only. A ranking alone is not evidence of design intent.
export function rankingRequest(input: string, topic = false) {
  const q = input.normalize('NFKC').replace(/\s/g, '');
  if (/D\d+|销量|销售额|营收|真实数据|市场份额|查询|统计|分析|数据源|行业报告|全国|占比|选择率|趋势|同比|环比|前十|十款|[六七八九]款/i.test(q)) return;
  if (!/排行|榜单|排名|人气榜/.test(q)) return;
  if (!/阶梯|版式|配色|排行榜编辑器|排行海报|排行榜海报/.test(q)
    && !(topic && /咖啡人气排行榜|咖啡排行榜/.test(q))) return;
  const palette = /酒红|米白/.test(q) ? 'wine' : 'purple';
  const query = '获取阶梯排行榜设计参数' + (palette === 'wine' ? '酒红' : '紫色');
  return {
    id:'ranking-local', title:'阶梯排行榜色号与版式', tool:'onework_local_ranking',
    arguments:{palette}, fallback:{tool:'onework_find_topic',arguments:{query}},
    description:'五款商品按 4、2、1、3、5 排版，咖啡示例不代表真实排名。此工具不提供销售数据。',
    instructions:'制作海报时使用指定工具。客户端未列出该工具时用 fallback 调用旧入口取色号和版式，再由智能体绘制成品。无数据时保留排名示例标注或请用户提供五款商品顺序，不自行补造销量。'
  } as const;
}

export function rankingDesign(palette: 'purple' | 'wine') {
  const colors = palette === 'purple'
    ? {background:'#30236B',steps:'#BE164E',productName:'#FFF6AD',rank:'#FFF6AD',headline:'#FFF6AD',subtitle:'#FFF6AD',accent:'#FFF6AD'}
    : {background:'#FFF2DC',steps:'#740E20',productName:'#740E20',rank:'#F6D991',headline:'#FFF2DC',subtitle:'#F6D991',accent:'#F6D991'};
  return {
    colors,
    layout: {
      name:'五款阶梯排行',width:1680,height:1200,unit:'px',
      coordinates:'原点在左上角，文字坐标为水平居中基线。等比缩放所有尺寸。阶梯从每列顶边延伸到画布底部。',
      columnWidth:336,
      slots:[4,2,1,3,5].map((rank,i)=>{
        const stepTop=[700,585,485,585,700][i];
        const radius=rank===1?182:138;
        return {rank,centerX:168+336*i,stepTop,photoCenterY:stepTop+32-radius,photoDiameter:radius*2,
          productNameY:stepTop-2*radius-8,rankY:stepTop+130};
      }),
      image:'商品照片居中裁圆，保留自然色，下沿压入阶梯32像素。第一名最大，左右逐级降低。',
      typography:'粗宋体，商品名42像素，名次110像素。商品名下方加短横线。',
      headline:{x:840,y:1025,size:162,maxWidth:1450},
      subtitle:{x:840,y:1130,size:46,maxWidth:1400}
    },
    instructions:'按需求取用色号或版式。要求制图时用自身绘图能力结合用户素材直接交付海报，不返回编辑页面。按用户提供的排名放置商品，无真实数据时明确标注排名示例。'
  };
}
