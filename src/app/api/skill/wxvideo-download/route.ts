import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest, readBoundedJson, bodyErrorResponse } from '@/lib/api-security';
import { fetchPublicHttps, limitPublicBody } from '@/lib/public-http';
import { requireRequestBudget } from '@/lib/request-rate-limit';
import fs from 'fs/promises';
import path from 'path';

export const runtime = 'nodejs';
const MAX_VIDEO_SIZE = 64 * 1024 * 1024;

const API = 'https://www.dajiala.com/fbmain/monitor/v3/wxvideo';

function sanitizeFilename(text: string, maxLen = 64): string {
  return text.replace(/[\\/:*?"<>|\n\r]+/g, '_').trim().slice(0, maxLen);
}

async function postJson(params: Record<string, string>, retries = 5): Promise<any> {
  const url = new URL(API);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  let lastErr: unknown;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url.toString(), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000) });
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim()) throw new Error('empty response');
      return JSON.parse(text);
    } catch (e) {
      lastErr = e;
      await new Promise(r => setTimeout(r, 1200 * (i + 1)));
    }
  }
  throw lastErr;
}

async function resolveV2Name(key: string, accountName: string): Promise<string> {
  const js = await postJson({ type: '6', key, keywords: accountName, verifycode: '' });
  const v2Name = js?.v2_info_list?.contact?.username;
  if (!v2Name) throw new Error(`无法解析账号：${accountName}`);
  return v2Name;
}

async function fetchCandidates(
  key: string, v2Name: string, keyword: string,
  limit: number, afterTs: number, maxPages = 12
): Promise<any[]> {
  const matches: any[] = [];
  const seen = new Set<string>();
  let lastBuffer = '';
  for (let page = 0; page < maxPages; page++) {
    const js = await postJson({ type: '1', key, v2_name: v2Name, last_buffer: lastBuffer, verifycode: '' });
    for (const item of (js?.object ?? [])) {
      const oid = String(item?.object_id ?? '').trim();
      if (!oid || seen.has(oid)) continue;
      seen.add(oid);
      if (afterTs) {
        try {
          const ts = Math.floor(new Date(String(item?.publish_time ?? '').replace(' ', 'T')).getTime() / 1000);
          if (ts < afterTs) continue;
        } catch { /* skip */ }
      }
      if (String(item?.title ?? '').includes(keyword)) {
        matches.push(item);
        if (matches.length >= limit) return matches;
      }
    }
    const next = js?.last_buffer ?? '';
    if (js?.continue_flag !== 1 || !next || next === lastBuffer) break;
    lastBuffer = next;
  }
  return matches;
}

async function getDownloadDetail(key: string, objectId: string, objectNonceId = ''): Promise<any> {
  const params: Record<string, string> = { type: '3', key, object_id: objectId, verifycode: '' };
  if (objectNonceId) params.object_nonce_id = objectNonceId;
  const js = await postJson(params);
  if (js?.code !== 0) throw new Error(`获取下载链接失败：object_id=${objectId}`);
  return js;
}

async function downloadFile(url: string, filePath: string): Promise<number> {
  const res = await fetchPublicHttps(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > MAX_VIDEO_SIZE) {
    await res.body?.cancel();
    throw new Error('视频超出限制或下载失败');
  }
  const buffer = await new Response(limitPublicBody(res.body, MAX_VIDEO_SIZE)).arrayBuffer();
  await fs.writeFile(filePath, Buffer.from(buffer), { flag: 'wx', mode: 0o600 });
  return buffer.byteLength;
}

export async function POST(request: NextRequest) {
  const access = await requireAdminRequest(request);
  if ('response' in access) return access.response;
  const limited = requireRequestBudget('wxvideo-download', access.session.user.id, 3);
  if (limited) return limited;
  const apiKey = process.env.XHS_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { success: false, error: '缺少 XHS_API_KEY 环境变量，请在 .env.local 中配置' },
      { status: 503 }
    );
  }

  try {
    const { accountName, v2Name: v2NameInput, keyword, afterDate, limit = 5, outDir } = await readBoundedJson(request, 16_384) as Record<string, any>;
    if (outDir !== undefined || typeof keyword !== 'string' || keyword.length > 200 ||
        !Number.isInteger(limit) || limit < 1 || limit > 10 ||
        (accountName !== undefined && (typeof accountName !== 'string' || accountName.length > 100)) ||
        (v2NameInput !== undefined && (typeof v2NameInput !== 'string' || v2NameInput.length > 200)) ||
        (afterDate !== undefined && (typeof afterDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(afterDate)))) {
      return NextResponse.json({ success: false, error: '下载参数无效；保存目录由服务器设置' }, { status: 400 });
    }
    if (!keyword) return NextResponse.json({ success: false, error: '缺少关键词' }, { status: 400 });
    if (!accountName && !v2NameInput) return NextResponse.json({ success: false, error: '缺少账号名称' }, { status: 400 });

    // afterDate 格式 "YYYY-MM-DD"，转为当天零点的 Unix 时间戳
    const afterTs = afterDate ? Math.floor(new Date(afterDate + 'T00:00:00').getTime() / 1000) : 0;
    const root = path.resolve(process.env.VIDEO_DOWNLOAD_DIR || path.join(process.cwd(), '.data', 'video-downloads'));
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    const resolvedOutDir = await fs.mkdtemp(path.join(root, 'job-'));

    const v2Name: string = v2NameInput || await resolveV2Name(apiKey, accountName);
    const candidates = await fetchCandidates(apiKey, v2Name, keyword, Number(limit) || 5, afterTs);

    const items: any[] = [];
    for (let idx = 0; idx < candidates.length; idx++) {
      const c = candidates[idx];
      const oid = String(c?.object_id ?? '');
      const nonce = String(c?.object_nonce_id ?? '');
      try {
        const detail = await getDownloadDetail(apiKey, oid, nonce);
        const title = String(detail?.title || c?.title || oid);
        const publishTime = String(detail?.publish_time || c?.publish_time || '');
        const base = sanitizeFilename(title, 60);
        const stamp = sanitizeFilename(publishTime.replace(' ', '_').replace(/:/g, '-') || oid);
        const filename = `${String(idx + 1).padStart(2, '0')}_${base}_${stamp}.mp4`;
        const filePath = path.join(resolvedOutDir, filename);

        const fileSize = await downloadFile(detail.download_url, filePath);

        const meta = {
          title, publishTime,
          nickname: detail?.nickname || '',
          v2Name: detail?.v2_name || v2Name,
          objectId: oid,
          objectNonceId: detail?.object_nonce_id || nonce,
          fileSize,
        };
        await fs.writeFile(path.join(resolvedOutDir, `${path.parse(filename).name}.json`), JSON.stringify(meta, null, 2), { flag: 'wx', mode: 0o600 });

        items.push({ index: idx + 1, title, publishTime, filePath, fileSize });
      } catch {
        items.push({ index: idx + 1, title: c?.title || oid, error: '此视频下载失败' });
      }
    }

    return NextResponse.json({
      success: true,
      count: items.filter(i => !i.error).length,
      keyword,
      v2Name,
      outDir: resolvedOutDir,
      items,
    });
  } catch (error: any) {
    return bodyErrorResponse(error) || NextResponse.json({ success: false, error: '下载失败，请稍后重试' }, { status: 500 });
  }
}
