/** Authored, public lessons. Do not add private whiteboards or drafts here. */
const PUBLIC_COURSEWARE = [
  {
    id: 'cao-chong',
    title: '曹冲称象',
    articleHref: '/blog/cao-chong-weighs-elephant',
    entryHref: '/courseware/cao-chong/index.html',
    description: '用同一条船和吃水线，让学生动手验证石头和大象的总质量相同。',
    searchTerms: ['cao chong', '吃水线', '浮力', '称重', '小学'],
    teachingPoints: [
      '拖大象上船，观察水面并画出吃水线。',
      '让大象回岸，逐块加石头，直到吃水线与水面重合。',
      '每批最多称三块石头，记录各批质量，相加后填写答案。',
      '讨论为什么同一条船回到相同吃水位置，说明两次载重相同。',
    ],
  },
  {
    id: 'zhi-shu-shi-yan',
    title: '植树大冒险',
    articleHref: '/blog/zhi-shu-shi-yan',
    entryHref: '/courseware/zhi-shu-shi-yan/index.html',
    description: '从空路点种、均匀排列，完成直路、公路两侧和圆形花坛等五关。',
    searchTerms: ['zhi shu shi yan', '植树实验', '植树问题', '间隔', '端点', '公路两侧', '封闭路线'],
    teachingPoints: [
      '切换端点种法，比较间隔数和实际棵数。',
      '在校园直路、公路两侧与封闭路线中验证数量关系。',
    ],
  },
  {
    id: 'workbuddy-first-task',
    title: 'WorkBuddy 新建任务栏 · 交互派工台',
    articleHref: '/blog/workbuddy-task-bar',
    entryHref: '/courseware/workbuddy-first-task/index.html',
    description: '在模拟任务栏里选模式、工作空间和权限，派出第一份任务。在线白板可接入 DeepSeek。',
    searchTerms: ['workbuddy', '新建任务栏', '交互派工台', '工作空间'],
    teachingPoints: [
      '比较默认、计划和仅问答模式。',
      '选择工作空间与权限，写下任务，并开启独立对话。',
      '选中原课件，用白板 AI 助手预览和创建定制副本。',
    ],
  },
  {
    id: 'workbuddy-automation',
    title: 'WorkBuddy 自动化 · 数字员工排班台',
    articleHref: '/blog/workbuddy-automation',
    entryHref: '/courseware/workbuddy-automation/index.html',
    description: '在模拟排班台安排重复任务，手动试跑，观察定时触发和电脑离线时的变化。',
    searchTerms: ['workbuddy', '自动化', '排班', '定时任务', '数字员工'],
    teachingPoints: [
      '写清任务说明、调度规则和安全护栏，先手动试跑再排班。',
      '观察电脑在线与离线时的触发差异，完成最后的安全判断。',
    ],
  },
  {
    id: 'gu-gong-yuan-huan',
    title: '故宫修复台 · 青玉圆环',
    articleHref: '/blog/gu-gong-yuan-huan',
    entryHref: '/courseware/gu-gong-yuan-huan/index.html',
    description: '以故宫青玉御题蚕纹璧为情境，用鎏金卡尺量直径、找圆心算半径、管钻取芯与错法打假，直观掌握圆环面积公式 S = π(R² − r²)。',
    searchTerms: ['gu gong yuan huan', '圆环', '圆环的面积', '故宫', '青玉璧', '六年级', '数学', '圆盘'],
    teachingPoints: [
      '先用鎏金卡尺量出外径与内径，再找圆心折半得到外半径 R 和内半径 r，避免直接拿直径平方。',
      '通过管钻取芯演示 S圆环 = S外圆 − S内圆 = π(R² − r²)。',
      '用错法打假叠加对比 π(R − r)²，拖动玉孔偏心验证面积守恒。',
    ],
  },
  {
    id: 'quote-local', title: 'D001 · 独立工作者报价小程序',
    articleHref: '/blog/quote-local', entryHref: '/api/quote-local',
    description: '选商品、改数量，试算价格。也可以生成定制需求单。',
    searchTerms: ['报价小程序','自助报价','询盘','批发报价','租赁估价','定制报价'],
    teachingPoints: ['对照样例，核对报价、租期与定制需求。'],
  },
  {
    id: 'mono-local', title: '黑白极简 · 公众号排版',
    articleHref: '/blog/mono-local', entryHref: '/api/mono-local',
    description: '粘贴 Markdown，预览并复制公众号富文本。',
    searchTerms: ['黑白极简','公众号排版','Markdown','独立工作者黑白极简排版'],
    teachingPoints: ['粘贴 Markdown，核对预览，再复制排版正文。'],
  },
] as const;

export type CoursewareProduct = (typeof PUBLIC_COURSEWARE)[number];

export function isRetiredCoursewareId(id: unknown): id is 'zhi-shu' {
  return id === 'zhi-shu';
}

/** Retiring a lesson must not send its bookmarked URL into another local board. */
export function coursewareBoardKey(id: unknown) {
  const boardId = isRetiredCoursewareId(id) ? id : getCourseware(id)?.id;
  return boardId ? `oneworker-board-v2:courseware:${boardId}` : null;
}

/** Only authored courseware IDs can resolve to executable lesson documents. */
export function getCourseware(id: unknown): CoursewareProduct | undefined {
  return PUBLIC_COURSEWARE.find((product) => product.id === id);
}

export function coursewareWhiteboardHref(product: CoursewareProduct) {
  return `/whiteboard?courseware=${encodeURIComponent(product.id)}`;
}

function normalizeCoursewareQuery(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[《》「」]/g, '').trim();
}

export function findPublishedCourseware(query?: string) {
  if (query === undefined) return PUBLIC_COURSEWARE;
  const search = normalizeCoursewareQuery(query);
  if (!search) return [];
  return PUBLIC_COURSEWARE.filter((product) => {
    const title = normalizeCoursewareQuery(product.title);
    return (
      search.includes(title) ||
      [product.id, title, ...product.searchTerms].some((term) =>
        term.includes(search)
      )
    );
  });
}
