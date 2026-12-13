'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Mail, MessagesSquare } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';

type Status = {
  enabled: boolean;
  linked: boolean;
  canBind?: boolean;
  qrPath: string | null;
  deviceOnly?: boolean;
  boundOnly?: boolean;
  trusted?: boolean;
};

function useWechatStatus() {
  // Undefined while loading; null falls back to email without switching a
  // partially completed email form back to WeChat when a slow request arrives.
  const [status, setStatus] = useState<Status | null>();
  useEffect(() => {
    const cancel = new AbortController();
    const timer = window.setTimeout(() => {
      cancel.abort();
      setStatus(null);
    }, 4000);
    fetch('/api/auth/wechat/status', {
      cache: 'no-store',
      signal: cancel.signal,
    })
      .then(async (response) => {
        const data: Status | null = response.ok ? await response.json() : null;
        if (!cancel.signal.aborted) setStatus(data?.enabled ? data : null);
      })
      .catch(() => {
        if (!cancel.signal.aborted) setStatus(null);
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      cancel.abort();
    };
  }, []);
  return status;
}

type Mode =
  | { bind: true; onBound: () => void }
  | { bind: false; callbackUrl: string; useEmail: () => void };

function WechatLoginGuide({ qrPath }: { qrPath: string | null }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-3 rounded-xl bg-muted/60 p-2.5 @min-[326px]:flex-row">
        {!imageFailed && (
          <Image
            src={qrPath ?? '/images/qr-wechat-official.jpg'}
            alt="独立工作者公众号关注二维码"
            width={129}
            height={129}
            unoptimized
            loading="eager"
            onError={() => setImageFailed(true)}
            className="size-[129px] shrink-0 rounded-lg bg-white ring-1 ring-black/5"
          />
        )}
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-5 marker:font-semibold marker:text-primary">
          <li>
            微信{!imageFailed && '扫码或'}搜索公众号
            <strong className="whitespace-nowrap font-semibold">
              「独立工作者」
            </strong>
            并关注
          </li>
          <li>
            在对话框发送
            <strong className="whitespace-nowrap text-primary">「登录」</strong>
          </li>
          <li>回到本页输入验证码</li>
        </ol>
      </div>
    </div>
  );
}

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
      {!mode.bind ? (
        <WechatLoginGuide qrPath={status.qrPath} />
      ) : (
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
      )}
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
        <Label htmlFor={id} className="justify-between">
          公众号{keyword}验证码
          {!mode.bind && (
            <span className="text-xs font-normal text-muted-foreground">
              5 分钟内有效
            </span>
          )}
        </Label>
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="[0-9]{10}"
          placeholder={
            mode.bind ? '输入 10 位数字' : '请输入公众号回复的 10 位验证码'
          }
          disabled={pending}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, '').slice(0, 10));
            setConfirmNew(false);
            setError('');
          }}
        />
      </div>
      {!mode.bind && (confirmNew || status.boundOnly || status.deviceOnly) && (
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
              : '已有账号？请先'}
          <button
            type="button"
            className="text-primary underline underline-offset-4"
            onClick={mode.useEmail}
            disabled={pending}
          >
            用邮箱登录
          </button>
          {confirmNew
            ? '，继续使用原账号的会员权益。'
            : '，再到「设置 → 安全」完成设置。'}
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
  const [wechat, setWechat] = useState(true);
  if (status === undefined)
    return (
      <output className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        正在加载登录方式…
      </output>
    );
  if (!status) return children;
  return (
    <>
      <div className="grid grid-cols-2 rounded-lg bg-muted p-1">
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
          微信验证码
        </Button>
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
  if (!status || bound) return null;
  const confirmDevice = status.linked && status.deviceOnly && !status.trusted;
  if (!confirmDevice && (status.linked || !status.canBind)) return null;
  return (
    <Card className="w-full max-w-lg md:max-w-xl">
      <CardHeader>
        <CardTitle className="text-lg">
          {confirmDevice ? '确认本浏览器' : '绑定微信'}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {confirmDevice
            ? '用已绑定的微信确认本浏览器。'
            : '绑定后可用公众号验证码登录当前账号。'}
          邮箱登录和会员权益不变。
          {status.deviceOnly &&
            '请仅在私人设备操作，本浏览器确认有效期为 7 天。'}
        </p>
        <WechatCodeForm
          status={status}
          bind
          onBound={() => {
            setBound(true);
            toast.success(
              confirmDevice
                ? '已确认本浏览器。'
                : '微信绑定成功，原会员权益不变。'
            );
          }}
        />
      </CardContent>
    </Card>
  );
}
