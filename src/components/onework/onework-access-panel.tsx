'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  type OneWorkDevice,
  type OneWorkOAuthConnection,
  useOneWorkAccess,
} from '@/hooks/use-onework-access';
import { workbuddyConnectPrompt } from '@/config/workbuddy-connect';
import { LocaleLink, getLocalePathname } from '@/i18n/navigation';
import { Routes } from '@/routes';
import {
  ArrowRightIcon,
  BotIcon,
  BoxesIcon,
  Code2Icon,
  CopyIcon,
  RefreshCwIcon,
  SparklesIcon,
  Trash2Icon,
} from 'lucide-react';
import { useLocale } from 'next-intl';
import { useState } from 'react';

const ONEWORK_MCP_URL = 'https://www.dlgzz.com/mcp';

type ClientKey = 'workbuddy' | 'doubao' | 'codex' | 'other';

const CLIENT_OPTIONS = [
  {
    key: 'workbuddy',
    title: 'WorkBuddy',
    icon: BotIcon,
    setup:
      '把提示词发给电脑上的 WorkBuddy。它会复用已有连接，并尝试添加跨项目生效的个人调用规则。可先展开查看。',
    authorize:
      '已有有效授权请跳过。否则在「专家·技能·连接器」里点击「连接」或「认证」，在浏览器中本人确认账号和权限。',
  },
  {
    key: 'doubao',
    title: '豆包',
    icon: SparklesIcon,
    setup: '在支持自定义 MCP 的豆包或火山方舟中，按提示添加远程服务。',
    authorize: '保存后点击「连接」或「登录」，在浏览器中确认账号和权限。',
  },
  {
    key: 'codex',
    title: 'Codex',
    icon: BoxesIcon,
    setup: '把提示词发给本机 Codex，按提示配置独立工作者 MCP。',
    authorize: '在 www.dlgzz.com 核对本人账号和权限后授权。若提示回调未注册，请停止并重新发起动态注册，不要手改回调地址。',
  },
  {
    key: 'other',
    title: '其他智能体',
    icon: Code2Icon,
    setup:
      '在智能体的 MCP 设置中添加下方配置。需要支持远程 HTTP MCP 和 OAuth 网页授权。',
    authorize: '保存配置后，在智能体中发起连接，再到浏览器里核对账号并授权。',
  },
] as const;

const CLIENT_PROMPTS: Record<ClientKey, string> = {
  workbuddy: workbuddyConnectPrompt,
  doubao: `请在当前豆包或火山方舟的自定义 MCP 中添加 OneWorkOS：

名称：one-worker-os
类型：远程 HTTP MCP
地址：${ONEWORK_MCP_URL}

保存后点击连接或登录，浏览器打开 OAuth 页面后由我本人确认授权。`,
  codex: `请在本机 Codex 接入独立工作者 MCP：保留已有配置，若同名地址不符先停下询问，未配置才执行 codex mcp add one-worker-os --url ${ONEWORK_MCP_URL}；如尚未授权且未自动启动登录，执行 codex mcp login --oauth-client-registration dcr one-worker-os，由我本人在 www.dlgzz.com 确认授权，不要读取或输出凭据，失败请停止并报告脱敏错误；连接后如需新会话请提醒我，再通过此 MCP 调用 onework_design（operation=D02）（format 为 palette，D02 只用配色），返回实际三色和文章链接，不用网页代替。`,
  other: JSON.stringify(
    {
      mcpServers: {
        'one-worker-os': {
          type: 'http',
          url: ONEWORK_MCP_URL,
        },
      },
    },
    null,
    2
  ),
};

const TEST_PROMPT =
  '请用 one-worker-os 查找「WorkBuddy 自动化」，给我文章和白板链接，不要用网页搜索代替。';

function formatDateTime(value: string | null | undefined) {
  if (!value) return '尚未使用';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知';
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function oauthScopeName(scope: string) {
  if (scope === 'onework:resolve') return '能力调度';
  if (scope === 'onework:knowledge') return '知识检索';
  if (scope === 'onework:analytics') return '数据分析';
  if (scope === 'onework:account') return '账号权益';
  return scope;
}

function oauthClientName(connection: OneWorkOAuthConnection) {
  if (connection.identity === 'current') {
    return 'WorkBuddy · one-worker-os';
  }
  if (connection.identity === 'legacy') return 'WorkBuddy · 旧版连接';
  return connection.clientName || 'one-worker-os 客户端';
}

export function OneWorkAccessPanel({
  initialClient,
}: { initialClient?: string }) {
  const locale = useLocale();
  const {
    userId,
    access,
    loading,
    error: loadError,
    refresh: loadAccess,
    hasAccess,
    total,
  } = useOneWorkAccess();
  const [selectedClient, setSelectedClient] = useState<ClientKey>(
    CLIENT_OPTIONS.find((item) => item.key === initialClient)?.key ??
      'workbuddy'
  );
  const client =
    CLIENT_OPTIONS.find((item) => item.key === selectedClient) ??
    CLIENT_OPTIONS[0];
  const callbackUrl = getLocalePathname({
    locale,
    href: Routes.OneWork + '?client=' + client.key,
  });
  const oauthConnections = access?.oauthConnections ?? [];
  const [revokingDeviceId, setRevokingDeviceId] = useState('');
  const [revokingClientId, setRevokingClientId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [copying, setCopying] = useState('');
  const [receipt, setReceipt] = useState({ value: '', text: '', failed: false });
  const feedback = (value: string) => receipt.value === value && receipt.text ? (
    <p role={receipt.failed ? 'alert' : 'status'} className="basis-full text-sm text-[#0066cc] dark:text-blue-300">
      {receipt.text}
    </p>
  ) : null;
  async function copyText(value: string, successMessage: string) {
    if (copying || !value) return;
    setCopying(value);
    setReceipt({value: '', text: '', failed: false});
    setError('');
    setMessage('');
    try {
      await navigator.clipboard.writeText(value);
      setReceipt({value, text: successMessage, failed: false});
    } catch {
      setReceipt({value, text: '浏览器没有允许复制，请允许剪贴板权限后重试。', failed: true});
    } finally {
      setCopying('');
    }
  }

  async function revokeOAuthConnection(connection: OneWorkOAuthConnection) {
    const displayName = oauthClientName(connection);
    if (
      !window.confirm(
        `确定断开「${displayName}」吗？断开后，需要重新进行网页授权才能继续使用 one-worker-os；网站登录和会员权益不受影响。`
      )
    ) {
      return;
    }

    setRevokingClientId(connection.clientId);
    setError('');
    setMessage('');
    try {
      const response = await fetch(
        `/api/onework/oauth/connections/${encodeURIComponent(connection.clientId)}`,
        { method: 'DELETE' }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || '断开连接失败');
      }
      setMessage(`已断开：${displayName}`);
      await loadAccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '断开连接失败');
    } finally {
      setRevokingClientId('');
    }
  }

  async function revokeDevice(device: OneWorkDevice) {
    const displayName = device.deviceName || device.platform || '未命名设备';
    if (!window.confirm(`确定撤销旧版设备「${displayName}」吗？`)) return;

    setRevokingDeviceId(device.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch(
        `/api/onework/devices/${encodeURIComponent(device.id)}`,
        { method: 'DELETE' }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || '撤销设备失败');
      }
      setMessage(`已撤销旧版设备：${displayName}`);
      await loadAccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '撤销设备失败');
    } finally {
      setRevokingDeviceId('');
    }
  }

  const other = selectedClient === 'other';
  const testPrompt = selectedClient === 'codex'
    ? '请用独立工作者 MCP 查询 D02 只用配色，返回三色和文章链接，不要用网页搜索代替。'
    : selectedClient === 'workbuddy' ? 'D04' : TEST_PROMPT;
  const copyLabel = other ? '复制配置' : '复制接入提示词';
  return (
    <div className="space-y-6">
      <fieldset
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        aria-label="选择智能体"
        disabled={!!copying}
      >
        {CLIENT_OPTIONS.map(({ key, title, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={selectedClient === key}
            onClick={() => {
              setSelectedClient(key);
              setReceipt({value: '', text: '', failed: false});
              setMessage('');
              setError('');
            }}
            className="flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-card px-2 text-sm font-semibold transition-colors hover:border-blue-400 focus-visible:outline-blue-600 aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:text-blue-700 aria-pressed:ring-1 aria-pressed:ring-blue-600 sm:text-base dark:aria-pressed:bg-blue-950 dark:aria-pressed:text-blue-200"
          >
            <Icon className="size-5 shrink-0" />
            {title}
          </button>
        ))}
      </fieldset>
      {(message || error) && (
        <p
          role={error ? 'alert' : 'status'}
          className={
            error ? 'text-sm text-destructive' : 'text-sm text-[#0066cc] dark:text-blue-300'
          }
        >
          {error || message}
        </p>
      )}
      {userId && !!oauthConnections.length && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">已授权的智能体</h2>
            <Button
              size="sm"
              variant="ghost"
              disabled={loading}
              onClick={() => void loadAccess()}
            >
              <RefreshCwIcon />
              刷新
            </Button>
          </div>
          {oauthConnections.map((connection) => (
            <div
              key={connection.clientId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
            >
              <div className="min-w-0 break-words">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{oauthClientName(connection)}</p>
                  <Badge
                    variant={
                      connection.identity === 'current'
                        ? 'default'
                        : 'secondary'
                    }
                  >
                    {connection.identity === 'legacy'
                      ? '旧版授权，请撤销'
                      : '已授权'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {connection.scopes.map(oauthScopeName).join('、')} · 授权于{' '}
                  {formatDateTime(connection.grantedAt)}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void revokeOAuthConnection(connection)}
                disabled={revokingClientId === connection.clientId}
              >
                <Trash2Icon className="size-4" />
                {revokingClientId === connection.clientId
                  ? '断开中…'
                  : '断开连接'}
              </Button>
            </div>
          ))}
        </section>
      )}

      <section
        key={client.key}
        aria-label={client.title + ' 接入步骤'}
        className="rounded-2xl border bg-card px-5 shadow-sm sm:px-8"
      >
        <ol className="divide-y">
          <li className="flex items-start gap-4 py-6">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
              1
            </span>
            <div className="min-w-0 flex-1 space-y-3">
              <h2 className="text-lg font-semibold">
                {other
                  ? '添加远程配置'
                  : client.key === 'doubao'
                    ? '在豆包中添加 OneWorkOS'
                    : '在 ' + client.title + ' 中添加 OneWorkOS'}
              </h2>
              <p className="text-sm leading-6 text-muted-foreground">
                {client.setup}
              </p>
              {!access && loading ? (
                <output className="text-sm">正在检查账号…</output>
              ) : !userId ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button className="rounded-lg" asChild>
                    <LocaleLink
                      href={{ pathname: Routes.Login, query: { callbackUrl } }}
                    >
                      {other ? '登录后查看配置' : '登录后获取提示词'}{' '}
                      <ArrowRightIcon />
                    </LocaleLink>
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    连接需要有效会员或可用次数包。
                  </span>
                </div>
              ) : loadError ? (
                <div role="alert" className="text-sm">
                  {loadError}
                  <Button variant="link" onClick={() => void loadAccess()}>
                    重试
                  </Button>
                </div>
              ) : !hasAccess ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Button asChild>
                    <LocaleLink href={Routes.SettingsOneWork}>
                      开通或兑换会员 <ArrowRightIcon />
                    </LocaleLink>
                  </Button>
                  {access?.entitlements.length
                    ? '当前权益已失效。'
                    : '需要有效会员或可用次数包。'}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start gap-3">
                    <Button
                      type="button"
                      disabled={!!copying}
                      aria-busy={copying === CLIENT_PROMPTS[client.key]}
                      onClick={() =>
                        void copyText(
                          CLIENT_PROMPTS[client.key],
                          other
                            ? '配置已复制。'
                            : client.title + ' 接入提示词已复制。'
                        )
                      }
                    >
                      <CopyIcon />
                      {copying === CLIENT_PROMPTS[client.key] ? '正在复制…' : copyLabel}
                    </Button>
                    {feedback(CLIENT_PROMPTS[client.key])}
                    <details className="min-w-0 flex-auto basis-52 text-sm">
                      <summary className="cursor-pointer leading-9 text-muted-foreground">
                        查看{other ? '配置' : '提示词'}
                      </summary>
                      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs leading-6">
                        {CLIENT_PROMPTS[client.key]}
                      </pre>
                    </details>
                  </div>
                  {total === 0 && (
                    <p className="text-sm text-muted-foreground">
                      本期知识检索次数已用完。
                      <LocaleLink
                        className="text-primary"
                        href={Routes.SettingsOneWork}
                      >
                        查看用量
                      </LocaleLink>
                    </p>
                  )}
                </>
              )}
            </div>
          </li>
          <li className="flex items-start gap-4 py-6">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
              2
            </span>
            <div>
              <h2 className="text-lg font-semibold">确认网页授权</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {client.authorize}
              </p>
            </div>
          </li>
          <li className="flex items-start gap-4 py-6">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
              3
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">
                {client.key === 'workbuddy' ? '新开对话，只发送下面的编号' : '回到智能体，试问一句'}
              </h2>
              {client.key === 'workbuddy' && (
                <p className="mt-2 break-words text-sm text-muted-foreground">
                  查看工具记录：应先调用 onework_resolve_capability，匹配小招，不自动安装。
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 p-4">
                <p className="min-w-0 flex-1 basis-64 text-sm leading-6">
                  {testPrompt}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!copying}
                  aria-busy={copying === testPrompt}
                  onClick={() => void copyText(testPrompt, '测试问题已复制。')}
                >
                  <CopyIcon />
                  {copying === testPrompt ? '正在复制…' : '复制问题'}
                </Button>
                {feedback(testPrompt)}
              </div>
              {userId && !oauthConnections.length && access && hasAccess && (
                <Button
                  className="mt-2 px-0"
                  variant="link"
                  disabled={loading}
                  onClick={() => void loadAccess()}
                >
                  <RefreshCwIcon />
                  刷新连接状态
                </Button>
              )}
            </div>
          </li>
        </ol>
      </section>
      {!!access?.devices?.length && (
        <details className="rounded-xl border bg-muted/15 p-4 text-sm">
          <summary className="cursor-pointer font-medium">
            管理旧版安装设备（{access.devices.length}）
          </summary>
          <p className="mt-2 text-muted-foreground">
            这些记录来自旧版 Key
            安装方式。现在使用客户端网页授权，不再绑定电脑。
          </p>
          <div className="mt-4 space-y-2">
            {access.devices.map((device) => (
              <div
                key={device.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3"
              >
                <div>
                  <p className="font-medium">
                    {device.deviceName || '未命名设备'}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {device.platform || '未知系统'} · 最近使用{' '}
                    {formatDateTime(device.lastSeenAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      device.status === 'active' ? 'secondary' : 'outline'
                    }
                  >
                    {device.status === 'active' ? '旧版有效' : '已撤销'}
                  </Badge>
                  {device.status === 'active' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void revokeDevice(device)}
                      disabled={revokingDeviceId === device.id}
                    >
                      <Trash2Icon className="size-4" />
                      {revokingDeviceId === device.id ? '撤销中…' : '撤销'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}

      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">
          连接遇到问题？
        </summary>
        <div className="mt-3 space-y-2 leading-6">
          <p>
            确认智能体支持远程 HTTP MCP 和网页授权。无需下载 ZIP 或发送 API
            Key。
          </p>
          <p>
            换电脑无需重新购买，在新电脑上使用原账号重新授权即可。不同智能体可以分别授权、单独断开；同一客户端重新授权会更新它原来的连接。
          </p>
          <p>
            验证时，在工具调用记录里查看是否运行了
            {client.key === 'workbuddy' ? 'onework_resolve_capability' : 'onework_find_topic'}。只看到回答，不能证明连接成功。
          </p>
          {client.key === 'workbuddy' && (
            <LocaleLink
              className="inline-block text-primary hover:underline"
              href="/docs/workbuddy-connection"
            >
              查看 WorkBuddy 详细教程 →
            </LocaleLink>
          )}
        </div>
      </details>
    </div>
  );
}
