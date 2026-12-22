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
    if (reason === 'purge')
      return Response.json({ error: '请确认标题与回收站条目一致，并刷新检查状态' }, { status: 400 });
    return Response.json(
      {
        error:
          reason === 'board'
            ? '只支持不含媒体、嵌入或外部资源的基础图文白板'
            : reason === 'stale'
              ? '内容已有变化，请刷新后重试'
              : reason === 'used'
                ? '仍有内容在使用，请先更换分类或标签'
                : '保存失败，请检查名称、正文、封面或 HTTPS 网址',
      },
      { status: 400 }
    );
  }
}
