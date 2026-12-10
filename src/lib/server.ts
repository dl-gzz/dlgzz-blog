import 'server-only';

import { headers } from 'next/headers';
import { cache } from 'react';
import { auth } from './auth';

/**
 * Get the current session
 *
 * NOTICE: do not call it from middleware
 */
export const getSession = cache(async () => {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
      // Re-read revocations, bans and roles rather than trusting an hour-old
      // cookie snapshot for permissions. React cache still deduplicates a request.
      query: { disableCookieCache: true },
    });

    if (
      session?.user.banned &&
      (!session.user.banExpires ||
        new Date(session.user.banExpires) > new Date())
    )
      return null;

    return session;
  } catch (error) {
    console.error(
      'getSession failed, falling back to anonymous session:',
      error instanceof Error ? error.name : 'Error'
    );
    return null;
  }
});
