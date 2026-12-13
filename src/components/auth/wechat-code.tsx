'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CheckCircle2, Loader2, Mail, MessagesSquare } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useId, useState } from 'react';

type Status = {
  enabled: boolean;
  linked: boolean;
  qrPath: string | null;
  deviceOnly?: boolean;
  boundOnly?: boolean;
  trusted?: boolean;
};

function useWechatStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    const cancel = new AbortController();
    fetch('/api/auth/wechat/status', {
      cache: 'no-store',
      signal: cancel.signal,
    })
      .then(async (response) => {
        if (response.ok) {
          const data: Status = await response.json();
          if (data.enabled && !cancel.signal.aborted) setStatus(data);
        }
      })
      .catch(() => {}); // Keep email available even if the integration is offline.
    return () => cancel.abort();
  }, []);
  return status;
}

type Mode =
  | { bind: true; onBound: () => void }
  | { bind: false; callbackUrl: string; useEmail: () => void };

function WechatCodeForm({ status, ...mode }: { status: Status } & Mode) {
  const id = useId();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [confirmNew, setConfirmNew] = useState(false);
  const keyword = mode.bind ? '绑定' : '登录';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const response = await fetch(
        mode.bind ? '/api/auth/wechat/bind' : '/api/auth/sign-in/wechat-code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode.bind ? { code, password } : { code, confirmNew }
          ),
        }
      );
      const result = await response.json().catch(() => null);
      if (response.ok && result?.needsConfirmation && !mode.bind) {
        setConfirmNew(true);
      } else if (response.ok && result?.success) {
        if (mode.bind) mode.onBound();
        else window.location.assign(mode.callbackUrl);
      } else {
        setConfirmNew(false);
        if (response.status === 429) setError('操作频繁，请稍后再试。');
        else if (response.status === 401 && mode.bind)
          setError('登录已过期，请先重新登录。');
        else if (result?.code === 'OA_VERIFY_EMAIL')
          setError('请先完成原账号的邮箱验证，会员权益不变。');
        else if (result?.code === 'OA_PASSWORD')
          setError('请检查网站账号的登录密码。');
        else if (result?.code === 'OA_UNLINKED')
          setError(
            '这个微信还没有绑定账号。请用邮箱登录后，在「设置 → 安全」绑定微信。'
          );
        else if (result?.code === 'OA_DEVICE')
          setError(
            '请先用邮箱登录，在「设置 → 安全」绑定微信或重新确认本浏览器。'
          );
        else if (result?.code === 'OA_CONFLICT')
          setError('该微信或网站账号已经绑定，不能覆盖。原账号权益不变。');
        else if (result?.code === 'INVALID_OA_CODE')
          setError(
            '验证码有误、已使用或已过期。请发送「' + keyword + '」获取新码。'
          );
        else setError('暂时无法完成操作，请稍后重试。');
      }
    } catch {
      setError('网络连接失败，请稍后重试。');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-3 text-sm leading-relaxed">
        {status.qrPath && (
          <Image
            src={status.qrPath}
            width={108}
            height={108}
            unoptimized
            className="shrink-0 rounded-lg bg-white p-1"
            alt="独立工作者公众号二维码"
          />
        )}
        <div>
          <p>
            {status.qrPath ? '扫码或在微信搜索' : '在微信搜索'}
            公众号「独立工作者」
          </p>
          <p>
            在公众号对话框发送
            <strong className="text-primary">「{keyword}」</strong>
            ，获取验证码。
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            验证码 5 分钟内有效，仅限本人使用。
          </p>
        </div>
      </div>
      {mode.bind && (
        <div className="space-y-2">
          <Label htmlFor={id + '-password'}>当前网站账号密码</Label>
          <Input
            id={id + '-password'}
            type="password"
            autoComplete="current-password"
            required
            disabled={pending}
            placeholder="用于确认是你本人操作"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor={id}>公众号{keyword}验证码</Label>
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="[0-9]{10}"
          placeholder="输入 10 位数字"
          disabled={pending}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, '').slice(0, 10));
            setConfirmNew(false);
            setError('');
          }}
        />
      </div>
      {!mode.bind && (
        <div
          aria-live="polite"
          className="text-sm leading-relaxed text-muted-foreground"
        >
          {confirmNew && (
            <p className="font-medium text-foreground mb-1">
              这个微信还没有关联网站账号。新建账号不会继承已有会员权益。
            </p>
          )}
          {status.boundOnly
            ? '已绑定微信？换电脑也能直接用验证码登录。首次绑定请先'
            : status.deviceOnly
              ? '试用期间仅限已绑定的浏览器。首次使用或更换浏览器，请先'
              : '已有账号还没绑定微信？请先'}
          <button
            type="button"
            className="text-primary underline underline-offset-4"
            onClick={mode.useEmail}
            disabled={pending}
          >
            用邮箱登录
          </button>
          ，再到「设置 → 安全」{status.deviceOnly ? '绑定或确认' : '绑定微信'}
          ，原会员权益不变。
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button
        className="w-full"
        type="submit"
        disabled={pending || code.length !== 10}
      >
        {pending && <Loader2 className="size-4 animate-spin" />}
        {mode.bind
          ? status.linked
            ? '确认本浏览器'
            : '确认绑定'
          : confirmNew
            ? '确认新建账号并登录'
            : '微信登录'}
      </Button>
    </form>
  );
}

export function WechatLoginOption({
  callbackUrl,
  children,
  disabled,
}: { callbackUrl: string; children: React.ReactNode; disabled: boolean }) {
  const status = useWechatStatus();
  const [wechat, setWechat] = useState(false);
  if (!status) return children;
  return (
    <>
      <div className="grid grid-cols-2 rounded-lg bg-muted p-1">
        <Button
          type="button"
          size="sm"
          variant={wechat ? 'ghost' : 'secondary'}
          className={wechat ? '' : 'bg-background shadow-sm'}
          aria-pressed={!wechat}
          disabled={disabled}
          onClick={() => setWechat(false)}
        >
          <Mail className="size-4" />
          邮箱登录
        </Button>
        <Button
          type="button"
          size="sm"
          variant={wechat ? 'secondary' : 'ghost'}
          className={wechat ? 'bg-background shadow-sm' : ''}
          aria-pressed={wechat}
          disabled={disabled}
          onClick={() => setWechat(true)}
        >
          <MessagesSquare className="size-4" />
          公众号验证码
        </Button>
      </div>
      {wechat ? (
        <WechatCodeForm
          status={status}
          bind={false}
          callbackUrl={callbackUrl}
          useEmail={() => setWechat(false)}
        />
      ) : (
        children
      )}
    </>
  );
}

export function WechatBindingCard() {
  const status = useWechatStatus();
  const [bound, setBound] = useState(false);
  if (!status) return null;
  return (
    <Card className="w-full max-w-lg md:max-w-xl">
      <CardHeader>
        <CardTitle className="text-lg">绑定微信</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {bound || (status.linked && (!status.deviceOnly || status.trusted)) ? (
          <p aria-live="polite" className="flex gap-2 text-sm">
            <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />
            {bound ? '绑定成功。' : '已绑定微信。'}
            {status.boundOnly && '换电脑或浏览器也能直接用微信登录。'}
            在公众号发送「登录」即可获取验证码，会员权益和到期时间不变。
            {status.deviceOnly &&
              '本浏览器确认有效期为 7 天，到期后请用邮箱登录并重新确认。'}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {status.linked
                ? '已绑定微信。用同一微信确认本浏览器。'
                : '绑定后可用公众号验证码登录当前账号。'}
              邮箱登录和会员权益不变。
              {status.deviceOnly &&
                '请仅在私人设备操作，本浏览器确认有效期为 7 天。'}
            </p>
            <WechatCodeForm
              status={status}
              bind
              onBound={() => setBound(true)}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
