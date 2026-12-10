'use server';

import { getOwnNewsletterEmail } from '@/lib/newsletter-access';
import { unsubscribe } from '@/newsletter';
import { createSafeActionClient } from 'next-safe-action';
import { z } from 'zod';

// Create a safe action client
const actionClient = createSafeActionClient();

// Newsletter schema for validation
const newsletterSchema = z.object({
  email: z.string().email({ message: 'Please enter a valid email address' }),
});

// Create a safe action for newsletter unsubscription
export const unsubscribeNewsletterAction = actionClient
  .schema(newsletterSchema)
  .action(async ({ parsedInput: { email } }) => {
    const ownEmail = await getOwnNewsletterEmail(email, 'unsubscribe');
    if (!ownEmail) {
      return {
        success: false,
        error: 'Unauthorized',
      };
    }

    try {
      const unsubscribed = await unsubscribe(ownEmail);

      if (!unsubscribed) {
        console.error('[newsletter] unsubscribe failed');
        return {
          success: false,
          error: 'Failed to unsubscribe from the newsletter',
        };
      }

      return {
        success: true,
      };
    } catch {
      console.error('[newsletter] unsubscribe failed');
      return {
        success: false,
        error: 'Failed to unsubscribe from the newsletter',
      };
    }
  });
