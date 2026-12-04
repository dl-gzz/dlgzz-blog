import 'server-only';

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import release from '../../skill-releases/workbuddy-automation/1.0.0/release.json';

const ID = 'workbuddy-automation';
const VERSION = '1.0.0';
const FILENAME = 'workbuddy-automation-1.0.0.zip';
const FILES = ['SKILL.md', 'references/weekly-brief.md'];
const ORIGIN = 'https://www.dlgzz.com';
const DOWNLOAD_PATH = '/api/skill-releases/workbuddy-automation';
const TTL_MS = 5 * 60 * 1000;

// The artifact is a fixed build input, never a request-selected filesystem path.
function validRelease() {
  return release.id === ID && release.version === VERSION &&
    release.filename === FILENAME && /^[a-f0-9]{64}$/.test(release.sha256) &&
    Number.isSafeInteger(release.sizeBytes) && release.sizeBytes > 0 &&
    release.sizeBytes <= 256 * 1024 &&
    release.files.length === FILES.length && FILES.every(file => release.files.includes(file));
}

// A purpose-specific HMAC, not a session or OAuth token. Bind it to this
// exact archive, origin and endpoint. Never put credentials in URLs or logs.
function mac(expiry: number, nonce: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32 || !validRelease()) return null;
  return createHmac('sha256', secret)
    .update(['onework:skill-download:v1', ORIGIN, DOWNLOAD_PATH, ID, VERSION,
      release.sha256, String(expiry), nonce].join('\n'))
    .digest();
}

export function issueWorkBuddySkillInstall(oauthExpiresAt: Date, now = Date.now()) {
  const expiry = Math.min(now + TTL_MS, oauthExpiresAt.getTime());
  if (!Number.isSafeInteger(expiry) || expiry <= now) return null;
  const nonce = randomBytes(12).toString('hex');
  const signature = mac(expiry, nonce);
  if (!signature) return null;
  return {
    skillId: ID,
    version: VERSION,
    publisher: '独立工作者 · One Worker OS',
    downloadUrl: ORIGIN + DOWNLOAD_PATH,
    method: 'GET',
    downloadHeaders: { Authorization: `Bearer owsd1.${expiry}.${nonce}.${signature.toString('hex')}` },
    expiresAt: new Date(expiry).toISOString(),
    filename: FILENAME,
    sizeBytes: release.sizeBytes,
    sha256: release.sha256,
    files: FILES,
    installInstructions: [
      '这是安装到当前 WorkBuddy 用户的持久 Skill，不是定时任务或插件。仅在用户明确要求安装、有联网及目标目录写入权限时操作；不改 MCP 授权和其他技能，不创建或启用定时任务。',
      '仅向返回的独立工作者 HTTPS 下载地址发 GET，并附 downloadHeaders；不将凭据输出到聊天、日志、脚本或其他服务，不携带 OAuth 密钥，不跟随重定向。过期时重新调用此工具。不要从搜索引擎或第三方取包。',
      '先下载到本机临时目录，核对字节数和 SHA-256，未完全匹配不要解压。先检查 ZIP，必须恰好包含 files 列出的两个普通 Markdown 文件，拒绝绝对路径、路径穿越、重复条目、链接、额外文件；不运行任何安装脚本。',
      '核对当前 WorkBuddy 用户级技能目录（常见 ~/.workbuddy/skills/），不确定则先问，不猜到其他客户端或工作区。目标为其下的 workbuddy-automation 目录；不要跟随符号链接。已有内容若与包内两文件逐字节完全一致且没有其他文件，则报告已安装，不重写；不同、无法核实时停止，不覆盖或删除。',
      '目标不存在时，在已确认目录内新建专题目录，仅写入这两个已核验文件（保留 references/ 路径）。回读文件与包内内容逐一核对；如客户端需刷新请提示。若本机禁止写入则明确报告未安装，不用聊天记忆代替安装。',
      '向用户报告实际目录、版本与校验结果，不回显下载凭据。提示另开一个新对话，以安排每周工作为例验证 WorkBuddy 能识别并使用技能；未验证时不要声称已验证。',
    ],
  };
}

const RESPONSE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export async function serveWorkBuddySkill(request: Request, now = Date.now()) {
  const auth = request.headers.get('authorization');
  const match = auth?.match(/^Bearer owsd1\.(\d{13})\.([0-9a-f]{24})\.([0-9a-f]{64})$/);
  const expiry = Number(match?.[1]);
  const expected = match && expiry > now && expiry <= now + TTL_MS && mac(expiry, match[2]);
  if (!expected || !match || !timingSafeEqual(expected, Buffer.from(match[3], 'hex'))) {
    return new Response(null, { status: 401, headers: RESPONSE_HEADERS });
  }
  try {
    const bytes = await readFile(join(process.cwd(), 'skill-releases', ID, VERSION, FILENAME));
    if (bytes.length !== release.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== release.sha256) {
      throw new Error('Archive unavailable');
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...RESPONSE_HEADERS,
        'Content-Type': 'application/zip',
        'Content-Length': String(bytes.length),
        'Content-Disposition': `attachment; filename="${FILENAME}"`,
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: RESPONSE_HEADERS });
  }
}
