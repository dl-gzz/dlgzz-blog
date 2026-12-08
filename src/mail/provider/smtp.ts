import { websiteConfig } from '@/config/website';
import { getTemplate } from '@/mail';
import type {
  MailProvider,
  SendEmailResult,
  SendRawEmailParams,
  SendTemplateParams,
} from '@/mail/types';
import * as nodemailer from 'nodemailer';

/**
 * SMTP mail provider implementation
 *
 * docs:
 * https://mksaas.com/docs/email
 */
export class SMTPProvider implements MailProvider {
  private transporter: nodemailer.Transporter;
  private from: string;

  /**
   * Initialize SMTP provider with configuration
   */
  constructor() {
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = process.env.SMTP_PORT;
    const smtpUser = process.env.SMTP_USER;
    const smtpPassword = process.env.SMTP_PASSWORD;
    const smtpFrom = process.env.SMTP_FROM;

    if (!smtpHost || !smtpPort || !smtpUser || !smtpPassword) {
      throw new Error(
        'SMTP configuration is incomplete. Please check your environment variables.'
      );
    }

    if (!smtpFrom && !websiteConfig.mail.fromEmail) {
      throw new Error(
        'SMTP_FROM or websiteConfig.mail.fromEmail must be set.'
      );
    }

    this.from = (smtpFrom || websiteConfig.mail.fromEmail) as string;

    const port = Number(smtpPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SMTP_PORT must be a valid TCP port.');
    }

    // Keep SMTP credentials inside TLS, including on STARTTLS ports.
    this.transporter = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      ...(smtpHost.toLowerCase() === 'smtp.qq.com' ? { authMethod: 'LOGIN' } : {}),
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      auth: {
        user: smtpUser,
        pass: smtpPassword,
      },
    });
  }

  /**
   * Get the provider name
   * @returns Provider name
   */
  public getProviderName(): string {
    return 'smtp';
  }

  /**
   * Send an email using a template
   * @param params Parameters for sending a templated email
   * @returns Send result
   */
  public async sendTemplate(
    params: SendTemplateParams
  ): Promise<SendEmailResult> {
    const { to, template, context, locale } = params;

    try {
      // Get rendered template
      const mailTemplate = await getTemplate({
        template,
        context,
        locale,
      });

      // Send using raw email
      const result = await this.sendRawEmail({
        to,
        subject: mailTemplate.subject,
        html: mailTemplate.html,
        text: mailTemplate.text,
      });
      if (result.success) {
        console.info('[mail] SMTP accepted template:', template);
      }
      return result;
    } catch {
      console.error('[mail] Failed to prepare SMTP template:', template);
      return {
        success: false,
        error: 'Unable to prepare the email template.',
      };
    }
  }

  /**
   * Send a raw email
   * @param params Parameters for sending a raw email
   * @returns Send result
   */
  public async sendRawEmail(
    params: SendRawEmailParams
  ): Promise<SendEmailResult> {
    const { to, subject, html, text } = params;

    if (!this.from || !to || !subject || !html) {
      console.warn('[mail] Missing required fields for SMTP send.');
      return {
        success: false,
        error: 'Missing required fields',
      };
    }

    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to,
        subject,
        html,
        text,
      });
      if (
        !Array.isArray(info.accepted) ||
        !info.accepted.some(
          (address: unknown) =>
            typeof address === 'string' &&
            address.toLowerCase() === to.trim().toLowerCase()
        )
      ) {
        console.warn('[mail] SMTP did not accept the requested recipient.');
        return { success: false, error: 'SMTP did not accept the recipient.' };
      }

      return {
        success: true,
        messageId: info.messageId,
      };
    } catch (error) {
      const responseCode =
        error instanceof Error &&
        'responseCode' in error &&
        typeof error.responseCode === 'number'
          ? error.responseCode
          : undefined;
      console.error('[mail] SMTP send failed.', { responseCode });
      return {
        success: false,
        error: 'SMTP send failed.',
      };
    }
  }
}
