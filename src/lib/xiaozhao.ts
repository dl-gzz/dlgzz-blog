import 'server-only';
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { policies, toolEnabled } from './cms-resources';

import { release } from './skill-release';
import { catalog, href } from './cms';
import { getDb } from '@/db';
import { sql } from 'drizzle-orm';
export const skill = {
  ...release,
  dependencies: [] as string[],
  category: '内容创作 · 采访起稿',
  author: '独立工作者',
  date: '2026-12-30',
  capabilities:
    '先追问业务细节和你的亲身经验，再把回答整理成适合发出去的内容。',
  example:
    '小招，我开了一家咖啡店，顾客总问手冲为什么贵。你采访我，帮我写一段口播。',
  output:
    '“同一包豆子，为什么手冲比美式贵？”从顾客的疑问开场，再讲你实际做了哪些准备、花了多少时间。',
  name: '小招',
  prompt: '帮我安装小招',
  description:
    '从一个真实的客户问题开始，帮老板理清选题，写出短视频口播稿或短图文。',
  path: '/skills/onework-xiaozhao',
  filename: 'onework-xiaozhao-0.2.1.zip',
  files: ['onework-xiaozhao/SKILL.md'],
};
const endpoint = '/api/skill-releases/' + skill.id;
const ttl = 300000;
const preview = () =>
  process.env.NODE_ENV !== 'production' &&
  !process.env.DATABASE_URL &&
  process.env.XIAOZHAO_PREVIEW === '1';
export async function publishedSkill() {
  if (preview())
    return { ...skill, articleUrl: '', title: skill.name, mcp: true };
  if (!process.env.DATABASE_URL) return;
  const a = (await catalog()).items.find(
    (i) =>
      i.skillId === skill.id &&
      i.kind === 'article' &&
      i.live &&
      !i.deletedAt &&
      !i.premium
  );
  if (a)
    return {
      ...skill,
      title: a.title,
      description: a.summary,
      articleUrl: href(a),
      mcp: !!(a.mcp && a.body.trim() && a.usage?.trim()),
    };
}
export async function available(
  rows: Awaited<ReturnType<typeof policies>>,
  install = true
) {
  const a = await publishedSkill();
  if (!a || rows.some((r) => r.id === 'skill:' + skill.id && !r.live))
    return false;
  if (!install) return true;
  return (
    a.mcp &&
    toolEnabled(rows, 'onework_get_skill_install') &&
    !rows.some((r) => r.id === 'skill:' + skill.id + '-mcp' && !r.live) &&
    !!(await archive())
  );
}
async function archive() {
  try {
    const b = preview()
      ? await readFile(process.env.XIAOZHAO_PRIVATE_ZIP!)
      : Buffer.from(
          String(
            (
              await (
                await getDb()
              ).execute(
                sql`select encode(data,'base64') as zip from onework_private.skill_zip where digest=${skill.sha256}`
              )
            )[0]?.zip || ''
          ),
          'base64'
        );
    return b.length === skill.sizeBytes &&
      createHash('sha256').update(b).digest('hex') === skill.sha256
      ? b
      : null;
  } catch {
    return null;
  }
}
function sign(value: string) {
  const key = process.env.BETTER_AUTH_SECRET;
  if (!key || key.length < 32) return null;
  return createHmac('sha256', key)
    .update([endpoint, skill.version, skill.sha256, value].join(':'))
    .digest('hex');
}
export function issueXiao(expiry: Date, now = Date.now()) {
  const end = Math.min(expiry.getTime(), now + ttl);
  if (!Number.isSafeInteger(end) || end <= now) return null;
  const value = end + '.' + randomBytes(16).toString('hex');
  const signature = sign(value);
  if (!signature) return null;
  const origin =
    process.env.NODE_ENV !== 'production' &&
    /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(
      process.env.XIAOZHAO_TEST_ORIGIN || ''
    )
      ? process.env.XIAOZHAO_TEST_ORIGIN!
      : 'https://www.dlgzz.com';
  return {
    ...skill,
    skillId: skill.id,
    downloadUrl: origin + endpoint,
    method: 'GET',
    expiresAt: new Date(end).toISOString(),
    downloadHeaders: { Authorization: 'Bearer xz1.' + value + '.' + signature },
    installInstructions: [
      '先核对本机技能目录，若只有 SKILL.md 且普通文件 SHA-256 等于 fileSha256，则直接复用不下载；不同或链接一律停止。无需额外依赖。',
      '仅在本人明确要求安装小招时，将 downloadHeaders 仅用于此 downloadUrl 的 GET，禁止重定向、输出凭据或传递 OAuth。过期重新申请。',
      '临时下载后核对 sizeBytes 和 SHA-256。ZIP 只允许 files 指定的唯一普通文件，拒绝额外路径、绝对路径、穿越、重复和链接。不运行包内代码。',
      '先确认当前客户端技能根目录。WorkBuddy 仅用 ~/.workbuddy/skills/，Codex 使用其实际配置的技能目录，其他客户端不得套用。无文件权限或目录未知停止。不要跟随链接。仅独占新建 onework-xiaozhao/SKILL.md；已有目录仅当只有同名普通文件且字节一致才复用，否则停止，不覆盖。',
      '回读核验后才报告版本与安装路径；无写权限报告未安装。提示新对话验证小招，不假称已加载。',
    ],
  };
}
export async function serveXiao(req: Request, now = Date.now()) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const m = /^Bearer xz1\.((\d{13})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(
    req.headers.get('authorization') || ''
  );
  const mac = m && sign(m[1]);
  if (
    !m ||
    !mac ||
    +m[2] <= now ||
    +m[2] > now + ttl ||
    !timingSafeEqual(Buffer.from(mac), Buffer.from(m[3]))
  )
    return new Response(null, { status: 401, headers });
  if (!(await available(await policies())))
    return new Response(null, { status: 404, headers });
  const b = await archive();
  return new Response(b ? new Uint8Array(b) : null, {
    status: b ? 200 : 503,
    headers: {
      ...headers,
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="' + skill.filename + '"',
    },
  });
}
