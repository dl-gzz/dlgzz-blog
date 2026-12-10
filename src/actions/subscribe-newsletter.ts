'use server';

import { getOwnNewsletterEmail } from '@/lib/newsletter-access';
import { isSubscribed, subscribe } from '@/newsletter';
import { createSafeActionClient } from 'next-safe-action';
import { z } from 'zod';

// Create a safe action client
const actionClient = createSafeActionClient();

// Newsletter schema for validation
const newsletterSchema = z.object({
  email: z.string().email({ message: 'Please enter a valid email address' }),
});

// Create a safe action for newsletter subscription
export const subscribeNewsletterAction = actionClient
  .schema(newsletterSchema)
  .action(async ({ parsedInput: { email } }) => {
    const ownEmail = await getOwnNewsletterEmail(email, 'subscribe');
    if (!ownEmail) return { success: false, error: '请使用本人已验证的邮箱，稍后再试。' };
    try {
      if (await isSubscribed(ownEmail)) return { success: true };
      const subscribed = await subscribe(ownEmail);

      if (!subscribed) {
        console.error('[newsletter] subscribe failed');
        return {
          success: false,
          error: 'Failed to subscribe to the newsletter',
        };
      }

      return {
        success: true,
      };
    } catch {
      console.error('[newsletter] subscribe failed');
      return {
        success: false,
        error: 'Failed to subscribe to the newsletter',
      };
    }
  });
