import { adminCatalog } from '@/lib/cms-resources';
import { cmsAdmin } from '@/lib/cms-auth';
import { mutate } from '@/lib/cms';
export async function POST(req: Request) {
  if (
    !req.headers.get('origin') ||
    new URL(req.headers.get('origin')!).host !== req.headers.get('host') ||
    !(await cmsAdmin())
  )
    return new Response(null, { status: 403 });
  if (Number(req.headers.get('content-length')) > 1800000)
    return new Response(null, { status: 413 });
  try {
    const data = await req.formData();
    const f = data.get('image');
    return Response.json(
      await adminCatalog(
        await mutate(
          JSON.parse(String(data.get('op'))),
          f instanceof File ? f : undefined
        )
      )
    );
  } catch (e) {
    const reason = e instanceof Error ? e.message : '';
    if (reason === 'image')
      return Response.json({error:'请检查原稿格式，单次新增图片合计不超过 1 MB'}, {status:400});
    if (['编号无效','编号不可变','编号已占用','请检查三色、模板编号或关联网站','请填写 D 编号、标题、正文与使用规则'].includes(reason))
      return Response.json({error:reason},{status:400});
    if (reason === 'purge')
      return Response.json({ error: '回收站条目已变化或不可删除，请刷新后重试' }, { status: 400 });
    return Response.json(
      {
        error:
          reason === 'board'
            ? '只支持不含媒体、嵌入或外部资源的基础图文白板'
            : reason === 'stale'
              ? '内容已有变化，请刷新后重试'
              : '保存失败，请检查名称、正文、封面或 HTTPS 网址',
      },
      { status: 400 }
    );
  }
}
