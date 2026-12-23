'use client';
import { typeOfLabel } from '@/lib/template-label';
import { useRef, useState } from 'react';

function paletteRank(type: string) {
  if (type === '海报') return 0;
  if (type === '封面' || type === '杂志封面') return 1;
  if (type === '小红书封面') return 2;
  if (type.startsWith('douyin:')) return 3;
  if (type === '电商主图') return 4;
  return type === 'PPT' ? 6 : 5;
}

export function ArticleGallery({
  palette,
  originals,
}: {
  palette?: string[];
  originals?: { label: string; url: string; pages?: string[] }[];
}) {
  const groups = new Map<string, NonNullable<typeof originals>>();
  for (const item of originals ?? []) {
    const kind = typeOfLabel(item.label);
    const type = /^抖音(横)?封面$/.test(kind) ? 'douyin:'+item.label.slice(-2) : kind;
    if (!groups.has(type)) groups.set(type, []);
    const row=groups.get(type)!;
    if(kind==='抖音封面')row.unshift(item);else row.push(item);
  }
  const rows = Array.from(groups);
  const isPalette = palette?.length === 3;
  if (isPalette) rows.sort(([a], [b]) => paletteRank(a) - paletteRank(b));
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, set] = useState<{ label: string; url?: string }>();
  const [zoom, toggle] = useState(false);
  function show(item: NonNullable<typeof view>) {
    toggle(false);
    set(item);
    dialog.current?.showModal();
    dialog.current?.scrollTo(0, 0);
  }
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {palette?.map((color) => (
          <button
            type="button"
            className="cursor-zoom-in text-left font-mono text-xs sm:text-sm"
            key={color}
            onClick={() => show({ label: color })}
          >
            <span
              className="mb-2 block h-16 w-full rounded-lg border sm:h-24"
              style={{ backgroundColor: color }}
            />
            {color}
          </button>
        ))}
      </div>
      {rows.map(([type, items]) => (
        <div
          key={type}
          style={type.startsWith('douyin:')&&items.length===2?{gridTemplateColumns:'minmax(0,941fr) minmax(0,2229.333333fr)',columnGap:'clamp(8px,2vw,24px)'}:undefined}
          className={
            'mt-12 grid gap-6 sm:mt-16 ' +
            (isPalette && type === 'PPT'
              ? 'grid-cols-1'
              : items.length > 1 ? 'sm:grid-cols-2' : '')
          }
        >
          {items.map((item) => (
            <figure className="m-0 min-w-0" key={item.label}>
              <figcaption className={type.startsWith('douyin:')?'mb-3 text-xs font-semibold sm:text-xl':'mb-3 text-xl font-semibold'}>
                {item.label}
              </figcaption>
              <button
                type="button"
                className={
                  item.label.startsWith('PPT') || type.startsWith('douyin:')
                    ? 'block w-full cursor-zoom-in'
                    : 'block w-full max-w-[510px] cursor-zoom-in'
                }
                aria-label={'放大' + item.label}
                onClick={() => show(item)}
              >
                <img
                  className="m-0 block h-auto w-full"
                  src={item.url}
                  referrerPolicy="no-referrer"
                  alt={item.label}
                />
              </button>
              {item.pages?.map((url,i)=>{
                const label=item.label+' 第'+(i+2)+'页';
                return <button key={i} type="button" className="mt-4 block w-full cursor-zoom-in" aria-label={'放大'+label} onClick={()=>show({label,url})}>
                  <img className="m-0 block h-auto w-full" src={url} alt={label} />
                </button>
              })}
            </figure>
          ))}
        </div>
      ))}
      <dialog
        ref={dialog}
        aria-label="放大预览"
        className="m-auto max-h-[94dvh] max-w-[95vw] overflow-auto rounded-xl backdrop:bg-black/70"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <button
          className="fixed right-5 top-5 z-10 rounded-full bg-white px-4 py-2 text-black"
          onClick={() => dialog.current?.close()}
        >
          关闭
        </button>
        {view?.url ? (
          <button aria-label="切换缩放" onClick={() => toggle(!zoom)}>
            <img
              className={
                zoom
                  ? 'm-0 w-[180vw] max-w-none'
                  : 'm-0 max-h-[88dvh] max-w-[92vw]'
              }
              alt={view.label}
              src={view.url}
              referrerPolicy="no-referrer"
            />
          </button>
        ) : (
          <div
            className="grid h-[65dvh] w-[80vw] place-items-center"
            style={{ backgroundColor: view?.label }}
          >
            <code className="rounded bg-white p-3 text-black">
              {view?.label}
            </code>
          </div>
        )}
      </dialog>
    </>
  );
}
