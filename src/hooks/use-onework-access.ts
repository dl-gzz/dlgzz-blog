'use client';

import { authClient } from '@/lib/auth-client';
import { useCallback, useEffect, useRef, useState } from 'react';

type Entitlement = {
  knowledgePackId: string;
  status: string;
  monthlyQuota: number;
  expiresAt: string | null;
};

export type OneWorkDevice = {
  id: string;
  deviceName: string;
  platform: string;
  status: string;
  lastSeenAt: string | null;
  createdAt: string;
};

export type OneWorkOAuthConnection = {
  clientId: string;
  clientName: string;
  identity: 'current' | 'legacy' | 'other';
  scopes: string[];
  grantedAt: string;
};

type AccessData = {
  entitlements: Entitlement[];
  devices: OneWorkDevice[];
  oauthConnections: OneWorkOAuthConnection[];
  usage?: {
    usedThisMonth?: number;
    used?: number;
    limit?: number;
    monthlyQuota?: number;
    remaining?: number;
    monthlyRemaining?: number;
    creditBalance?: number;
    totalRemaining?: number;
  };
};

export function entitlementIsActive(item: Entitlement, now: number) {
  if (item.status !== 'active') return false;
  if (!item.expiresAt) return true;
  const expiresAt = new Date(item.expiresAt).getTime();
  return !Number.isNaN(expiresAt) && expiresAt > now;
}

export function entitlementStatus(item: Entitlement, now: number) {
  if (item.status === 'active' && entitlementIsActive(item, now)) return '有效';
  if (item.status === 'revoked') return '已撤销';
  return '已过期';
}

export function useOneWorkAccess() {
  const { data: session, isPending } = authClient.useSession();
  const userId = session?.user?.id;
  const [result, setResult] = useState<{
    userId: string;
    data?: AccessData;
    error?: string;
  }>();
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const pending = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const response = await fetch('/api/onework/entitlements', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.entitlements)) {
        throw new Error();
      }
      if (!controller.signal.aborted) {
        setNow(Date.now());
        setResult({ userId, data });
      }
    } catch {
      if (!controller.signal.aborted)
        setResult({ userId, error: '暂时无法读取账号信息，请刷新重试。' });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setResult(undefined);
    if (!userId) {
      setLoading(false);
      return;
    }
    void refresh();
    const resume = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    window.addEventListener('membership-updated', refresh);
    window.addEventListener('focus', resume);
    return () => {
      pending.current?.abort();
      window.clearInterval(timer);
      window.removeEventListener('membership-updated', refresh);
      window.removeEventListener('focus', resume);
    };
  }, [userId, refresh]);

  const current = userId && result?.userId === userId ? result : undefined;
  const access = current?.data;
  const active =
    access?.entitlements.filter((item) => entitlementIsActive(item, now)) ?? [];
  const usage = access?.usage;
  const limit =
    usage?.limit ??
    usage?.monthlyQuota ??
    Math.max(0, ...active.map((item) => item.monthlyQuota));
  const used = usage?.usedThisMonth ?? usage?.used;
  const remaining =
    usage?.monthlyRemaining ??
    usage?.remaining ??
    (used == null ? null : Math.max(0, limit - used));
  const credits = usage?.creditBalance ?? 0;
  const total =
    usage?.totalRemaining ?? (remaining == null ? null : remaining + credits);

  return {
    userId,
    access,
    now,
    error: current?.error,
    refresh,
    loading: isPending || (!!userId && (!current || loading)),
    hasAccess: active.length > 0 || credits > 0,
    limit,
    used,
    remaining,
    credits,
    total,
  };
}
