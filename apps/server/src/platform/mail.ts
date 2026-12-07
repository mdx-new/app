import nodemailer from 'nodemailer';
import type { Config } from './config.ts';
import type { Logger } from './log.ts';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  /** False when there is no way to deliver mail, so features that need it are switched off. */
  readonly available: boolean;
  send(mail: Mail): Promise<void>;
}

export function createMailer(
  config: Pick<Config, 'smtpUrl' | 'mailFrom' | 'mailToLog'>,
  log: Logger,
): Mailer {
  if (config.smtpUrl) {
    const transport = nodemailer.createTransport(config.smtpUrl);
    return {
      available: true,
      async send(mail) {
        await transport.sendMail({ from: config.mailFrom, ...mail });
      },
    };
  }
  if (config.mailToLog) {
    log.warn('MAIL_TO_LOG is on: sign-in links are written to this log. Anyone who can read it can sign in.');
    return {
      available: true,
      async send(mail) {
        log.warn(`mail to ${mail.to}: ${mail.subject}\n${mail.text}`);
      },
    };
  }
  return {
    available: false,
    async send() {
      throw new Error('Mail is not set up. Set SMTP_URL (or MAIL_TO_LOG=true on a private test machine).');
    },
  };
}
