import { MembershipPanel } from '@/components/membership/membership-panel';
import { MembershipUsage } from '@/components/membership/membership-usage';

export default function OneWorkSettingsPage() {
  return (
    <div className="space-y-5">
      <MembershipPanel />
      <MembershipUsage />
    </div>
  );
}
