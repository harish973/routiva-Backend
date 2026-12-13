import { config } from '../config';

export interface Mailer {
  sendPasswordReset(to: string, link: string): Promise<void>;
}

/**
 * Placeholder transport: no email provider is wired up yet.
 * In development the reset link is printed so the flow can be exercised;
 * in production nothing is logged (links are credentials). Swap this for SES/SMTP.
 */
export const mailer: Mailer = {
  async sendPasswordReset(to, link) {
    if (config.NODE_ENV === 'production') {
      console.warn('Password reset requested but no mail transport is configured');
      return;
    }
    console.log(`[dev mailer] password reset for ${to}: ${link}`);
  },
};
