import { getDb } from '@/db';
import { payment } from '@/db/schema';
import { findPlanByPlanId } from '@/lib/price-plan';
import { PaymentTypes, PlanIntervals } from '@/payment/types';
import { and, eq, gt, inArray } from 'drizzle-orm';

type PaymentDb = Pick<Awaited<ReturnType<typeof getDb>>, 'select'>;

// Use only paid OneWorkOS orders for this account. Legacy plan IDs stay
// recognized even if they are no longer available for a new checkout.
export async function getActiveOneWorkOrderPeriods(
  db: PaymentDb,
  userId: string,
  now = new Date()
) {
  const result = {
    monthlyUntil: null as Date | null,
    annualUntil: null as Date | null,
  };
  const priceIds = findPlanByPlanId('pro')?.prices.map(
    (price) => price.priceId
  );
  if (!priceIds?.length) return result;

  const rows = await db
    .select({ interval: payment.interval, periodEnd: payment.periodEnd })
    .from(payment)
    .where(
      and(
        eq(payment.userId, userId),
        eq(payment.type, PaymentTypes.SUBSCRIPTION),
        inArray(payment.status, ['active', 'completed']),
        inArray(payment.priceId, priceIds),
        gt(payment.periodEnd, now)
      )
    );
  for (const { interval, periodEnd } of rows) {
    const key =
      interval === PlanIntervals.MONTH
        ? 'monthlyUntil'
        : interval === PlanIntervals.YEAR
          ? 'annualUntil'
          : null;
    if (key && periodEnd && (!result[key] || periodEnd > result[key])) {
      result[key] = periodEnd;
    }
  }
  return result;
}
