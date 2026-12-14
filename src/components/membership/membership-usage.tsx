'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  entitlementStatus,
  useOneWorkAccess,
} from '@/hooks/use-onework-access';
import { ALL_PACKS_GRANT } from '@/lib/onework-constants';

function formatDate(value: string | null | undefined) {
  if (!value) return '长期有效';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知';
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(date);
}

function packName(packId: string) {
  if (packId === ALL_PACKS_GRANT) return '全部 OneWorkOS 知识库';
  if (packId === 'onework-workbuddy-v1') return 'WorkBuddy 办公助手';
  if (packId === 'xhs-open-shop-v1') return '小红书开店助手';
  if (packId === 'xhs-operations-v1') return '小红书运营助手';
  return packId;
}

export function MembershipUsage() {
  const {
    userId,
    access,
    loading,
    error,
    refresh,
    now,
    used,
    limit,
    remaining,
    credits,
    total,
  } = useOneWorkAccess();
  if (!userId) return null;
  return (
    <section className="rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">知识检索用量</h2>
        <Button
          variant="ghost"
          size="sm"
          disabled={loading}
          onClick={() => void refresh()}
        >
          刷新用量
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!access && loading && <output>正在读取用量…</output>}
      {access && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['本期已用 / 额度', (used ?? '—') + ' / ' + limit],
              ['本期剩余', remaining],
              ['次数包余额', credits],
              ['总可用次数', total],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {value ?? '—'}
                </dd>
              </div>
            ))}
          </dl>
          {!!access.entitlements.length && (
            <details className="mt-5 border-t pt-4 text-sm">
              <summary className="cursor-pointer">知识库权益明细</summary>
              {access.entitlements.map((item) => (
                <div
                  key={item.knowledgePackId}
                  className="mt-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{packName(item.knowledgePackId)}</span>
                  <span className="text-muted-foreground">
                    {formatDate(item.expiresAt)}{' '}
                    <Badge variant="secondary">
                      {entitlementStatus(item, now)}
                    </Badge>
                  </span>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
