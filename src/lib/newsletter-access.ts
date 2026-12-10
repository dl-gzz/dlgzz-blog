import 'server-only';

import { reserveRequest } from './request-rate-limit';
import { getSession } from './server';

export async function getOwnNewsletterEmail(
  requestedEmail: string,
  action: 'subscribe' | 'unsubscribe' | 'check'
) {
  const user = (await getSession())?.user;
  if (
    !user?.emailVerified ||
    user.email.toLowerCase() !== requestedEmail.trim().toLowerCase()
  ) return null;

  const budget = reserveRequest(
    `newsletter-${action}`,
    user.id,
    action === 'check' ? 30 : 5,
    60 * 60_000
  );
  return budget.allowed ? user.email : null;
}
