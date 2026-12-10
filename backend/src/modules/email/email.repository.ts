import type { QueryResultRow } from "pg";
import type { PostgresDatabase } from "../../database/postgres.js";

export interface QueuedEmail extends QueryResultRow {
  id: string;
  kind: "beta.requested" | "beta.approved" | "beta.revoked" | "issue.reported";
  audience: "user" | "admin";
  user_id: string | null;
  recipient_email: string | null;
  payload: Record<string, unknown>;
  attempts: number;
  lease_token: string;
}

export interface EmailQueue {
  claim(): Promise<QueuedEmail | null>;
  isCurrent(message: QueuedEmail): Promise<boolean>;
  finish(message: QueuedEmail, status: "sent" | "skipped", reason?: string): Promise<void>;
  fail(message: QueuedEmail, code: string, permanent: boolean): Promise<void>;
}

export class EmailOutboxRepository implements EmailQueue {
  constructor(private readonly database: PostgresDatabase) {}

  async claim(): Promise<QueuedEmail | null> {
    // A process may have died during its final attempt. Keep that job visible as
    // failed instead of leaving it stuck in processing indefinitely.
    await this.database.query(`
      update email_outbox set status = 'failed', last_error = 'lease_expired',
        locked_at = null, lease_token = null, updated_at = now()
      where status = 'processing' and locked_at < now() - interval '5 minutes' and attempts >= 5
    `);
    const result = await this.database.query<QueuedEmail>(`
      with next_email as (
        select id from email_outbox
        where attempts < 5 and (
          (status = 'pending' and available_at <= now()) or
          (status = 'processing' and locked_at < now() - interval '5 minutes')
        )
        order by created_at, id for update skip locked limit 1
      )
      update email_outbox as email set status = 'processing', attempts = attempts + 1,
        locked_at = now(), lease_token = gen_random_uuid(), updated_at = now()
      from next_email where email.id = next_email.id returning email.*
    `);
    return result.rows[0] ?? null;
  }

  async isCurrent(message: QueuedEmail): Promise<boolean> {
    // Historical beta jobs must never send invitations after public launch.
    return message.kind === "issue.reported";
  }

  async finish(message: QueuedEmail, status: "sent" | "skipped", reason?: string): Promise<void> {
    await this.database.query(`
      update email_outbox set status = $3, last_error = $4,
        sent_at = case when $3 = 'sent' then now() else null end,
        locked_at = null, lease_token = null, updated_at = now()
      where id = $1 and lease_token = $2 and status = 'processing'
    `, [message.id, message.lease_token, status, reason ?? null]);
  }

  async fail(message: QueuedEmail, code: string, permanent: boolean): Promise<void> {
    const delaySeconds = Math.min(3600, 60 * 4 ** (message.attempts - 1));
    await this.database.query(`
      update email_outbox set status = $3, last_error = $4,
        available_at = now() + ($5::integer * interval '1 second'),
        locked_at = null, lease_token = null, updated_at = now()
      where id = $1 and lease_token = $2 and status = 'processing'
    `, [message.id, message.lease_token,
      permanent || message.attempts >= 5 ? "failed" : "pending", code, delaySeconds]);
  }
}
