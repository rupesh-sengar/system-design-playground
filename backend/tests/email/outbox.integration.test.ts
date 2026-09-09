import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Pool } from "pg";
import type { AppConfig } from "../../src/config/env.js";
import { PostgresDatabase } from "../../src/database/postgres.js";
import { BetaWaitlistRepository } from "../../src/modules/beta/beta.repository.js";
import { EmailOutboxRepository } from "../../src/modules/email/email.repository.js";
import { IssueReportRepository } from "../../src/modules/issue-reports/issue-report.repository.js";

// Never read DATABASE_URL or load .env. This suite requires an explicitly supplied
// disposable test database and creates its own randomly named schema.
const testUrl = process.env.EMAIL_TEST_DATABASE_URL;
test("PostgreSQL email outbox lifecycle and delivery leases", { skip: !testUrl }, async (t) => {
  const schema = `email_test_${randomUUID().replaceAll("-", "")}`;
  const pool = new Pool({ connectionString: testUrl });
  const url = new URL(testUrl!);
  url.searchParams.set("options", `-c search_path=${schema},public`);
  const database = new PostgresDatabase({ postgres: { connectionString: url.href } } as AppConfig);
  try {
    await pool.query(`create schema ${schema}`);
    for (const migration of ["001_initial_postgres_schema", "014_issue_reports", "017_beta_waitlist",
      "019_beta_waitlist_application_details", "020_beta_waitlist_revocation_audit",
      "021_beta_waitlist_rerequest_history", "022_transactional_email_outbox"]) {
      await database.query(await readFile(new URL(`../../db/migrations/${migration}.sql`, import.meta.url), "utf8"));
    }
    const users = await database.query<{ id: string }>(`
      insert into app_users (auth_subject, email) values
      ('applicant', 'applicant@example.com'), ('admin', 'admin@example.com') returning id
    `);
    const applicant = users.rows[0]!.id;
    const admin = users.rows[1]!.id;
    const beta = new BetaWaitlistRepository(database);
    const outbox = new EmailOutboxRepository(database);
    const input = { role: "software_engineer", experienceLevel: "senior", primaryGoal: "skill_development" } as const;
    const count = async () => Number((await database.query<{ count: string }>("select count(*) from email_outbox")).rows[0]!.count);

    await t.test("joining queues user and admin notices; editing does not duplicate", async () => {
      assert.equal((await beta.join(applicant, input)).membership.status, "pending");
      assert.equal(await count(), 2);
      await beta.join(applicant, { ...input, experienceLevel: "mid" });
      assert.equal(await count(), 2);
    });

    await t.test("concurrent workers claim distinct jobs; approval supersedes queued requests", async () => {
      const [first, second] = await Promise.all([outbox.claim(), outbox.claim()]);
      assert.ok(first && second);
      assert.notEqual(first.id, second.id);
      assert.equal(await outbox.isCurrent(first), true);
      assert.equal(await outbox.claim(), null);
      await beta.approve({ userId: applicant, approvedByUserId: admin, plusAccessDays: null });
      await beta.approve({ userId: applicant, approvedByUserId: admin, plusAccessDays: null });
      assert.equal(await count(), 3);
      assert.equal(await outbox.isCurrent(first), false);
      await outbox.finish(first, "skipped", "superseded_beta_state");
      await outbox.finish(second, "skipped", "superseded_beta_state");
    });

    await t.test("retry backoff, revocation and re-request preserve correct event boundaries", async () => {
      const approval = (await outbox.claim())!;
      assert.equal(approval.kind, "beta.approved");
      assert.equal(await outbox.isCurrent(approval), true);
      await outbox.fail(approval, "smtp_451", false);
      assert.equal(await outbox.claim(), null);
      await database.query("update email_outbox set available_at = now() where id = $1", [approval.id]);
      const retry = (await outbox.claim())!;
      assert.equal(retry.attempts, 2);
      await beta.revoke({ userId: applicant, revokedByUserId: admin });
      await beta.revoke({ userId: applicant, revokedByUserId: admin });
      assert.equal(await count(), 4);
      assert.equal(await outbox.isCurrent(retry), false);
      await outbox.finish(retry, "skipped");
      const revoke = (await outbox.claim())!;
      assert.equal(revoke.kind, "beta.revoked");
      assert.equal(await outbox.isCurrent(revoke), true);
      await beta.join(applicant, input);
      assert.equal(await count(), 6);
      assert.equal(await outbox.isCurrent(revoke), false);
      await outbox.finish(revoke, "skipped");
      const history = await database.query("select * from beta_waitlist_membership_history");
      assert.equal(history.rows.length, 1);
      const reapplications = await database.query("select * from email_outbox where payload->>'reapplication' = 'true'");
      assert.equal(reapplications.rows.length, 2);
      await beta.join(applicant, input);
      assert.equal(await count(), 6);
    });

    await t.test("a failed domain transaction rolls back queued email too", async () => {
      const before = await count();
      await assert.rejects(database.withTransaction(async (client) => {
        await client.query(`update beta_waitlist_memberships set approved_at = now(), access_starts_at = now() where user_id = $1`, [applicant]);
        throw new Error("rollback-test");
      }), /rollback-test/);
      assert.equal(await count(), before);
      assert.equal((await beta.findByUserId(applicant))!.status, "pending");
    });

    await t.test("bug reports queue an admin-only alert without browser context", async () => {
      const report = await new IssueReportRepository(database).create({
        category: "bug", title: "Test report", description: "A test bug description",
        reporterEmail: "unverified@example.com", browserContext: { sensitive: "exclude-me" },
      });
      const result = await database.query("select * from email_outbox where issue_report_id = $1", [report.id]);
      assert.equal(result.rows.length, 1);
      assert.equal(result.rows[0].audience, "admin");
      assert.equal(result.rows[0].recipient_email, null);
      assert.ok(!JSON.stringify(result.rows[0].payload).includes("exclude-me"));
    });

    await t.test("expired leases recover; old workers cannot finalize reclaimed jobs; retries are bounded", async () => {
      const message = (await outbox.claim())!;
      await database.query("update email_outbox set locked_at = now() - interval '6 minutes' where id = $1", [message.id]);
      const recovered = (await outbox.claim())!;
      assert.equal(recovered.id, message.id);
      assert.notEqual(recovered.lease_token, message.lease_token);
      await outbox.finish(message, "sent");
      assert.equal((await database.query("select status from email_outbox where id = $1", [message.id])).rows[0].status, "processing");
      await outbox.fail({ ...recovered, attempts: 5 }, "smtp_451", false);
      assert.equal((await database.query("select status from email_outbox where id = $1", [message.id])).rows[0].status, "failed");
    });
  } finally {
    await database.close();
    // Only this test's generated schema is removed; application schemas are untouched.
    await pool.query(`drop schema ${schema} cascade`);
    await pool.end();
  }
});
