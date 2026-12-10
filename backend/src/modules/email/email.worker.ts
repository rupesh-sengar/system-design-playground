import type { EmailConfig } from "./email.config.js";
import type { EmailQueue } from "./email.repository.js";
import { createEmailMessage } from "./email.templates.js";
import type { EmailSender } from "./smtp.sender.js";

export const classifyEmailError = (error: unknown): { code: string; permanent: boolean } => {
  const details = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const responseCode = typeof details.responseCode === "number" ? details.responseCode : null;
  // Do not store/log SMTP responses: they can contain addresses or credentials.
  const safeCodes = new Set(["EAUTH", "ECONNECTION", "ECONNREFUSED", "ECONNRESET", "EDNS", "ETIMEDOUT", "ESOCKET", "EENVELOPE", "EMESSAGE"]);
  const code = typeof details.code === "string" && safeCodes.has(details.code) ? details.code : "email_delivery_error";
  return { code: responseCode ? `smtp_${responseCode}` : code,
    permanent: responseCode !== null ? responseCode >= 500 : ["EAUTH", "EENVELOPE", "EMESSAGE"].includes(code) };
};

export class EmailWorker {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private stopped = true;

  constructor(
    private readonly queue: EmailQueue,
    private readonly sender: EmailSender,
    private readonly config: EmailConfig,
    private readonly frontendBaseUrl: string,
  ) {}

  start(): void {
    if (!this.config.enabled || !this.stopped) return;
    this.stopped = false;
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule(delay: number): void {
    this.timer = setTimeout(() => {
      this.running = this.runOnce().catch(() => {
        console.error("email worker queue unavailable");
      }).finally(() => {
        this.running = null;
        if (!this.stopped) this.schedule(15_000);
      });
    }, delay);
    this.timer.unref();
  }

  async runOnce(): Promise<void> {
    if (!this.config.enabled) return;
    // Bounded throughput for the support mailbox. Database leases coordinate
    // workers across API instances; no message bodies/addresses go into logs.
    for (let index = 0; index < 5; index += 1) {
      const message = await this.queue.claim();
      if (!message) return;
      try {
        if (message.kind !== "issue.reported") {
          await this.queue.finish(message, "skipped", "beta_flow_retired");
          continue;
        }
        if (!await this.queue.isCurrent(message)) {
          await this.queue.finish(message, "skipped", "superseded_event");
          continue;
        }
        const content = createEmailMessage(message, this.config, this.frontendBaseUrl);
        if (!content) {
          await this.queue.finish(message, "skipped", "missing_or_invalid_recipient");
          continue;
        }
        await this.sender.send(message.id, content);
        await this.queue.finish(message, "sent");
        console.info("email accepted by SMTP", { id: message.id, kind: message.kind });
      } catch (error) {
        const failure = classifyEmailError(error);
        await this.queue.fail(message, failure.code, failure.permanent);
        console.warn("email delivery failed", { id: message.id, code: failure.code });
      }
      if (this.stopped && this.running) return;
    }
  }
}
