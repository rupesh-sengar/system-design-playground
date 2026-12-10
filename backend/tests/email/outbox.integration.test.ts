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
test("PostgreSQL support outbox, legacy beta jobs, and delivery leases", { skip: !testUrl }, async (t) => {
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
    const user = await database.query<{ id: string }>(`
      insert into app_users (auth_subject, email) values ('legacy-member', 'member@example.com') returning id
    `);
    const userId = user.rows[0]!.id;
    const legacy = new BetaWaitlistRepository(database);
    const outbox = new EmailOutboxRepository(database);
    const count = async () => Number((await database.query<{ count: string }>("select count(*) from email_outbox")).rows[0]!.count);

    await t.test("old request jobs are retained for audit but cannot be delivered", async () => {
      // Seed historical state directly; the public application API no longer writes it.
      await database.query("insert into beta_waitlist_memberships (user_id) values ($1)", [userId]);
      assert.equal((await legacy.findByUserId(userId))!.status, "pending");
      assert.equal(await count(), 2);
      const [first, second] = await Promise.all([outbox.claim(), outbox.claim()]);
      assert.ok(first && second);
      assert.notEqual(first.id, second.id);
      assert.equal(await outbox.isCurrent(first), false);
      assert.equal(await outbox.isCurrent(second), false);
      await outbox.finish(first, "skipped", "beta_flow_retired");
      await outbox.finish(second, "skipped", "beta_flow_retired");
      assert.equal(await outbox.claim(), null);
    });

    await t.test("existing grants remain readable while old approval mail is skipped", async () => {
      await database.query(`update beta_waitlist_memberships
        set approved_at = now(), access_starts_at = now() where user_id = $1`, [userId]);
      assert.equal((await legacy.findByUserId(userId))!.status, "active");
      const approval = (await outbox.claim())!;
      assert.equal(approval.kind, "beta.approved");
      assert.equal(await outbox.isCurrent(approval), false);
      await outbox.finish(approval, "skipped", "beta_flow_retired");
    });

    await t.test("a failed report transaction rolls back its email too", async () => {
      const before = await count();
      await assert.rejects(database.withTransaction(async (client) => {
        await client.query("insert into issue_reports (title, description) values ('Rollback report', 'Test description')");
        throw new Error("rollback-test");
      }), /rollback-test/);
      assert.equal(await count(), before);
    });

    await t.test("bug reports still queue support alerts, with retries and no browser context", async () => {
      const report = await new IssueReportRepository(database).create({
        category: "bug", title: "Test report", description: "A test bug description",
        reporterEmail: "unverified@example.com", browserContext: { sensitive: "exclude-me" },
      });
      const result = await database.query("select * from email_outbox where issue_report_id = $1", [report.id]);
      assert.equal(result.rows.length, 1);
      assert.equal(result.rows[0].audience, "admin");
      assert.equal(result.rows[0].recipient_email, null);
      assert.ok(!JSON.stringify(result.rows[0].payload).includes("exclude-me"));
      const message = (await outbox.claim())!;
      assert.equal(message.kind, "issue.reported");
      assert.equal(await outbox.isCurrent(message), true);
      await outbox.fail(message, "smtp_451", false);
      assert.equal(await outbox.claim(), null);
      await database.query("update email_outbox set available_at = now() where id = $1", [message.id]);
      const retry = (await outbox.claim())!;
      assert.equal(retry.attempts, 2);
      await outbox.finish(retry, "sent");
    });

    await t.test("expired leases recover; stale workers cannot finalize jobs; retries are bounded", async () => {
      await new IssueReportRepository(database).create({ category: "bug", title: "Lease test", description: "Lease recovery test" });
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
