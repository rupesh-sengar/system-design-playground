# Backend

Express + TypeScript backend for the System Design Platform. The AI stack uses DeepSeek for coaching and optional structured validation, with a rule-engine validation fallback.

## Endpoints

- `GET /healthz`
- `POST /v1/ai/validate-design`
- `POST /v1/ai/generate-hints`
- `GET /v1/persistence/problem-progress`
- `PUT /v1/persistence/problem-progress/:problemId`
- `DELETE /v1/persistence/problem-progress`
- `GET /v1/persistence/practice-sessions/:problemId`
- `PUT /v1/persistence/practice-sessions/:problemId`
- `DELETE /v1/persistence/practice-sessions/:problemId`
- `GET /v1/editorials/:problemId/:stageId`
- `PUT /v1/editorials/:problemId/:stageId`
- `GET /v1/billing/me`
- `POST /v1/billing/checkout-session`
- `POST /v1/billing/verify-subscription`
- `POST /v1/billing/customer-portal`
- `POST /v1/billing/webhook`
- `GET /v1/beta/waitlist/me`
- `POST /v1/beta/waitlist`
- `GET /v1/beta/waitlist/applications`
- `POST /v1/beta/waitlist/:userId/approve`
- `POST /v1/beta/waitlist/:userId/revoke`
- `GET /v1/onboarding/me`
- `PUT /v1/onboarding/me`

`/v1/ai/*`, `/v1/persistence/*`, `/v1/editorials/*`, `/v1/billing/*`, `/v1/beta/*`, and `/v1/onboarding/*` expect a valid Auth0 bearer token when `AUTH0_DOMAIN` and `AUTH0_AUDIENCE` are configured. `POST /v1/billing/webhook` uses Razorpay webhook signature verification instead of Auth0. Editorial reads require `read:all` or `commitly:readall`; editorial writes require `create:all` or `commitly:writeall`. Beta approvals accept those write permissions or an exact email in `BETA_WAITLIST_APPROVER_EMAILS`; the access token must expose the email claim (plain or namespaced).

## Run locally

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

The service can boot without an API key, but DeepSeek-backed AI routes will return `503` until `DEEPSEEK_API_KEY` is configured.

Persistent storage routes also require `DATABASE_URL`.

## Email notifications (Zoho Mail)

Beta request/re-request receipts, approval and revocation notices, admin request alerts, and bug-report inbox alerts use a transactional PostgreSQL outbox and Zoho-compatible SMTP. Delivery is disabled by default; configure backend-only SMTP secrets and apply migration `022` before enabling it. The regular API process runs the background delivery worker.

See [email setup, supported events, retries and tests](src/modules/email/README.md). `npm run email:verify` checks SMTP authentication without sending a message; `npm run test:email` uses local/fake delivery only.

Judge reference embedding seeding requires Postgres with `pgvector` and Ollama. Use an Ollama embedding model that matches the 768-dimensional vector table, such as `nomic-embed-text`.

## CORS

Set `CORS_ORIGIN` to a comma-separated allowlist for browser clients:

```bash
CORS_ORIGIN=http://localhost:5173,https://app.example.com
```

`CORS_ORIGIN` is still supported as a backward-compatible fallback and also accepts comma-separated values.

## Auth0 JWT validation

Set these env vars to protect the AI routes with Auth0:

```bash
AUTH0_DOMAIN=your-tenant.us.auth0.com
AUTH0_AUDIENCE=https://your-api-identifier
AUTH0_REQUIRED_SCOPE=read:ai
DATABASE_URL=postgres://...
```

If `AUTH0_REQUIRED_SCOPE` is provided, the token must include that scope as well.

## Postgres schema

Postgres migrations live in `db/migrations`.

`001_initial_postgres_schema.sql` creates:

- `app_users`
- `user_problem_progress`
- `practice_sessions`
- `practice_stage_drafts`

`002_judge_reference_vectors.sql` creates `judge_reference_chunks` for preferred-solution embeddings and enables `pgvector`.

`003_practice_stage_diagrams.sql` adds `diagram_json` for saved drawpad diagrams.
`004_stage_editorials.sql` creates `stage_editorials` for protected per-problem, per-stage editorial content.
`005_billing_onboarding.sql` creates onboarding profiles, Razorpay customer/subscription records, and monthly usage events.
`006_razorpay_billing_rename.sql` renames the early billing columns if the previous billing migration was already applied locally.
`007_plus_pro_plan_tiers.sql` converts the paid plan enum to Plus and Pro.
`017_beta_waitlist.sql` stores pending, user-bound beta waitlist memberships and optional approved Plus access expiration without creating billing subscriptions.
`018_beta_waitlist_manual_approval.sql` upgrades early beta memberships to the manual-approval lifecycle and returns previously auto-approved entries to pending.
`019_beta_waitlist_application_details.sql` stores the role, experience level, and primary goal submitted with a waitlist application.
`020_beta_waitlist_revocation_audit.sql` records the administrator who revoked beta access.
`021_beta_waitlist_rerequest_history.sql` archives revoked access cycles before a user submits a new pending request.
`022_transactional_email_outbox.sql` queues email atomically with beta state changes and issue reports. It also requires `014_issue_reports.sql` to have been applied.

Apply them with:

```bash
cd backend
psql "$DATABASE_URL" -f db/migrations/001_initial_postgres_schema.sql
psql "$DATABASE_URL" -f db/migrations/002_judge_reference_vectors.sql
psql "$DATABASE_URL" -f db/migrations/003_practice_stage_diagrams.sql
psql "$DATABASE_URL" -f db/migrations/004_stage_editorials.sql
psql "$DATABASE_URL" -f db/migrations/005_billing_onboarding.sql
psql "$DATABASE_URL" -f db/migrations/006_razorpay_billing_rename.sql
psql "$DATABASE_URL" -f db/migrations/007_plus_pro_plan_tiers.sql
psql "$DATABASE_URL" -f db/migrations/017_beta_waitlist.sql
psql "$DATABASE_URL" -f db/migrations/018_beta_waitlist_manual_approval.sql
psql "$DATABASE_URL" -f db/migrations/019_beta_waitlist_application_details.sql
psql "$DATABASE_URL" -f db/migrations/020_beta_waitlist_revocation_audit.sql
psql "$DATABASE_URL" -f db/migrations/021_beta_waitlist_rerequest_history.sql
```

## Billing and entitlements

Razorpay checkout is disabled until these env vars are configured:

```bash
FRONTEND_BASE_URL=http://localhost:5173
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
RAZORPAY_PLAN_PLUS_MONTHLY=plan_...
RAZORPAY_PLAN_PLUS_YEARLY=plan_...
RAZORPAY_PLAN_PRO_MONTHLY=plan_...
RAZORPAY_PLAN_PRO_YEARLY=plan_...
MONTHLY_AI_FREE_QUOTA=10
MONTHLY_AI_PLUS_QUOTA=200
MONTHLY_AI_PRO_QUOTA=600
```

`POST /v1/billing/checkout-session` creates a Razorpay subscription and returns Checkout options. The frontend opens Razorpay Checkout, then sends `razorpay_payment_id`, `razorpay_subscription_id`, and `razorpay_signature` to `POST /v1/billing/verify-subscription`. Subscription state is also synced from Razorpay webhooks.

AI hints and validations are quota-gated through `/v1/ai/*`. Free users use the free monthly quota; effective Plus and Pro access uses the configured quota for that tier.

## Beta waitlist access

Authenticated users can join through `POST /v1/beta/waitlist` and inspect their membership through `GET /v1/beta/waitlist/me`. The join body requires `role`, `experienceLevel`, and `primaryGoal`:

```json
{
  "role": "software_engineer",
  "experienceLevel": "mid",
  "primaryGoal": "interview_preparation"
}
```

Supported roles are `software_engineer`, `engineering_manager`, `student`, `product_manager`, and `other`. Supported experience levels are `learning`, `junior`, `mid`, `senior`, and `staff_plus`. Supported goals are `interview_preparation`, `skill_development`, `architecture_practice`, `team_training`, and `other`.

Joining is idempotent, binds the membership to the authenticated app user, and creates a stable pending membership without granting Plus access. A repeat submission updates application details while the membership remains pending. After revocation, a new submission archives the previous access cycle and creates a fresh pending request; it never auto-approves or extends access.

Both endpoints return `{ data: { account, membership } }`. `membership` is `null` before joining; otherwise it includes `role`, `experienceLevel`, `primaryGoal`, approval, join, and access timestamps plus a `pending`, `active`, `expired`, or `revoked` status. Application details can be `null` for memberships created before migration 019. Access timestamps are `null` while pending.

An authenticated administrator with `create:all`, `commitly:writeall`, or an email in `BETA_WAITLIST_APPROVER_EMAILS` can list pending applications and active grants through `GET /v1/beta/waitlist/applications`, approve an existing membership through `POST /v1/beta/waitlist/:userId/approve`, and revoke an approved grant through `POST /v1/beta/waitlist/:userId/revoke`. Approval and revocation record the acting administrator internally. Both operations are idempotent; approval starts access once and never extends an existing grant. Active beta accounts report an effective `plus` tier with `source: "beta"` and `isPaid: false`.

```bash
BETA_WAITLIST_ENABLED=true
BETA_WAITLIST_APPROVER_EMAILS=rupeshsengar7198@gmail.com
# Optional. Access begins at approval; leave unset for the beta duration.
BETA_PLUS_ACCESS_DAYS=30
```

Joining never approves or extends a membership. Repeated approval leaves active or expired grants unchanged, while revoked grants cannot be approved directly. The user must submit a new pending request first. Revocation immediately removes beta-derived entitlements but does not affect a separate paid subscription or admin override. Effective access is resolved in this order: an admin plan override, an active paid subscription, an approved active beta membership, then the default billing account.

## AI provider

Configure DeepSeek for hints and LLM-backed validation:

```bash
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-v4-flash
AI_VALIDATION_PROVIDER=deepseek
```

To keep validation on the deterministic rubric judge while still using DeepSeek for hints, set:

```bash
AI_VALIDATION_PROVIDER=rule-engine
```

## Judge embeddings

Preferred solution chunks are generated from the full frontend problem catalog and the curated judge rubrics.

Seed or refresh their embeddings with Ollama:

```bash
cd backend
ollama pull nomic-embed-text
npm run seed:judge-embeddings
```

The seed covers every problem and all six stages, then replaces `judge_reference_chunks` so stale vectors do not survive rubric changes.

## Stage editorials

Stage editorials are stored in Postgres and served through protected `/v1/editorials/*` routes. Seed them after applying `004_stage_editorials.sql`:

```bash
cd backend
npm run seed:stage-editorials
```

The seed creates one editorial for every catalog problem and each of the six practice stages.
