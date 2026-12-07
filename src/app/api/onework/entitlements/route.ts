import { getDb } from '@/db';
import { requireSession } from '@/lib/api-security';
import { listOneWorkAccess } from '@/lib/onework-access';
import { ALL_PACKS_GRANT } from '@/lib/onework-constants';
import { getActiveOneWorkOrderPeriods } from '@/lib/onework-membership-orders';
import { listOneWorkOAuthConnections } from '@/lib/onework-oauth';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const auth = await requireSession();
  if ('response' in auth) return auth.response;

  try {
    const includeBilling =
      new URL(request.url).searchParams.get('billing') === '1';
    const userId = auth.session.user.id;
    const [access, oauthConnections, billing] = await Promise.all([
      listOneWorkAccess(auth.session.user.id),
      listOneWorkOAuthConnections(auth.session.user.id),
      includeBilling
        ? getDb().then((db) => getActiveOneWorkOrderPeriods(db, userId))
        : null,
    ]);
    return NextResponse.json({
      success: true,
      ...access,
      oauthConnections,
      ...(billing
        ? {
            membershipBilling: {
              hasActiveSubscription: Boolean(
                billing.monthlyUntil || billing.annualUntil
              ),
              canRenewAnnual: Boolean(
                billing.monthlyUntil &&
                  !billing.annualUntil &&
                  !access.entitlements.some(
                    (entry) =>
                      entry.knowledgePackId === ALL_PACKS_GRANT &&
                      entry.status === 'active' &&
                      entry.expiresAt === null
                  )
              ),
            },
          }
        : {}),
    });
  } catch (error) {
    console.error('[onework/entitlements]', error);
    return NextResponse.json(
      {
        success: false,
        code: 'ACCESS_SERVICE_UNAVAILABLE',
        error: '权益信息暂时无法读取，请稍后重试',
      },
      { status: 503 }
    );
  }
}
