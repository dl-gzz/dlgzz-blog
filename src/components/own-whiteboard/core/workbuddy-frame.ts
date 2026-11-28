/** Host bridge for the registered, opaque-origin WorkBuddy iframe only.
 * Never import this module into a generated/AI preview or use its messages
 * as authority to add a provider, a model, a URL or a credential.
 */
export const WORKBUDDY_ID = 'workbuddy-first-task';
export const WORKBUDDY_DIR = '/courseware/workbuddy-first-task';
export type WorkBuddyCredential = { owner: string | null; value: string; loading: boolean };

export function isWorkBuddyFrameEvent(
  event: Pick<MessageEvent, 'source' | 'origin'>, child: Window | null | undefined
) {
  return Boolean(child && event.source === child && event.origin === 'null');
}

const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const bounded = (v: unknown, n: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= n;

export function workBuddyConfig(v: unknown): Record<string, unknown> | null {
  if (!object(v)) return null;
  const result: Record<string, unknown> = {};
  if (bounded(v.title, 44)) result.title = v.title;
  if (bounded(v.subtitle, 80)) result.subtitle = v.subtitle;
  if (typeof v.soundEnabled === 'boolean') result.soundEnabled = v.soundEnabled;
  if (Array.isArray(v.workspaces) && v.workspaces.length > 0 && v.workspaces.length <= 8 &&
      v.workspaces.every(s => bounded(s, 20))) result.workspaces = v.workspaces.slice();
  return Object.keys(result).length ? result : null;
}

export function workBuddyStatus({ owner, value, loading }: WorkBuddyCredential) {
  const signedIn = Boolean(owner);
  const hasKey = signedIn && !loading && Boolean(value);
  return {
    type: 'courseware:ai-status', coursewareId: WORKBUDDY_ID,
    signedIn, hasKey, loading, enabled: signedIn && !loading,
    provider: 'deepseek', keySource: hasKey ? 'assistant' : signedIn ? 'site' : 'none',
  };
}

type Message = { role: 'system' | 'assistant' | 'user'; content: string };
export function workBuddyMessages(d: Record<string, unknown>): Message[] | null {
  if (d.type !== 'courseware:ai-request' || d.coursewareId !== WORKBUDDY_ID ||
      !bounded(d.prompt, 1200) || typeof d.requestId !== 'string' ||
      !/^ai_[a-z0-9_]{1,48}$/.test(d.requestId) ||
      (d.mode !== 'default' && d.mode !== 'plan' && d.mode !== 'ask') ||
      (d.permission !== 'sandbox' && d.permission !== 'full') || !bounded(d.workspace, 32) ||
      !Array.isArray(d.history) || d.history.length > 8 ||
      ['apiKey','provider','model','endpoint','baseURL'].some(k => Object.hasOwn(d, k))) return null;
  const history: Message[] = [];
  for (const m of d.history) {
    if (!object(m) || (m.role !== 'user' && m.role !== 'assistant') || !bounded(m.content, 1200)) return null;
    history.push({ role: m.role, content: m.content });
  }
  // Some authored client versions include the just-entered prompt in history.
  const last = history.at(-1);
  if (last?.role === 'user' && last.content === d.prompt) history.pop();
  const mode = d.mode === 'plan' ? '先给分步计划，等待确认' :
    d.mode === 'ask' ? '仅问答，解释做法，不执行任务' : '直接给出可使用的文字成果';
  return [
    { role: 'system', content: '你是 WorkBuddy 新建任务栏的教学模拟助手。用简明中文回答。' +
      '这是网页教学模拟，不可访问真实文件或执行桌面操作，也不要声称已经执行。' +
      '当前模式：' + mode + '。演示工作空间：' + JSON.stringify(d.workspace) +
      '。演示权限：' + (d.permission === 'full' ? '完全访问（仅教学设定）' : '安全沙箱') + '。' },
    ...history, { role: 'user', content: d.prompt.trim() },
  ];
}

export async function requestWorkBuddyReply(
  messages: Message[], credential: WorkBuddyCredential, signal: AbortSignal,
  request: typeof fetch = fetch
): Promise<{ok: true; message: string} | {ok: false; error: string}> {
  if (credential.loading || !credential.owner) return { ok: false,
    error: credential.loading ? '白板正在读取设置，请稍后再试。' : '请先登录白板，再使用 DeepSeek。' };
  const headers: Record<string, string> = {'Content-Type': 'application/json'};
  if (credential.value) {
    headers['x-deepseek-api-key'] = credential.value;
    headers['x-whiteboard-key-owner'] = credential.owner;
  }
  try {
    const res = await request('/api/whiteboard/chat', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers, signal, body: JSON.stringify({ messages }),
    });
    if (!res.ok) {
      // Never echo the upstream error body, request headers or credential.
      const errors: Record<number, string> = {
        401: '请检查登录状态或个人 DeepSeek Key。',
        403: '平台额度仅限付费会员；也可在白板 AI 助手里设置自己的 DeepSeek Key。',
        409: '登录账号已切换，请刷新白板后重试。',
        429: '请求过于频繁，请稍后再试。',
        503: '平台 DeepSeek 暂不可用；可在白板 AI 助手中设置个人 Key。',
      };
      return { ok: false, error: errors[res.status] || 'DeepSeek 请求未完成，请稍后重试。' };
    }
    const json: unknown = await res.json();
    if (!object(json) || json.success !== true || !bounded(json.message, 100_000))
      return { ok: false, error: 'DeepSeek 没有返回可用的回答。' };
    return { ok: true, message: json.message.trim().slice(0, 16_000) };
  } catch {
    return { ok: false, error: 'DeepSeek 连接中断或超时，请重试。' };
  }
}
