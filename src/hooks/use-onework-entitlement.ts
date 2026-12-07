import { authClient } from '@/lib/auth-client';
import { useEffect, useState } from 'react';

type Entitlement = {
  status?: string;
  expiresAt?: string | null;
};

function hasActiveEntitlement(entitlements: Entitlement[]) {
  const now = Date.now();
  return entitlements.some((entitlement) => {
    if (entitlement.status !== 'active') return false;
    if (!entitlement.expiresAt) return true;
    const expiresAt = Date.parse(entitlement.expiresAt);
    return Number.isFinite(expiresAt) && expiresAt > now;
  });
}

/**
 * Reads the canonical OneWork membership state for UI decisions.
 * A failed lookup stays conservative and leaves the legacy billing prompt available.
 * This is intentionally separate from the legacy website payment store.
 */
export function useOneWorkEntitlement({ includeBilling = false } = {}) {
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const [hasActiveOneWorkEntitlement, setHasActiveOneWorkEntitlement] =
    useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [membershipBilling, setMembershipBilling] = useState<{
    hasActiveSubscription?: boolean;
    canRenewAnnual?: boolean;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener('membership-updated', refresh);
    return () => window.removeEventListener('membership-updated', refresh);
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (isSessionPending) return;

    if (!session?.user?.id) {
      setHasActiveOneWorkEntitlement(false);
      setMembershipBilling(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const billingQuery = includeBilling ? '?billing=1' : '';
    fetch(`/api/onework/entitlements${billingQuery}`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.success) {
          throw new Error(
            payload.error || 'Failed to load OneWork entitlement'
          );
        }
        return payload;
      })
      .then((payload) => {
        if (cancelled) return;
        setMembershipBilling(payload.membershipBilling ?? null);
        setHasActiveOneWorkEntitlement(
          hasActiveEntitlement(
            Array.isArray(payload.entitlements) ? payload.entitlements : []
          )
        );
      })
      .catch(() => {
        if (!cancelled) {
          setHasActiveOneWorkEntitlement(false);
          setMembershipBilling(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [includeBilling, isSessionPending, session?.user?.id, revision]);

  return {
    hasActiveOneWorkEntitlement,
    membershipBilling,
    isLoading: isSessionPending || isLoading,
  };
}
