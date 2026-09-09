# Transactional email (Zoho Mail)

Email is **disabled by default**. Credentials belong only in the backend's secret environment settings, never in `VITE_*`, source control, frontend code, or logs.

## Events

| Event | Recipient | Behavior |
| --- | --- | --- |
| New beta request or re-request | Applicant and `EMAIL_ADMIN_TO` | Receipt explicitly says approval is pending; admin receives a review link. |
| Beta approved | Applicant | Plus beta access notice; includes an end date when configured. |
| Beta revoked | Applicant | Access-ended notice with a link to request again; separate paid access is unaffected. |
| New issue/bug report | `EMAIL_SUPPORT_TO` (defaults to admin inbox) | Report reference, category, description, page and contact details. |

Bug-report contact addresses are unverified and used only as Reply-To, never as an automatic delivery destination. Anonymous reporters receive the existing in-app confirmation, not an email receipt. Raw browser context is not included. Beta recipient addresses are snapshots of the account's contact email at the time of the event, not proof of identity or permission; missing/invalid addresses are recorded as skipped. The previously identified beta approval authorization issue must still be addressed before external launch.

This flow does not send marketing messages, password-reset/verification mail (Auth0 owns those), automatic expiry reminders, or issue-resolution notices (there is no resolution workflow yet).

## Setup

1. Apply `db/migrations/022_transactional_email_outbox.sql` **after** the existing issue-report migration `014` and beta migrations `017`–`021`. Do not re-run earlier migrations on an existing deployment. Migration 022 captures future events only; it does not backfill old users or change access.
2. In [Zoho Mail's SMTP settings](https://www.zoho.com/mail/help/zoho-smtp.html), copy the exact host shown for the mailbox's account type and data center. Do not assume the `.com` region. Zoho documents port 465 for implicit TLS and 587 for STARTTLS; both are supported with mandatory TLS and certificate validation.
3. Set the backend values below. The sender must match the authenticated Zoho mailbox or an allowed alias. Use a Zoho application-specific password where required, including accounts with two-factor authentication. Configure the sending domain's [SPF](https://www.zoho.com/mail/help/adminconsole/spf-configuration.html) and [DKIM](https://www.zoho.com/mail/help/adminconsole/dkim-configuration.html) through Zoho before checking real inbox/spam placement.

```dotenv
EMAIL_ENABLED=true
SMTP_HOST=<exact host from Zoho>
SMTP_PORT=465
SMTP_USER=<full Zoho mailbox address>
SMTP_PASSWORD=<application-specific password from secret settings>
EMAIL_FROM=<mailbox or allowed alias>
EMAIL_FROM_NAME=System Design Park
EMAIL_REPLY_TO=<support mailbox>
EMAIL_ADMIN_TO=<beta review inbox>
EMAIL_SUPPORT_TO=<bug report inbox>
FRONTEND_BASE_URL=https://your-app.example.com
```

`DATABASE_URL` must also be configured. `EMAIL_REPLY_TO` defaults to the sender; `EMAIL_SUPPORT_TO` defaults to the admin inbox. Recipient settings accept one plain email address each, not a comma-separated list.

4. Run `npm run email:verify` from `backend`. This checks SMTP connectivity and authentication **without sending email**. It does not prove that Zoho permits the chosen sender alias or that mail reaches an inbox.
5. Start/restart the API normally (`npm run build && npm start`). When enabled, the API runs the outbox worker. No separate cron service is needed on an always-running Node server. Request-scoped/serverless runtimes that suspend background work need a continuously running worker before delivery can be relied on.
6. With a controlled test account, exercise request → approval → revoke → re-request and submit a bug report. Check received messages, sender/Reply-To, links, spam placement, and the outbox. SMTP acceptance is not proof of inbox delivery; bounces arrive at your Zoho mailbox.

## Reliability and operations

Database triggers write the event in the **same transaction** as the beta state change or issue report. SMTP is never called inside an API request. Repeated edits/approve/revoke calls do not create new events; re-requests do. Applying the migration starts queuing even while `EMAIL_ENABLED=false`; enabling delivery later drains the backlog. There is no SMTP dependency for saving a request or report.

The worker attempts up to five messages per 15-second poll per API process. Database leases prevent simultaneous claims, recover abandoned jobs after five minutes, and protect against stale workers updating reclaimed jobs. Temporary failures retry with bounded backoff (1, 4, 16, then 60 minutes), up to five attempts. Permanent SMTP failures are marked failed. Shutdown waits for the active send before closing the database. Undelivered beta notices are skipped when their application cycle/state has been superseded or the approved access has expired.

SMTP does not offer exactly-once delivery: a crash after Zoho accepts mail but before the database records success can cause a duplicate. A stable Message-ID is reused on retry; no exactly-once guarantee is made. A membership can also change after the worker's final state check, so the app remains the source of truth for access.

Monitor queue counts and oldest pending age, plus failed/skipped records:

```sql
SELECT status, count(*), min(created_at) AS oldest
FROM email_outbox GROUP BY status;

SELECT id, kind, status, attempts, last_error, created_at
FROM email_outbox WHERE status IN ('failed', 'skipped') ORDER BY created_at DESC;
```

Error fields/logs contain safe codes, not SMTP responses, credentials, addresses or message bodies. The outbox itself contains contact/report snapshots: restrict database access and include it in your retention policy. Deleting the underlying account/report cascades to its queue records. Successful records remain for troubleshooting until explicitly pruned under that policy.

After correcting an error, retry **only a reviewed, specific failed message** (never blindly reset the entire queue):

```sql
UPDATE email_outbox
SET status = 'pending', attempts = 0, available_at = now(),
    locked_at = NULL, lease_token = NULL, last_error = NULL, updated_at = now()
WHERE id = '<reviewed-message-uuid>' AND status = 'failed';
```

The bug-report endpoint is public. This implementation prevents arbitrary-recipient email abuse, but edge-level rate limits/anti-bot controls are still needed before broad public traffic to protect the support inbox and mailbox quota.

## Tests

`npm run test:email` runs configuration, TLS, template, local MIME-rendering, and fake-delivery worker tests. No SMTP credentials or `.env` file are read by tests and no real email is sent.

Set `EMAIL_TEST_DATABASE_URL` explicitly to a **disposable PostgreSQL database** to additionally test the real migrations, domain repositories, transactional rollback, duplicate suppression, reapplication history, stale notices, retries and concurrent claims. The suite creates and removes its own randomly named schema and never reads the application's `DATABASE_URL`.
