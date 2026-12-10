'use server';

import { getOwnNewsletterEmail } from '@/lib/newsletter-access';
import { isSubscribed } from '@/newsletter';
import { createSafeActionClient } from 'next-safe-action';
import { z } from 'zod';

// Create a safe action client
const actionClient = createSafeActionClient();

// Newsletter schema for validation
const newsletterSchema = z.object({
  email: z.string().email({ message: 'Please enter a valid email address' }),
});

// Create a safe action to check if a user is subscribed to the newsletter
export const checkNewsletterStatusAction = actionClient
  .schema(newsletterSchema)
  .action(async ({ parsedInput: { email } }) => {
    const ownEmail = await getOwnNewsletterEmail(email, 'check');
    if (!ownEmail) return { success: false, subscribed: false, error: 'Unauthorized' };
    try {
      const subscribed = await isSubscribed(ownEmail);

      return {
        success: true,
        subscribed,
      };
    } catch {
      console.error('[newsletter] status check failed');
      return {
        success: false,
        subscribed: false,
        error: 'Unable to check newsletter status',
      };
    }
  });
