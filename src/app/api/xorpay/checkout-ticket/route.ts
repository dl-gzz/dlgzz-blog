import { getDb } from '@/db';
import { payment } from '@/db/schema';
import {
  bodyErrorResponse,
  readBoundedJson,
  requireSameOrigin,
  requireSession,
} from '@/lib/api-security';
import { readCheckoutTicket } from '@/lib/checkout-ticket';
import { requireRequestBudget } from '@/lib/request-rate-limit';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';

const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  const blocked = requireSameOrigin(request);
  if (blocked) return blocked;
  const access = await requireSession('请登录后查看支付订单');
  if ('response' in access) return access.response;
  const userId = access.session.user.id;
  const limited = requireRequestBudget('xorpay-checkout-ticket', userId, 20);
  if (limited) return limited;
  try {
    const body = (await readBoundedJson(request, 18_000)) as {
      orderId?: unknown;
      ticket?: unknown;
    } | null;
    const { orderId, ticket } = body ?? {};
    if (
      typeof orderId !== 'string' ||
      orderId.length > 256 ||
      typeof ticket !== 'string'
    ) {
      return NextResponse.json(
        { error: '支付凭证无效，请返回会员方案重新下单' },
        { status: 400, headers }
      );
    }
    const data = readCheckoutTicket(ticket, userId, orderId);
    if (!data)
      return NextResponse.json(
        { error: '支付凭证无效或已过期' },
        { status: 404, headers }
      );
    const db = await getDb();
    const [order] = await db
      .select({ status: payment.status })
      .from(payment)
      .where(
        and(eq(payment.userId, userId), eq(payment.subscriptionId, orderId))
      )
      .limit(1);
    if (order?.status !== 'processing') {
      return NextResponse.json(
        { error: '订单已结束或不可支付，请勿重复付款' },
        { status: 409, headers }
      );
    }
    return NextResponse.json(data, { headers });
  } catch (error) {
    return (
      bodyErrorResponse(error) ||
      NextResponse.json({ error: '无法加载支付凭证' }, { status: 503, headers })
    );
  }
}
