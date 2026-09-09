import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import { readEmailConfig } from "../../src/modules/email/email.config.js";
import type { EmailQueue, QueuedEmail } from "../../src/modules/email/email.repository.js";
import { createEmailMessage } from "../../src/modules/email/email.templates.js";
import { classifyEmailError, EmailWorker } from "../../src/modules/email/email.worker.js";
import { smtpOptions } from "../../src/modules/email/smtp.sender.js";

const environment = {
  EMAIL_ENABLED: "true", SMTP_HOST: "smtppro.zoho.com", SMTP_USER: "mail@example.com",
  SMTP_PASSWORD: "test-only-password", EMAIL_FROM: "mail@example.com",
  EMAIL_ADMIN_TO: "admin@example.com", EMAIL_SUPPORT_TO: "support@example.com",
  DATABASE_URL: "postgres://unused", FRONTEND_BASE_URL: "https://app.example.com",
};
const config = readEmailConfig(environment);
const event = (overrides: Partial<QueuedEmail> = {}): QueuedEmail => ({
  id: "10000000-0000-4000-8000-000000000001", kind: "beta.requested", audience: "user",
  user_id: "user", recipient_email: "applicant@example.com", attempts: 1,
  lease_token: "lease", payload: {}, ...overrides,
});

test("email is opt-in; enabled delivery validates required settings without leaking passwords", () => {
  assert.equal(readEmailConfig({}).enabled, false);
  assert.throws(() => readEmailConfig({ EMAIL_ENABLED: "true" }), /SMTP_HOST/);
  assert.throws(() => readEmailConfig({ ...environment, EMAIL_FROM: "user@example.com\r\nBcc: injected@example.com" }), /single email/);
  assert.throws(() => readEmailConfig({ ...environment, FRONTEND_BASE_URL: "javascript:alert(1)" }), /HTTP/);
  assert.throws(() => readEmailConfig({ ...environment, SMTP_PORT: "25" }));
  assert.equal(readEmailConfig({ ...environment, SMTP_PASSWORD: " with whitespace " }).password, " with whitespace ");
});

test("both Zoho ports enforce TLS and disable file/URL loading", () => {
  assert.equal(smtpOptions(config).secure, true);
  assert.equal(smtpOptions({ ...config, port: 587 }).secure, false);
  assert.equal(smtpOptions({ ...config, port: 587 }).requireTLS, true);
  assert.equal(smtpOptions(config).tls.rejectUnauthorized, true);
  assert.equal(smtpOptions(config).forceAuth, true);
  assert.equal(smtpOptions(config).disableFileAccess, true);
  assert.equal(smtpOptions(config).disableUrlAccess, true);
});

test("minimal beta copy distinguishes pending, re-request, approved and revoked", () => {
  const pending = createEmailMessage(event(), config, environment.FRONTEND_BASE_URL)!;
  assert.match(pending.text, /not approved yet/);
  assert.match(pending.text, /https:\/\/app.example.com\/\?waitlist=open/);
  assert.match(createEmailMessage(event({ payload: { reapplication: true } }), config, environment.FRONTEND_BASE_URL)!.subject, /new beta request/);
  const approved = createEmailMessage(event({ kind: "beta.approved" }), config, environment.FRONTEND_BASE_URL)!;
  assert.match(approved.text, /No purchase is required/);
  const revoked = createEmailMessage(event({ kind: "beta.revoked" }), config, environment.FRONTEND_BASE_URL)!;
  assert.match(revoked.text, /paid subscription is unchanged/);
  assert.match(revoked.text, /new request/);
  assert.equal(createEmailMessage(event({ recipient_email: null }), config, environment.FRONTEND_BASE_URL), null);
});

test("bug reports cannot select recipients or inject HTML/headers", () => {
  const report = createEmailMessage(event({ kind: "issue.reported", audience: "admin", payload: {
    title: '<img src=x onerror="alert(1)">', description: "<script>bad()</script>",
    reporterEmail: "victim@example.com\r\nBcc: injected@example.com", to: "victim@example.com",
    pagePath: "javascript:alert(1)", browserContext: { secret: "private-browser-data" },
  } }), config, environment.FRONTEND_BASE_URL)!;
  assert.equal(report.to, "support@example.com");
  assert.equal(report.replyTo, "mail@example.com");
  assert.equal(report.subject, "New issue report");
  assert.doesNotMatch(report.html, /<script>|<img|href="javascript/);
  assert.match(report.html, /&lt;script&gt;/);
  assert.doesNotMatch(report.text, /private-browser-data/);
});

test("Nodemailer renders multipart mail locally without contacting SMTP", async () => {
  const content = createEmailMessage(event(), config, environment.FRONTEND_BASE_URL)!;
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const result = await transport.sendMail({ from: config.from, ...content });
  const raw = result.message.toString();
  assert.match(raw, /multipart\/alternative/);
  assert.match(raw, /Content-Type: text\/plain/);
  assert.match(raw, /Content-Type: text\/html/);
});

test("SMTP errors are classified without retaining sensitive response text", () => {
  assert.deepEqual(classifyEmailError({ responseCode: 451, message: environment.SMTP_PASSWORD }), { code: "smtp_451", permanent: false });
  assert.deepEqual(classifyEmailError({ responseCode: 550 }), { code: "smtp_550", permanent: true });
  assert.deepEqual(classifyEmailError({ code: "EAUTH" }), { code: "EAUTH", permanent: true });
  assert.deepEqual(classifyEmailError({ code: environment.SMTP_PASSWORD }), { code: "email_delivery_error", permanent: false });
});

test("worker sends, skips superseded/invalid recipients, retries failures, and respects disabled mode", async () => {
  const messages = [event({ id: "sent" }), event({ id: "stale" }), event({ id: "missing", recipient_email: null }), event({ id: "retry" })];
  const finished: string[] = [];
  const failed: string[] = [];
  const sent: string[] = [];
  const queue: EmailQueue = {
    claim: async () => messages.shift() ?? null,
    isCurrent: async (message) => message.id !== "stale",
    finish: async (message, status) => { finished.push(`${message.id}:${status}`); },
    fail: async (message, code, permanent) => { failed.push(`${message.id}:${code}:${permanent}`); },
  };
  const sender = { send: async (id: string) => {
    if (id === "retry") throw { responseCode: 451, response: "private response" };
    sent.push(id);
  } };
  await new EmailWorker(queue, sender, { ...config, enabled: false }, environment.FRONTEND_BASE_URL).runOnce();
  assert.equal(messages.length, 4);
  await new EmailWorker(queue, sender, config, environment.FRONTEND_BASE_URL).runOnce();
  assert.deepEqual(sent, ["sent"]);
  assert.deepEqual(finished, ["sent:sent", "stale:skipped", "missing:skipped"]);
  assert.deepEqual(failed, ["retry:smtp_451:false"]);
});
