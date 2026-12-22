import {policies,disabled} from '@/lib/cms-resources';
import {
  archiveName,
  quoteArchive,
  quotePackage,
  validQuote,
} from '@/lib/quote-local/package';

export async function GET(req: Request) {
 if(['download','archive','cli'].some(k=>new URL(req.url).searchParams.has(k))&&disabled(await policies(),'skill:quote-local'))return new Response(null,{status:404});
  const p = new URL(req.url).searchParams;
  const headers = {
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  };
  if (p.has('archive') || (p.has('download') && !p.has('cli'))) {
    if (!p.has('archive')) {
      const { hasPaidBlogAccess } = await import('@/lib/premium-access');
      if (!(await hasPaidBlogAccess())) {
        return new Response('请先使用有效会员账号登录，再返回文章下载。', {
          status: 403,
          headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    }
    const archive = quoteArchive();
    if (
      p.has('archive') &&
      !validQuote(Number(p.get('exp')), archive.sha256, p.get('sig') || '')
    )
      return new Response(null, { status: 403, headers });
    return new Response(new Uint8Array(archive.bytes), {
      headers: {
        ...headers,
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="' + archiveName + '"',
      },
    });
  }
  const pkg = quotePackage();
  if (!p.has('cli'))
    return new Response(pkg.html, {
      headers: {
        ...headers,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'self'",
      },
    });
  if (!validQuote(Number(p.get('exp')), pkg.sha256, p.get('sig') || ''))
    return new Response(null, { status: 403, headers });
  return new Response(pkg.cli, {
    headers: {
      ...headers,
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="quote.mjs"',
    },
  });
}
