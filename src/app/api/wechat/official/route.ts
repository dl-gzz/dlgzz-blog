import { getDb } from '@/db';
import { readBoundedText } from '@/lib/api-security';
import { issueCode } from '@/lib/wechat-official/codes';
import {
  encryptedReply,
  officialAccountConfig,
  readMessage,
  verifyChallenge,
} from '@/lib/wechat-official/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(text: string, status = 200, type = 'text/plain') {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(request: Request) {
  const config = officialAccountConfig('callback');
  if (!config) return reply('', 404);
  const echo = verifyChallenge(new URL(request.url).searchParams, config);
  return echo ? reply(echo) : reply('', 403);
}

export async function POST(request: Request) {
  const cfg = officialAccountConfig('callback');
  if (!cfg) return reply('', 404);
  let message: ReturnType<typeof readMessage>;
  try {
    const raw = await readBoundedText(request, 65536, 2500);
    message = readMessage(raw, new URL(request.url).searchParams, cfg);
  } catch {
    return reply('', 403);
  }
  if (!message) return reply('success');
  try {
    const text = cfg.verificationOnly
      ? '公众号消息接收测试成功，微信登录尚未开放，请先使用邮箱登录。'
      : await issueCode(await getDb(), cfg, message);
    return reply(encryptedReply(message, text, cfg), 200, 'application/xml');
  } catch {
    // WeChat can retry the same MsgId. Never log the request or code.
    return reply('', 503);
  }
}
