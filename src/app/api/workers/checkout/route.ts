import { requireSession } from '@/lib/api-security';
import { NextResponse } from 'next/server';

export async function POST() {
  const auth = await requireSession('请先登录后再雇佣数字员工');
  if (auth.response) return auth.response;

  // Standalone workers do not yet have a verified provisioning/revocation
  // lifecycle on every provider. Do not initiate a charge without delivery.
  return NextResponse.json(
    {
      success: false,
      code: 'WORKER_CHECKOUT_UNAVAILABLE',
      error: '数字员工单独购买暂未开放，不影响网站会员购买与续费。',
    },
    { status: 503, headers: { 'Cache-Control': 'no-store' } }
  );
}
