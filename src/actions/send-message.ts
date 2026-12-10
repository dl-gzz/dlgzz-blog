'use server';

import { websiteConfig } from '@/config/website';
import { reserveRequest, trustedClientAddress } from '@/lib/request-rate-limit';
import { sendEmail } from '@/mail';
import { getLocale } from 'next-intl/server';
import { createSafeActionClient } from 'next-safe-action';
import { headers } from 'next/headers';
import { z } from 'zod';

// Create a safe action client
const actionClient = createSafeActionClient();

/**
 * DOC: When using Zod for validation, how can I localize error messages?
 * https://next-intl.dev/docs/environments/actions-metadata-route-handlers#server-actions
 */
// Contact form schema for validation
const contactFormSchema = z.object({
  name: z
    .string()
    .min(3, { message: 'Name must be at least 3 characters' })
    .max(30, { message: 'Name must not exceed 30 characters' }),
  email: z.string().max(254).email({ message: 'Please enter a valid email address' }),
  message: z
    .string()
    .min(10, { message: 'Message must be at least 10 characters' })
    .max(500, { message: 'Message must not exceed 500 characters' }),
});

// Create a safe action for contact form submission
export const sendMessageAction = actionClient
  .schema(contactFormSchema)
  .action(async ({ parsedInput }) => {
    const address = trustedClientAddress({ headers: await headers() });
    if (
      !reserveRequest('contact-by-address', address, 4, 60 * 60_000).allowed ||
      !reserveRequest('contact-global', 'all', 80, 60 * 60_000).allowed
    ) return { success: false, error: '操作太频繁，请稍后再试' };
    try {
      const { name, email, message } = parsedInput;

      if (!websiteConfig.mail.supportEmail) {
        console.error('The mail receiver is not set');
        throw new Error('The mail receiver is not set');
      }

      const locale = await getLocale();

      // Send message as an email to admin
      const result = await sendEmail({
        to: websiteConfig.mail.supportEmail,
        template: 'contactMessage',
        context: {
          name,
          email,
          message,
        },
        locale,
      });

      if (!result) {
        console.error('send message error');
        return {
          success: false,
          error: 'Failed to send the message',
        };
      }

      return {
        success: true,
      };
    } catch {
      console.error('[contact] send failed');
      return {
        success: false,
        error: 'Failed to send the message',
      };
    }
  });
