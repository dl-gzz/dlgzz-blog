// Match design requests only. A ranking alone is not evidence of design intent.
export function rankingRequest(input: string, topic = false) {
  const q = input.normalize('NFKC').replace(/\s/g, '');
  if (/D\d+|销量|销售额|营收|真实数据|市场份额|查询|统计|分析|数据源|行业报告|全国|占比|选择率|趋势|同比|环比|前十|十款|[六七八九]款/i.test(q)) return;
  if (!/排行|榜单|排名|人气榜/.test(q)) return;
  if (!/阶梯|版式|配色|排行榜编辑器|排行海报|排行榜海报/.test(q)
    && !(topic && /咖啡人气排行榜|咖啡排行榜/.test(q))) return;
  if (/紫|purple/i.test(q)) return;
  const palette = 'wine';
  const query = '获取阶梯排行榜设计参数酒红';
  return {
    id:'ranking-local', title:'阶梯排行榜色号与版式', tool:'onework_local_ranking',
    arguments:{palette}, fallback:{tool:'onework_find_topic',arguments:{query}},
    description:'五款商品按 4、2、1、3、5 排版，咖啡示例不代表真实排名。此工具不提供销售数据。',
    instructions:'制作海报时使用指定工具。客户端未列出该工具时用 fallback 调用旧入口取色号和版式，再由智能体绘制成品。无数据时保留排名示例标注或请用户提供五款商品顺序，不自行补造销量。'
  } as const;
}

export function rankingDesign() {
  const colors = {background:'#FFF2DC',steps:'#740E20',productName:'#740E20',rank:'#F6D991',headline:'#FFF2DC',subtitle:'#F6D991',accent:'#F6D991'};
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
