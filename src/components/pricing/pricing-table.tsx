'use client';

import { getPricePlans } from '@/config/price-config';
import { useOneWorkEntitlement } from '@/hooks/use-onework-entitlement';
import { cn } from '@/lib/utils';
import { PaymentTypes, PlanIntervals, type PricePlan } from '@/payment/types';
import { PricingCard } from './pricing-card';

interface PricingTableProps {
  metadata?: Record<string, string>;
  currentPlan?: PricePlan | null;
  className?: string;
}

/**
 * Pricing Table Component
 *
 * 1. Only annual subscriptions are sold. One-time products are independent.
 * 2. If a plan is disabled, it will not be displayed in the pricing table
 * 3. If a price is disabled, it will not be displayed in the pricing table
 */
export function PricingTable({
  metadata,
  currentPlan,
  className,
}: PricingTableProps) {
  const {
    hasActiveOneWorkEntitlement,
    membershipBilling,
    isLoading: isLoadingOneWorkEntitlement,
  } = useOneWorkEntitlement({ includeBilling: true });

  // Get price plans with translations
  const pricePlans = getPricePlans();
  const plans = Object.values(pricePlans);

  // Treat an active OneWork entitlement as the current plan so members do not
  // see a second upgrade path or accidentally purchase the same access again.
  const currentPlanId =
    hasActiveOneWorkEntitlement || membershipBilling?.hasActiveSubscription
      ? 'pro'
      : (currentPlan?.id ?? null);

  if (isLoadingOneWorkEntitlement) {
    return <div className="min-h-48" aria-busy="true" />;
  }

  // Filter plans into free, subscription and one-time plans
  const freePlans = plans.filter((plan) => plan.isFree && !plan.disabled);

  const subscriptionPlans = plans.filter(
    (plan) =>
      !plan.isFree &&
      !plan.disabled &&
      plan.prices.some(
        (price) =>
          !price.disabled &&
          price.type === PaymentTypes.SUBSCRIPTION &&
          price.interval === PlanIntervals.YEAR
      )
  );

  const oneTimePlans = plans.filter(
    (plan) =>
      !plan.isFree &&
      !plan.disabled &&
      plan.prices.some(
        (price) => !price.disabled && price.type === PaymentTypes.ONE_TIME
      )
  );

  return (
    <div className={cn('flex flex-col gap-12', className)}>
      {/* Calculate total number of visible plans */}
      {(() => {
        const totalVisiblePlans =
          freePlans.length + subscriptionPlans.length + oneTimePlans.length;
        return (
          <div
            className={cn(
              'grid gap-6',
              // Universal solution that handles any number of cards
              totalVisiblePlans === 1 && 'grid-cols-1 max-w-md mx-auto w-full',
              totalVisiblePlans === 2 &&
                'grid-cols-1 md:grid-cols-2 max-w-2xl mx-auto w-full',
              totalVisiblePlans >= 3 &&
                'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
            )}
          >
            {/* Render free plans (always visible) */}
            {freePlans.map((plan) => (
              <PricingCard
                key={plan.id}
                plan={plan}
                metadata={metadata}
                isCurrentPlan={currentPlanId === plan.id}
              />
            ))}

            {/* Keep annual renewal available for existing monthly members. */}
            {subscriptionPlans.map((plan) => {
              const annualRenewal =
                plan.id === 'pro' && membershipBilling?.canRenewAnnual === true;
              return (
                <PricingCard
                  key={plan.id}
                  plan={plan}
                  interval={PlanIntervals.YEAR}
                  paymentType={PaymentTypes.SUBSCRIPTION}
                  metadata={metadata}
                  isCurrentPlan={currentPlanId === plan.id && !annualRenewal}
                  annualRenewal={annualRenewal}
                />
              );
            })}

            {/* Render one-time plans (always visible) */}
            {oneTimePlans.map((plan) => (
              <PricingCard
                key={plan.id}
                plan={plan}
                paymentType={PaymentTypes.ONE_TIME}
                metadata={metadata}
                isCurrentPlan={currentPlanId === plan.id}
              />
            ))}
          </div>
        );
      })()}
    </div>
  );
}
