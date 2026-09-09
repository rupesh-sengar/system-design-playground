import nodemailer from "nodemailer";
import type { EmailConfig } from "./email.config.js";
import type { EmailMessage } from "./email.templates.js";

export interface EmailSender {
  send(id: string, message: EmailMessage): Promise<void>;
}

export const smtpOptions = (config: EmailConfig) => ({
  host: config.host,
  port: config.port,
  secure: config.port === 465,
  requireTLS: true,
  forceAuth: true,
  auth: { user: config.user, pass: config.password },
  tls: { minVersion: "TLSv1.2" as const, rejectUnauthorized: true },
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 30_000,
  disableFileAccess: true,
  disableUrlAccess: true,
  logger: false,
  debug: false,
});

export class SmtpEmailSender implements EmailSender {
  constructor(private readonly config: EmailConfig) {}

  private async withTransport<T>(
    action: (transport: ReturnType<typeof nodemailer.createTransport>) => Promise<T>,
  ): Promise<T> {
    const transport = nodemailer.createTransport(smtpOptions(this.config));
    try {
      // Use SMTP's connection/greeting/socket timeouts. A Promise.race timeout
      // would not cancel sendMail and could start a retry while it is still sending.
      return await action(transport);
    } finally {
      transport.close();
    }
  }

  async verify(): Promise<void> {
    await this.withTransport((transport) => transport.verify());
  }

  async send(id: string, message: EmailMessage): Promise<void> {
    const domain = this.config.from.split("@")[1]!;
    await this.withTransport(async (transport) => {
      const result = await transport.sendMail({
        from: { name: this.config.fromName, address: this.config.from },
        to: { name: "", address: message.to },
        replyTo: { name: "", address: message.replyTo },
        subject: message.subject,
        text: message.text,
        html: message.html,
        // Stable across retries; SMTP itself cannot guarantee exactly-once delivery.
        messageId: `<notification-${id}@${domain}>`,
        headers: { "Auto-Submitted": "auto-generated", "X-Auto-Response-Suppress": "All" },
      });
      if (!result.accepted?.length) {
        throw Object.assign(new Error("SMTP did not accept the recipient."), { code: "EENVELOPE" });
      }
    });
  }
}
