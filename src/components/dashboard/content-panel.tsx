'use client';
import {groups,collections,keywords} from '@/lib/article-groups';
import {shortCode} from '@/lib/article-id';
import seed from '../../../skill-releases/onework-xiaozhao/article.json';
import {labelPattern} from '@/lib/template-label';
import {articleId} from '@/lib/article-id';
import type { Catalog, Entry } from '@/lib/cms';
import { useState } from 'react';
import { Search, Plus, ArrowUpRight, Globe2, FileText, X } from 'lucide-react';
const field = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';
const btn =
  'rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50';
const primary =
  'inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';
async function resize(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10000000
  )
    throw Error('请选择 10 MB 以内的 JPG、PNG 或 WebP');
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1440 / Math.max(img.width, img.height));
  canvas.width = Math.max(1, img.width * scale);
  canvas.height = Math.max(1, img.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return new Promise<Blob>((ok, no) =>
    canvas.toBlob(
      (b) => (b && b.size <= 1048576 ? ok(b) : no(Error('图片过大，请换一张'))),
      'image/webp',
      0.82
    )
  );
}
export function ContentPanel({ initial }: { initial: Catalog }) {
  const [c, set] = useState(initial),
    [tab, T] = useState(0),
    [q, Q] = useState(''),
    [tag, G] = useState(''),
    [status, S] = useState(''),
    [edit, E] = useState<Entry>(),
    [busy, B] = useState(false),
    [msg, M] = useState(''),
    [pic, P] = useState(''),
    [clear, R] = useState(false);
  const tax = 'tags';
  const rows = c.items.filter(
    (i) =>
      !i.deletedAt &&
      i.kind === (tab ? 'site' : 'article') &&
      (!tag || i.tags.includes(tag)) &&
      (!status || status === String(i.live)) &&
      (articleId(q)?articleId(i.title)===articleId(q):[i.title, i.summary, i.url, ...keywords(i)]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()))
  );
  function open(i?: Entry) {
    P('');
    R(false);
    M('');
    E(i);
  }
  async function send(op: Record<string, unknown>, file?: File) {
    B(true);
    M('');
    try {
      const data = new FormData();
      data.set('op', JSON.stringify({ ...op, version: c.version }));
      if (file?.size) data.set('image', op.action==='importSkill'?file:await resize(file));
      const res = await fetch('/api/admin/content', {
        method: 'POST',
        body: data,
      });
      const out = await res.json();
      if (!res.ok) throw Error(out.error);
      set(out);
      open();
      M(
        op.action === 'purge' ? '已永久删除，无法从回收站恢复' :
        op.action === 'save' && !op.id
          ? '已存为草稿，确认后可上架'
          : '已保存，下一次 MCP 查询生效'
      );
    } catch (e) {
      M(e instanceof Error ? e.message : '保存失败');
    } finally {
      B(false);
    }
  }
  const tabs = [
    '文章',
    '网站导航',
    '标签',
    '管理 MCP',
    '白板课件',
    'Skill',
    'MCP 知识库',
    'MCP 工具',
    '回收站',
  ];
  const kinds = ['board', 'skill', 'pack', 'tool'];
  const assets = c.assets ?? [];
  const trash = [
    ...c.items
      .filter((i) => i.deletedAt)
      .map((i) => ({
        ...i,
        resource: false,
        label: i.kind === 'article' ? '文章' : '网站导航',
      })),
    ...assets
      .filter((i) => i.deletedAt)
      .map((i) => ({
        ...i,
        resource: true,
        label: tabs[4 + kinds.indexOf(i.id.split(':')[0])],
      })),
  ];
  const shown = assets.filter(
    (i) => !i.deletedAt && i.id.startsWith(kinds[tab - 4] + ':')
  );
  const resource = (
    operation: string,
    id: string,
    extra: Record<string, unknown> = {}
  ) => send({ action: 'resource', operation, id, ...extra });
  const remove = (id: string, title: string, asset = false) => {
    if (
      confirm(
        '将「' +
          title +
          '」移至回收站？该项将立即下架。移除网站会解除文章关联，恢复后需手动关联。'
      )
    )
      void (asset ? resource('trash', id) : send({ action: 'trash', id }));
  };
  async function upload(file: File, id = '', original = '') {
    if (file.size > 500000) return M('文件不能超过 500 KB');
    const title = prompt(
      '课件标题',
      original || file.name.replace(/\.json$/i, '')
    );
    if (!title?.trim()) return;
    try {
      const board = await file.text();
      JSON.parse(board);
      await resource(id ? 'edit' : 'upload', id, { board, title });
    } catch {
      M('请选择有效的白板 JSON 文件');
    }
  }
  const select = (
    items: string[],
    v: string,
    change: (s: string) => void,
    label: string
  ) => (
    <select
      aria-label={label}
      className={field + ' sm:w-auto'}
      value={v}
      onChange={(e) => change(e.target.value)}
    >
      <option value="">{label}</option>
      {items.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </select>
  );
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10 md:px-10">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-blue-600">
            独立工作者 / 管理工作台
          </p>
          <h1 className="text-3xl font-semibold">内容管理</h1>
        </div>
        {tab < 2 && (
          <button
            className={primary}
            onClick={() =>
              open({
                id: '',
                kind: tab ? 'site' : 'article',
                title: '',
                summary: '',
                body: '',
                tags: [],
                links: [],
                live: false,
                url: '',
              })
            }
          >
            <Plus size={16} />
            新建{tab ? '网站' : '文章'}
          </button>
        )}
      </header>
      <nav className="mt-7 flex flex-wrap gap-x-5 border-b">
        {[0,1,4,5,6,7,2,3,8].map((k) => (
          <button
            key={tabs[k]}
            className={
              'whitespace-nowrap border-b-2 py-3 text-sm ' +
              (tab === k
                ? 'border-blue-600 font-semibold text-blue-600'
                : 'border-transparent text-muted-foreground')
            }
            onClick={() => {
              T(k);
              Q('');
              G('');
              S('');
              M('');
            }}
          >
            {tabs[k]}{' '}
            {k < 2
              ? c.items.filter(
                  (i) => !i.deletedAt && i.kind === (k ? 'site' : 'article')
                ).length
              : k === 8
                ? trash.length
                : ''}
          </button>
        ))}
      </nav>
      {msg && !edit && (
        <p role="status" className="mt-4 rounded-lg bg-muted p-3 text-sm">
          {msg}
        </p>
      )}
      {tab < 2 ? (
        <>
          <div className="my-6 flex flex-wrap gap-2">
            <label className="relative min-w-48 flex-1">
              <Search
                className="absolute left-3 top-3 text-muted-foreground"
                size={16}
              />
              <input
                className={field + ' pl-9'}
                placeholder="搜索标题、简介、网址"
                value={q}
                onChange={(e) => Q(e.target.value)}
              />
            </label>
            {select(c.tags, tag, G, '全部标签')}
            <select
              className={field + ' sm:w-auto'}
              value={status}
              onChange={(e) => S(e.target.value)}
            >
              <option value="">全部状态</option>
              <option value="true">已上架</option>
              <option value="false">未上架</option>
            </select>
          </div>
          <div className="divide-y overflow-hidden rounded-2xl border">
            {rows.map((i) => (
              <div
                className="flex flex-wrap items-center gap-4 px-5 py-4"
                key={i.id}
              >
                <div className="grid h-12 w-16 place-items-center overflow-hidden rounded-lg bg-blue-50 text-blue-600">
                  {i.cover ? (
                    <img
                      alt=""
                      className="size-full object-cover"
                      src={'/api/cms-cover/' + i.cover}
                    />
                  ) : i.kind === 'article' ? (
                    <FileText size={20} />
                  ) : (
                    <Globe2 size={20} />
                  )}
                </div>
                <div className="min-w-40 flex-1">
                  <button
                    className="text-left text-sm font-medium hover:text-blue-600"
                    onClick={() => open(i)}
                  >
                    {shortCode(i.title)}
                  </button>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {[...keywords(i), i.premium ? '会员' : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <span
                  className={
                    'rounded-full px-2 py-1 text-xs ' +
                    (i.live ? 'bg-emerald-50 text-emerald-700' : 'bg-muted')
                  }
                >
                  {i.live ? '已上架' : '未上架'}
                </span>
                {i.live && (
                  <a
                    aria-label="查看"
                    target="_blank"
                    rel="noreferrer"
                    href={
                      i.kind === 'site'
                        ? '/directory#' + i.id
                        : '/blog/' + (i.legacy ? '' : 'read/') + i.id
                    }
                  >
                    <ArrowUpRight size={16} />
                  </a>
                )}
                <button
                  className="text-sm text-blue-600"
                  onClick={() => open(i)}
                >
                  编辑
                </button>
                <button
                  disabled={busy}
                  className={btn}
                  onClick={() =>
                    send({ action: 'toggle', id: i.id, live: !i.live })
                  }
                >
                  {i.live ? '下架' : '上架'}
                </button>
                <button
                  disabled={busy}
                  className="text-sm text-red-600"
                  onClick={() => remove(i.id, i.title)}
                >
                  删除
                </button>
              </div>
            ))}
            {!rows.length && (
              <p className="p-12 text-center text-muted-foreground">
                没有符合条件的内容
              </p>
            )}
          </div>
        </>
      ) : tab === 8 ? (
        <section className="mt-6">
          <p className="mb-4 text-sm text-muted-foreground">
            恢复后保持下架。永久删除无法撤销。内置内容仅永久移除入口，保留源文件、知识库和会员权益。
          </p>
          {!trash.length && (
            <p className="p-12 text-center text-muted-foreground">回收站为空</p>
          )}
          {trash.map((i) => (
            <div
              key={i.label + i.id}
              className="flex items-center gap-4 border-b py-4 text-sm"
            >
              <span className="flex-1">
                {shortCode(i.title)}
                <small className="block text-muted-foreground">
                  {i.label} · {new Date(i.deletedAt!).toLocaleString()}
                </small>
              </span>
              <button
                className={btn}
                disabled={busy}
                onClick={() =>
                  i.resource
                    ? resource('restore', i.id)
                    : send({ action: 'restore', id: i.id })
                }
              >
                恢复
              </button>
              <button
                className={btn + ' text-red-600 hover:bg-red-50'}
                disabled={busy || ('locked' in i && !!i.locked)}
                onClick={() => {
                  const scope = 'kind' in i ? i.legacy : !i.board;
                  const confirmed = confirm(
                    '永久删除' + i.label + '「' + i.title + '」？\n' +
                    (scope ? '永久移除入口，保留源内容。' : '将清除该条目的后台数据及未共用的封面。') +
                    '\n此操作无法撤销。'
                  );
                  if (!confirmed) return;
                  void send({
                    action: 'purge',
                    target: i.resource ? 'asset' : 'entry',
                    id: i.id,
                    confirmation: i.title,
                  });
                }}
              >
                永久删除
              </button>
            </div>
          ))}
        </section>
      ) : tab >= 4 ? (
        <section className="mt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {
                [
                  '上传白板导出的基础图文 JSON，限 500 KB，不含媒体和嵌入内容。',
                  '控制新增安装和分发，不移除已安装副本。',
                  '仅控制 MCP 可见范围，保留原有会员权限和向量数据。',
                  '控制读者 MCP 工具的展示与调用，不改变管理接口。',
                ][tab - 4]
              }
            </p>
            {tab===5 && (c.items.some(a=>a.skillId==='onework-xiaozhao')?
              <p>小招 · 请在文章或回收站中管理发布与 MCP 状态</p>:
              <label>发布 {seed.title} · 上传 0.2.1 ZIP
                <input type="file" accept=".zip" disabled={busy} onChange={e=>{
                  const f=e.target.files?.[0];e.target.value='';
                  if(f&&confirm('确认发布 '+seed.title+' 并开放会员安装？'))void send({action:'importSkill',title:seed.title},f);
                }}/>
              </label>)}
            {tab === 4 && (
              <label className={primary}>
                上传课件
                <input
                  type="file"
                  className="sr-only"
                  accept=".json"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void upload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          <div className="divide-y rounded-2xl border">
            {shown.map((i) => (
              <div
                className="flex flex-wrap items-center gap-3 p-4 text-sm"
                key={i.id}
              >
                <div className="min-w-44 flex-1 break-all">
                  {shortCode(i.title)}
                  {tab === 4 && (
                    <small className="block text-muted-foreground">
                      {i.board ? '上传课件' : '内置课件'}
                    </small>
                  )}
                </div>
                <span
                  className={
                    i.live ? 'text-emerald-700' : 'text-muted-foreground'
                  }
                >
                  {i.locked ? '源未启用' : i.live ? '已上架' : '未上架'}
                </span>
                {tab === 4 && (
                  <>
                    {i.live && (
                      <a
                        className="text-blue-600"
                        target="_blank"
                        rel="noreferrer"
                        href={'/whiteboard?courseware=' + i.id.slice(6)}
                      >
                        打开
                      </a>
                    )}
                    <button
                      disabled={busy}
                      onClick={() => {
                        const title = prompt('课件标题', i.title);
                        if (title?.trim())
                          void resource('edit', i.id, { title });
                      }}
                    >
                      改名
                    </button>
                    {i.board && (
                      <label className={btn}>
                        替换
                        <input
                          className="sr-only"
                          type="file"
                          accept=".json"
                          disabled={busy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void upload(f, i.id, i.title);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </>
                )}
                {!i.locked && (
                  <>
                    <button
                      disabled={busy}
                      className={btn}
                      onClick={() =>
                        resource('toggle', i.id, { live: !i.live })
                      }
                    >
                      {i.live ? '下架' : '上架'}
                    </button>
                    <button
                      className="text-red-600"
                      disabled={busy}
                      onClick={() => remove(i.id, i.title, true)}
                    >
                      删除
                    </button>
                  </>
                )}
              </div>
            ))}
            {!shown.length && (
              <p className="p-10 text-center text-muted-foreground">
                {tab === 6
                  ? '当前数据库没有可管理的知识包。'
                  : '暂无内容'}
              </p>
            )}
          </div>
        </section>
      ) : tab === 3 ? (
        <section className="mt-6 space-y-4 rounded-xl border p-6">
          <h2 className="font-semibold">AI 管理接口 · 独立授权</h2>
          <code>/api/admin/mcp</code>
          <p>
            支持读取目录、读取文章及按版本新建或更新草稿。发布、下架由管理员确认，读者 MCP
            无管理权限。
          </p>
          <p className="text-sm text-muted-foreground">
            仅限配置了独立服务密钥的客户端，不使用会员授权。
          </p>
        </section>
      ) : (
        <>
          <form
            className="my-5 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              send({ action: tax, to: new FormData(f).get('name') });
              f.reset();
            }}
          >
            <input
              name="name"
              className={field + ' max-w-sm'}
              required
              placeholder={'新' + tabs[tab] + '名称'}
            />
            <button disabled={busy} className={primary}>
              添加
            </button>
          </form>
          {c[tax].map((t) => {
            const count = c.items.filter((i) => i.tags.includes(t)).length;
            return (
            <form
              className="flex items-center gap-3 border-b py-3"
              key={t}
              onSubmit={(e) => {
                e.preventDefault();
                send({
                  action: tax,
                  from: t,
                  to: new FormData(e.currentTarget).get('name'),
                });
              }}
            >
              <input
                className={field + ' max-w-sm'}
                name="name"
                required
                defaultValue={t}
              />
              <span className="flex-1 text-sm">
                {count} 项
              </span>
              <button className={btn} disabled={busy}>
                重命名
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (confirm(`删除标签「${t}」？将解除 ${count} 条关联，保留文章、网站和其他标签。此操作无法撤销。`))
                    send({ action: tax, from: t });
                }}
                className="text-sm text-red-600"
              >
                删除
              </button>
            </form>
            );
          })}
        </>
      )}
      {edit && (
        <div className="fixed inset-0 z-[100] flex justify-end bg-black/30">
          <form
            role="dialog"
            aria-label="编辑内容"
            className="h-full w-full max-w-xl space-y-5 overflow-y-auto bg-background p-7 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault();
              send(
                {
                  action: 'save',
                  entry: {...edit,templateRules:edit.templateRules && Object.fromEntries(
                    Object.entries(edit.templateRules).filter(([key])=>edit.originals?.some(o=>o.label===key))
                  )},
                  id: edit.id || undefined,
                  clear,
                },
                new FormData(e.currentTarget).get('image') as File
              );
            }}
          >
            <div className="flex justify-between">
              <h2 className="text-xl font-semibold">
                {edit.id ? '编辑' : '新建'}
                {tabs[tab]}
              </h2>
              <button type="button" aria-label="关闭" onClick={() => open()}>
                <X />
              </button>
            </div>
            {(
              ['title', 'summary', ...(tab ? (['url'] as const) : [])] as const
            ).map((k) => (
              <label key={k} className="block text-sm">
                {
                  { title: '标题', summary: '简介', url: '官网网址（HTTPS）' }[
                    k
                  ]
                }
                <input
                  className={field + ' mt-2'}
                  required={k !== 'summary'}
                  value={edit[k]}
                  onChange={(e) => E({ ...edit, [k]: e.target.value })}
                />
              </label>
            ))}
            <label className="block text-sm">
              封面图片
              <input
                name="image"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="mt-2 block w-full rounded-lg border p-3"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  P(f ? URL.createObjectURL(f) : '');
                  R(false);
                }}
              />
            </label>
            {(pic || (edit.cover && !clear)) && (
              <div>
                <img
                  className="max-h-48 rounded-lg"
                  alt="封面预览"
                  src={pic || '/api/cms-cover/' + edit.cover}
                />
                <button
                  type="button"
                  className="text-xs"
                  onClick={(e) => {
                    P('');
                    R(true);
                    (
                      e.currentTarget.form!.elements.namedItem(
                        'image'
                      ) as HTMLInputElement
                    ).value = '';
                  }}
                >
                  移除上传的封面
                </button>
              </div>
            )}
            {edit.kind==='article'&&<div className="flex flex-wrap gap-2">
              <select aria-label="分类" value={edit.grouping?.section||''} onChange={e=>{const section=groups.find(x=>x===e.target.value);if(section) E({...edit,grouping:{section,series:''}})}}>
                <option disabled value="">选择分类</option>{groups.map(x=><option key={x}>{x}</option>)}
              </select>
              <input placeholder="合集" list="series" disabled={!edit.grouping} value={edit.grouping?.series||''} onChange={e=>edit.grouping&&E({...edit,grouping:{...edit.grouping,series:e.target.value}})}/>
              <datalist id="series">{collections.map(x=><option key={x}>{x}</option>)}</datalist>
            </div>}
            {(['tags', 'links'] as const).map((k) =>
              tab && k === 'links' ? null : (
                <fieldset key={k} className="flex flex-wrap gap-2">
                  <legend className="mb-2 text-sm">
                    {k === 'tags' ? '标签' : '关联网站'} · 可多选
                  </legend>
                  {(k === 'tags'
                    ? c.tags.map((t) => ({ id: t, title: t }))
                    : c.items.filter((i) => !i.deletedAt && i.kind === 'site')
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={edit[k].includes(t.id)}
                      className={
                        btn +
                        ' aria-pressed:border-blue-500 aria-pressed:text-blue-600'
                      }
                      onClick={() =>
                        E({
                          ...edit,
                          [k]: edit[k].includes(t.id)
                            ? edit[k].filter((x) => x !== t.id)
                            : [...edit[k], t.id],
                        })
                      }
                    >
                      {t.title}
                    </button>
                  ))}
                </fieldset>
              )
            )}
            {!tab &&
              (edit.legacy ? (
                <p className="text-sm text-muted-foreground">
                  {edit.body?'已使用 Obsidian 同步正文。':'原有 MDX 正文及会员权限保留。'} 支持的公开文章请在 Obsidian 拉取后同步。
                </p>
              ) : (
                <textarea
                  className={field}
                  rows={10}
                  required
                  placeholder="正文 · 支持 Markdown"
                  value={edit.body}
                  onChange={(e) => E({ ...edit, body: e.target.value })}
                />
              ))}
            {!tab && !edit.legacy && <fieldset className="space-y-2">
              <label>色号（选填）<input className={field} placeholder="#78C6C4 #E8E760 #FFFBDC" defaultValue={edit.palette?.join(' ')} onChange={e=>E({...edit,palette:e.target.value.trim().split(/[,，\s]+/).filter(Boolean)})}/></label>
              <button className={btn} type="button" disabled={(edit.originals?.length??0)>=99} onClick={()=>E({...edit,originals:[...edit.originals??[],{label:'',url:''}]})}>＋ 添加模板</button>
              <p className="text-xs text-muted-foreground">每类从 01 开始，例如海报02、电商主图01。保存后编号固定。上传 JPG、PNG 或 WebP，也可填 HTTPS 原稿地址。每次保存新图合计不超过 1 MB。</p>
            </fieldset>}
            {!tab && !edit.legacy && edit.originals?.map(({label,url},index)=>{
              const rule=edit.templateRules?.[label];
              const locked=c.items.find(i=>i.id===edit.id)?.originals?.some(o=>o.label===label);
              function change(next:string,src:string,remove=false){
                if(!edit)return;
                const originals=[...edit.originals??[]];
                const rules={...edit.templateRules};
                if(remove)originals.splice(index,1);
                else originals[index]={...originals[index],label:next,url:src};
                if(remove||label!==next){
                  delete rules[label];
                  if(rule&&!remove)rules[next]=rule;
                }
                E({...edit,originals,templateRules:rules});
              }
              return <details key={index} open={!locked} className="min-w-0 rounded-lg border p-3">
                <summary className="cursor-pointer">{label||'新模板'} · 智能体专属规则（不公开）</summary>
                <label className="mt-3 block text-sm">稳定编号<input className={field} readOnly={!!locked} required value={label} placeholder="电商主图01"
                  onChange={e=>{
                    const next=e.target.value;
                    if(edit.originals?.some((t,i)=>i!==index&&t.label===next)){M('编号重复，请换一个编号');return;}
                    M('');change(next,url);
                  }}/></label>
                {!labelPattern.test(label)&&<p className="text-sm text-blue-600">请填写类型名和两位序号，例如：电商主图01</p>}
                {(['url','pages'] as const).map(slot=>
                <label key={slot} className="mt-3 block text-sm">{slot==="url"?"上传原稿":"追加下一页"}<input type="file" accept="image/png,image/jpeg,image/webp" className={field} onChange={async e=>{
                  const file=e.target.files?.[0];if(!file)return;
                  B(true);M('');
                  try{
                    const blob=file.size<=1048576?file:await resize(file);
                    if(!['image/png','image/jpeg','image/webp'].includes(blob.type))throw Error();
                    const src=await new Promise<string>((resolve,reject)=>{
                      const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob);
                    });
                    E(current=>current?.originals?.[index]?.label===label?{...current,originals:current.originals.map((o,i)=>i===index?slot==='url'?{...o,url:src}:{...o,pages:[...o.pages??[],src]}:o)}:current);
                  }catch{M('图片无效或过大，请换一张 JPG、PNG 或 WebP');}finally{B(false)}
                }}/></label>)}
                {edit.originals?.[index].pages?.map((page,j)=><div key={j}>
                  <span>第 {j+2} 页</span>
                  {page.startsWith('data:')&&<img src={page} alt="追加页" className="max-h-20"/>}
                  <button type="button" className={btn} onClick={()=>E({...edit,originals:edit.originals?.map((o,i)=>i===index?{...o,pages:o.pages?.filter((_,k)=>k!==j)}:o)})}>移除此页</button>
                </div>)}
                {url.startsWith('data:')&&<img alt="待保存原稿" className="mt-2 max-h-36" src={url}/>}
                {url.startsWith('/')&&<p className="text-xs">已保存原稿，可重新上传替换</p>}
                <label className="mt-2 block text-sm">或使用 HTTPS 原稿<input className={field} type="url" required={!url} value={url.startsWith('/')||url.startsWith('data:')?'':url} onChange={e=>change(label,e.target.value)}/></label>
                {!(edit.id==='d002'&&['海报01','PPT01','封面01'].includes(label))&&<button type="button" className={btn} onClick={()=>change(label,url,true)}>移除此款</button>}
                {(['layout','colors','output','reference','name'] as const).map(key=>
                  <label className="mt-3 block text-sm" key={key}>
                    {{layout:'构图、字体、留白和图片处理',colors:'颜色用途',output:'输出尺寸与格式',reference:'原稿名称',name:'模板名称'}[key]}
                    <textarea className={field} rows={key==='layout'?4:2}
                      value={rule?.[key]??''}
                      onChange={e=>E({...edit,templateRules:{...edit.templateRules,[label]:{layout:'',...rule,[key]:e.target.value}}})}/>
                  </label>)}
              </details>
            })}
            {!tab && !edit.legacy && <fieldset className="space-y-2">
              <label><input type="checkbox" checked={!!edit.mcp} onChange={e=>E({...edit,mcp:e.target.checked})}/> 开启会员 MCP</label>
              {edit.mcp && <><p>标题格式为 D03 · 文章名，D80 至 D90 为系统保留号，首次保存后编号不可改。填写正文、使用规则，并提供关联网站、三个不同色号或原稿（海报01、PPT01、封面01 等）。上架后会员可调用。正文和图片会公开展示。</p>
              <textarea className={field} rows={4} placeholder="智能体使用规则" required value={edit.usage??''} onChange={e=>E({...edit,usage:e.target.value})}/></>}
            </fieldset>}
            <div className="sticky bottom-0 bg-background py-4">
              {msg && <p className="mb-2 text-red-600">{msg}</p>}
              <button className={primary} disabled={busy}>
                {busy ? '保存中…' : edit.live ? '保存并更新' : '保存草稿'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
