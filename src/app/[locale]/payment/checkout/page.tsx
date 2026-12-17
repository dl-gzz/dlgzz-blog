'use client';

import { safeLocalRedirect } from '@/lib/safe-redirect';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import QRCode from 'react-qr-code';

export default function CheckoutPage() {
  const params = useSearchParams();
  const router = useRouter();
  const aoid = params.get('aoid');
  const ticket = params.get('ticket');
  const returnUrl = params.get('return_url');
  const [error, setError] = useState('');
  const [paid, setPaid] = useState(false);
  const [checking, setChecking] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [checkout, setCheckout] = useState<{
    orderId: string;
    ticket: string;
    qr: string;
    expiresAt: number;
  } | null>(null);
  const [loadingTicket, setLoadingTicket] = useState(Boolean(aoid && ticket));
  const [payable, setPayable] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const paidRef = useRef(false);

  const checkStatus = useCallback(async () => {
    if (!aoid || inFlight.current || paidRef.current) return;
    inFlight.current = true;
    const request = new AbortController();
    controller.current = request;
    const timeout = setTimeout(() => request.abort(), 10000);
    setChecking(true);
    try {
      const response = await fetch(
        '/api/xorpay/check-status?aoid=' + encodeURIComponent(aoid),
        {
          cache: 'no-store',
          signal: request.signal,
        }
      );
      const data = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok) {
        setPayable(false);
        setAuthRequired(response.status === 401);
        throw new Error(
          response.status === 401
            ? '登录已失效，请重新登录后查看此订单。'
            : data.error || data.message || '查询失败，请重试'
        );
      }
      setError('');
      setAuthRequired(false);
      setPayable(data.status === 'processing');
      if (typeof data.data?.amount === 'number') setAmount(data.data.amount);
      if (data.status === 'completed') {
        paidRef.current = true;
        setPaid(true);
      } else if (['expired', 'canceled'].includes(data.status)) {
        setRemaining(0);
        setError(
          '订单已取消或过期。若已经扣款，请联系客服核对，不要重复付款。'
        );
      }
    } catch (reason) {
      if (!request.signal.aborted || controller.current === request) {
        setError(
          request.signal.aborted
            ? '查询超时，请重试；已付款请勿重复支付。'
            : reason instanceof Error
              ? reason.message
              : '查询失败，请重试'
        );
      }
    } finally {
      clearTimeout(timeout);
      if (controller.current === request) {
        controller.current = null;
        inFlight.current = false;
        setChecking(false);
      }
    }
  }, [aoid]);

  useEffect(() => {
    paidRef.current = false;
    setPayable(false);
    setAmount(null);
    setPaid(false);
    void checkStatus();
    const timer = setInterval(() => void checkStatus(), 3000);
    return () => {
      clearInterval(timer);
      const request = controller.current;
      controller.current = null;
      request?.abort();
      inFlight.current = false;
    };
  }, [checkStatus]);

  useEffect(() => {
    setCheckout(null);
    setRemaining(null);
    setLoadingTicket(Boolean(aoid && ticket));
    if (!aoid || !ticket) return;
    const controller = new AbortController();
    void fetch('/api/xorpay/checkout-ticket', {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: aoid, ticket }),
    })
      .then(async (response) => {
        if (response.status === 401 && !controller.signal.aborted)
          setAuthRequired(true);
        if (!response.ok) return;
        const data = await response.json();
        if (
          !controller.signal.aborted &&
          typeof data.qr === 'string' &&
          Number.isSafeInteger(data.expiresAt)
        ) {
          setCheckout({
            orderId: aoid,
            ticket,
            qr: data.qr,
            expiresAt: data.expiresAt,
          });
        }
      })
      .catch(() => {
        // An unverified response must never produce a payment code.
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingTicket(false);
      });
    return () => controller.abort();
  }, [aoid, ticket]);

  const currentCheckout =
    checkout?.orderId === aoid && checkout?.ticket === ticket ? checkout : null;
  useEffect(() => {
    if (!currentCheckout) return;
    const tick = () =>
      setRemaining(
        Math.max(0, Math.ceil((currentCheckout.expiresAt - Date.now()) / 1000))
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [currentCheckout]);

  useEffect(() => {
    if (!paid || !aoid) return;
    let target = '/payment/success?aoid=' + encodeURIComponent(aoid);
    if (returnUrl) {
      try {
        const url = new URL(returnUrl, window.location.origin);
        if (
          url.origin === window.location.origin &&
          !url.pathname.includes('/payment/')
        ) {
          url.searchParams.set('checkout', 'success');
          url.searchParams.set('session_id', aoid);
          url.searchParams.set('aoid', aoid);
          target = safeLocalRedirect(
            url.pathname + url.search + url.hash,
            target
          );
        }
      } catch {}
    }
    const timer = setTimeout(() => router.push(target), 1200);
    return () => clearTimeout(timer);
  }, [paid, aoid, router, returnUrl]);

  const expired =
    remaining === 0 ||
    (!!currentCheckout && currentCheckout.expiresAt <= Date.now());
  const qr = payable ? currentCheckout?.qr : undefined;
  const checkoutUrl = '/payment/checkout?' + params.toString();
  return (
    <main className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-lg space-y-6 rounded-2xl border bg-background p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">
          {paid ? '支付已确认' : '完成支付'}
        </h1>
        {!aoid ? (
          <p role="alert">缺少订单号，请返回会员方案重新下单。</p>
        ) : (
          <>
            <p className="break-all text-sm text-muted-foreground">
              订单号：{aoid}
            </p>
            {amount !== null && (
              <p className="text-xl font-semibold">
                ¥{(amount / 100).toFixed(2)}
              </p>
            )}
            {paid ? (
              <p role="status">会员权益已发放，正在前往支付结果页…</p>
            ) : (
              <>
                {qr && !expired && !authRequired ? (
                  <>
                    <div className="mx-auto w-fit max-w-full rounded-lg bg-white p-4">
                      <QRCode
                        value={qr}
                        size={224}
                        style={{ maxWidth: '100%', height: 'auto' }}
                      />
                    </div>
                    <p className="text-center">请使用支付宝扫码支付</p>
                    <p className="text-sm text-muted-foreground">
                      手机操作可保存二维码后在支付宝扫一扫中从相册识别。付款后回到本页确认结果。
                    </p>
                  </>
                ) : (
                  !authRequired && (
                    <p role="status">
                      {loadingTicket ||
                      (checking && currentCheckout && !payable)
                        ? '正在核对支付订单…'
                        : expired
                          ? '二维码已过期，请勿继续扫码。'
                          : '二维码不可用，请返回会员方案重新下单。'}
                    </p>
                  )
                )}
                {remaining !== null && !expired && (
                  <p className="text-center text-sm">
                    二维码剩余 {Math.floor(remaining / 60)} 分 {remaining % 60}{' '}
                    秒
                  </p>
                )}
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                {authRequired ? (
                  <a
                    className="block underline"
                    href={
                      '/auth/login?callbackUrl=' +
                      encodeURIComponent(checkoutUrl)
                    }
                  >
                    重新登录并返回订单
                  </a>
                ) : (
                  <button
                    className="w-full rounded-lg bg-primary px-4 py-3 text-primary-foreground disabled:opacity-60"
                    disabled={checking}
                    onClick={() => void checkStatus()}
                  >
                    {checking ? '正在确认支付…' : '我已完成支付 / 重新查询'}
                  </button>
                )}
                <p className="text-sm text-muted-foreground">
                  系统会自动核对支付结果。若已经扣款，请勿重复支付。
                </p>
              </>
            )}
          </>
        )}
        <div className="flex flex-wrap gap-4 text-sm">
          <a className="underline" href="/pricing">
            返回会员方案
          </a>
          <a className="underline" href="/contact">
            联系支持
          </a>
        </div>
      </div>
    </main>
  );
}
