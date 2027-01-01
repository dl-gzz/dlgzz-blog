'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LocaleLink } from '@/i18n/navigation';
import { authClient } from '@/lib/auth-client';
import {
  CopyIcon,
  KeyRoundIcon,
  Loader2Icon,
  RefreshCwIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const REFRESH_INTERVAL_MS = 30_000;

type MembershipStatus = {
  isMember: boolean;
  level: string | null;
  source: string | null;
  startsAt: string | null;
  expiresAt: string | null;
};

function formatDate(value: string | null) {
  if (!value) return '长期有效';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知';
  return (
    new Intl.DateTimeFormat('zh-CN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Shanghai',
    }).format(date) + '（北京时间）'
  );
}

export function MembershipPanel({
  hideGuest = false,
}: { hideGuest?: boolean }) {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return null;
  if (session?.user?.id) return <MemberDetails key={session.user.id} />;
  if (hideGuest) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>统一会员</CardTitle>
        <CardDescription>
          公开文章无需会员。你可以在网站购买会员，或登录后兑换已有会员码并关联小程序。
        </CardDescription>
      </CardHeader>
      <CardContent className="flex gap-4">
        <a
          className="underline"
          href="/auth/login?callbackUrl=%2Fsettings%2Fonework"
        >
          登录
        </a>
        <a
          className="underline"
          href="/auth/register?callbackUrl=%2Fsettings%2Fonework"
        >
          注册账号
        </a>
      </CardContent>
    </Card>
  );
}

function MemberDetails() {
  const [status, setStatus] = useState<MembershipStatus | null>(null);
  const currentStatus = useRef<MembershipStatus | null>(null);
  const pendingRead = useRef<AbortController | null>(null);
  const [statusError, setStatusError] = useState('');
  const [code, setCode] = useState('');
  const [bindCode, setBindCode] = useState('');
  const [bindExpiresAt, setBindExpiresAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bindBusy, setBindBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const applyStatus = useCallback(
    (next: MembershipStatus, redeemed = false) => {
      const previous = currentStatus.current;
      currentStatus.current = next;
      setStatus(next);
      setStatusError('');
      if (
        redeemed ||
        (previous &&
          (previous.isMember !== next.isMember ||
            previous.expiresAt !== next.expiresAt ||
            previous.level !== next.level))
      ) {
        window.dispatchEvent(new Event('membership-updated'));
      }
    },
    []
  );

  const loadStatus = useCallback(
    async (silent = false) => {
      if (pendingRead.current) return;
      const controller = new AbortController();
      pendingRead.current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      if (!silent) setLoading(true);
      try {
        const response = await fetch('/api/membership/me', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (pendingRead.current !== controller) return;
        if (response.status === 401) {
          currentStatus.current = null;
          setStatus(null);
        }
        if (!response.ok || !data.success)
          throw new Error(data.error || '读取会员状态失败');
        applyStatus(data);
      } catch (reason) {
        if (pendingRead.current !== controller) return;
        setStatusError(
          controller.signal.aborted
            ? '查询会员状态超时，请重试'
            : reason instanceof Error
              ? reason.message
              : '读取会员状态失败'
        );
      } finally {
        window.clearTimeout(timeout);
        if (pendingRead.current === controller) {
          pendingRead.current = null;
          setLoading(false);
        }
      }
    },
    [applyStatus]
  );

  useEffect(() => {
    void loadStatus();
    // A tab switch can fire both visibilitychange and focus.
    let resumeTimer: number | undefined;
    const refresh = () => {
      if (!document.hidden) void loadStatus(true);
    };
    const resume = () => {
      window.clearTimeout(resumeTimer);
      if (!document.hidden) resumeTimer = window.setTimeout(refresh, 100);
    };
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(resumeTimer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      pendingRead.current?.abort();
      pendingRead.current = null;
    };
  }, [loadStatus]);

  async function redeem() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/membership/redeem', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success)
        throw new Error(data.error || '兑换失败');
      // A read started before redemption must not replace the new expiry.
      pendingRead.current?.abort();
      pendingRead.current = null;
      setLoading(false);
      applyStatus(data, true);
      setCode('');
      setMessage(data.notice || '兑换成功。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '兑换失败');
    } finally {
      setBusy(false);
    }
  }

  async function createBindCode() {
    setBindBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/mp/bind/code', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success)
        throw new Error(data.error || '生成绑定码失败');
      setBindCode(data.code);
      setBindExpiresAt(data.expiresAt);
      setMessage('请在小程序“我的”页面登录后，输入这个绑定码。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '生成绑定码失败');
    } finally {
      setBindBusy(false);
    }
  }

  const [copyingCode, setCopyingCode] = useState(false);
  async function copyBindCode() {
    if (!bindCode || copyingCode) return;
    setCopyingCode(true);
    setMessage('');
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(bindCode);
      setMessage('绑定码已复制。');
    } catch {
      setMessage('复制失败，请重试或手动复制绑定码。');
    } finally {
      setCopyingCode(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>会员状态</CardTitle>
          <div className="flex items-center gap-4 text-sm">
            <LocaleLink className="hover:underline" href="/settings/billing">
              支付记录
            </LocaleLink>
            <Button asChild>
              <LocaleLink href="/pricing?interval=year">
                {status?.isMember ? '查看续费方案' : '开通会员'}
              </LocaleLink>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-lg border bg-muted/30 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">当前状态</span>
            <span
              className={
                status?.isMember
                  ? 'font-semibold text-emerald-600'
                  : 'font-semibold'
              }
            >
              {loading
                ? '读取中…'
                : !status
                  ? '状态暂未取得，请重试'
                  : status.isMember
                    ? '会员有效'
                    : '普通用户'}
            </span>
          </div>
          {status?.isMember && (
            <p className="mt-2 text-sm text-muted-foreground">
              有效期至：{formatDate(status.expiresAt)}
              {status.source ? ` · 来源：${status.source}` : ''}
            </p>
          )}
          {statusError && (
            <output className="mt-2 block text-sm text-destructive">
              {status ? '暂时无法刷新，当前显示上次查询结果。' : statusError}
            </output>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <KeyRoundIcon className="size-4" />
            输入会员兑换码
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="会员码（兼容 MEM- / OWOS-）"
              aria-label="会员兑换码"
              autoComplete="off"
            />
            <Button
              onClick={() => void redeem()}
              disabled={busy || !code.trim()}
            >
              {busy && <Loader2Icon className="animate-spin" />}
              {busy ? '兑换中…' : '立即兑换'}
            </Button>
          </div>
        </div>

        <details className="space-y-3 rounded-lg border border-dashed p-4">
          <summary className="cursor-pointer text-sm font-medium">
            绑定微信小程序
          </summary>
          <p className="text-sm leading-6 text-muted-foreground">
            在小程序“我的”页面完成微信登录，再用网站邮箱和密码关联账号即可同步会员身份。也可使用下方绑定码作为备用方式。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void createBindCode()}
              disabled={bindBusy}
            >
              {bindBusy && <Loader2Icon className="animate-spin" />}
              {bindBusy ? '生成中…' : '生成小程序绑定码'}
            </Button>
            {bindCode && (
              <Button variant="secondary" aria-busy={copyingCode} disabled={copyingCode} onClick={() => void copyBindCode()}>
                <CopyIcon />
                复制绑定码
              </Button>
            )}
          </div>
          {bindCode && (
            <div className="rounded-lg bg-muted p-3">
              <code className="text-lg font-semibold tracking-[0.25em]">
                {bindCode}
              </code>
              <p className="mt-1 text-xs text-muted-foreground">
                有效至：{formatDate(bindExpiresAt)}（约 10 分钟）
              </p>
            </div>
          )}
        </details>

        {message && (
          <output className="block text-sm text-emerald-600">{message}</output>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          variant="outline"
          disabled={loading}
          onClick={() => void loadStatus()}
        >
          刷新会员状态
        </Button>
      </CardContent>
    </Card>
  );
}
