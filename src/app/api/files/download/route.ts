/**
 * 文件下载 API - 支持权限控制和下载统计
 * 支持：公开文件、需要登录、需要付费订阅
 */
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/server';
import { userHasPaidBlogAccess } from '@/lib/premium-access';
import { resolveDownloadFile } from '@/lib/download-policy';
import { getDb } from '@/db';
import { fileDownload } from '@/db/schema';
import { nanoid } from 'nanoid';
import path from 'path';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { requireRequestBudget, trustedClientAddress } from '@/lib/request-rate-limit';

export async function GET(req: NextRequest) {
  const limited = requireRequestBudget('file-download', trustedClientAddress(req), 60);
  if (limited) return limited;
  try {
    const searchParams = req.nextUrl.searchParams;
    const fileKey = searchParams.get('key');

    if (!fileKey) {
      return NextResponse.json(
        { error: '缺少文件标识' },
        { status: 400 }
      );
    }

    const file = await resolveDownloadFile(process.cwd(), fileKey);
    if (!file) {
      return NextResponse.json({ error: '文件不存在或路径无效' }, { status: 404 });
    }
    const requirePremium = file.access === 'premium';
    const requireAuth = file.access !== 'public';
    const session = await getSession();
    if (requireAuth) {

      // 检查是否登录
      if (!session?.user) {
        return NextResponse.json(
          { error: '请先登录才能下载此文件' },
          { status: 401 }
        );
      }

      // 检查是否需要付费订阅
      if (requirePremium) {
        const hasPremium = await userHasPaidBlogAccess(session.user.id);
        if (!hasPremium) {
          return NextResponse.json(
            { error: '此文件需要付费订阅才能下载，请升级您的订阅计划' },
            { status: 403 }
          );
        }
      }
    }

    const fileName = file.fileName;

    // 获取文件的 MIME 类型
    const ext = path.extname(fileName).toLowerCase();
    const mimeTypes: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.zip': 'application/zip',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.ppt': 'application/vnd.ms-powerpoint',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.txt': 'text/plain',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
    };

    const contentType = mimeTypes[ext] || 'application/octet-stream';

    // 获取用户信息
    const userId = session?.user?.id || null;
    const userEmail = session?.user?.email || null;

    // 获取请求信息
    const ipAddress = trustedClientAddress(req);
    const userAgent = req.headers.get('user-agent') || 'unknown';
    const referer = req.headers.get('referer') || null;

    // 记录下载统计到数据库
    try {
      const db = await getDb();
      await db.insert(fileDownload).values({
        id: nanoid(),
        fileKey,
        fileName,
        fileSize: file.size,
        userId,
        userEmail,
        ipAddress,
        userAgent,
        referer,
        requireAuth,
        requirePremium,
      });
    } catch (dbError) {
      // 统计记录失败不影响下载
      console.warn('Failed to record download stats:', dbError instanceof Error ? dbError.name : 'Error');
    }


    // 返回文件
    return new NextResponse(Readable.toWeb(createReadStream(file.filePath)) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
        'Content-Length': file.size.toString(),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });

  } catch (error: any) {
    console.error('文件下载错误:', error);
    return NextResponse.json(
      {
        error: '下载失败，请稍后重试',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      },
      { status: 500 }
    );
  }
}
