import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/api-security';
import { fetchPublicHttps, limitPublicBody } from '@/lib/public-http';
import { requireRequestBudget } from '@/lib/request-rate-limit';

export const runtime = 'nodejs';
const MAX_VIDEO_SIZE = 128 * 1024 * 1024;

// 允许代理的域名（视频实际存在腾讯/微信 CDN）
const ALLOWED_HOSTS = [
  'dajiala.com',
  'weixin.qq.com',
  'mp.weixin.qq.com',
  'video.weixin.qq.com',
  'szextshort.weixin.qq.com',
  'finder.video.qq.com',
  'vweixinf.tc.qq.com',
  'vweixin.tc.qq.com',
];

function isAllowed(url: string): boolean {
  try {
    const { hostname, protocol, username, password, port } = new URL(url);
    if (protocol !== 'https:' || username || password || (port && port !== '443')) return false;
    return ALLOWED_HOSTS.some(h => hostname === h || hostname.endsWith('.' + h));
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const access = await requireAdminRequest(request);
  if ('response' in access) return access.response;
  const limited = requireRequestBudget('wxvideo-proxy', access.session.user.id, 12);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');
  const filename = (searchParams.get('filename') || 'video.mp4').slice(0, 160);

  if (!url) {
    return NextResponse.json({ error: '缺少 url 参数' }, { status: 400 });
  }

  if (!isAllowed(url)) {
    return NextResponse.json({ error: '不允许代理该域名' }, { status: 403 });
  }

  let upstream: Response;
  try {
    upstream = await fetchPublicHttps(url, {
      signal: AbortSignal.timeout(180_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.dajiala.com/',
        'Accept': 'video/mp4,video/*;q=0.9,*/*;q=0.8',
      },
    });
  } catch {
    return NextResponse.json({ error: '视频上游暂时不可用' }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel();
    return NextResponse.json(
      { error: `上游返回 ${upstream.status}` },
      { status: 502 }
    );
  }

  const contentLength = upstream.headers.get('content-length');
  const contentType = upstream.headers.get('content-type') || 'video/mp4';
  if (!contentType.toLowerCase().startsWith('video/') ||
      (contentLength && Number(contentLength) > MAX_VIDEO_SIZE)) {
    await upstream.body.cancel();
    return NextResponse.json({ error: '视频类型或大小不受支持' }, { status: 502 });
  }
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    ...(contentLength ? { 'Content-Length': contentLength } : {}),
  });

  return new NextResponse(limitPublicBody(upstream.body, MAX_VIDEO_SIZE), { status: 200, headers });
}
