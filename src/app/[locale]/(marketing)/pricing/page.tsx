import FaqSection from '@/components/blocks/faqs/faqs';
import Container from '@/components/layout/container';
import { PricingTable } from '@/components/pricing/pricing-table';
import { PlanIntervals } from '@/payment/types';

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ interval?: string | string[] }>;
}) {
  const selection = (await searchParams).interval;
  const initialInterval =
    selection === 'year' ? PlanIntervals.YEAR : PlanIntervals.MONTH;
  return (
    <Container className="mt-8 max-w-6xl px-4 flex flex-col gap-16">
      <PricingTable key={initialInterval} initialInterval={initialInterval} />

      <FaqSection />
    </Container>
  );
}
