# Database

Postgres migrations live in `db/migrations`.

`001_initial_postgres_schema.sql` covers the first persistence slice for the current app:

- `app_users` stores the authenticated identity from Auth0
- `user_problem_progress` stores bookmarked and practiced flags per user/problem
- `practice_sessions` stores the per-user session envelope for a problem
- `practice_stage_drafts` stores notes and completion state for each stage

`002_judge_reference_vectors.sql` adds the vector store used by judge coverage:

- enables `pgvector`
- creates `judge_reference_chunks`
- stores preferred-solution chunks, rubric checks, and anti-pattern vectors
- indexes embeddings with cosine HNSW search

`003_practice_stage_diagrams.sql` adds drawpad persistence:

- adds `diagram_json` to `practice_stage_drafts`
- stores the High-level Design drawpad nodes and connectors with the stage draft

`004_stage_editorials.sql` adds protected editorial storage:

- stores one editorial per `problem_id` and `stage_id`
- tracks creating and updating users from Auth0-backed app users
- keeps editorial HTML out of the frontend bundle

`013_stage_editorial_diagrams.sql` adds reference solution diagrams:

- adds `diagram_json` to `stage_editorials`
- stores read-only high-level design architecture diagrams with protected solutions

`005_billing_onboarding.sql` adds the first SaaS billing slice:

- stores onboarding profile answers per user
- stores one explicit billing account row per user, defaulting to Free
- maps app users to Razorpay customer IDs
- stores paid subscription state synced from Razorpay webhooks
- tracks monthly AI hint and validation usage events

`006_razorpay_billing_rename.sql` keeps local databases compatible if the billing slice was applied before the Razorpay switch.

`007_plus_pro_plan_tiers.sql` converts the paid plan enum to Plus and Pro.

`009_app_user_profile_metadata.sql` adds searchable user profile metadata:

- stores username and picture URL alongside email/display name
- tracks `last_seen_at`
- indexes email and username for admin lookup

`010_user_billing_account_summary.sql` adds an admin lookup view:

- shows each app user with effective plan tier
- shows monthly AI quota used and remaining
- includes subscription and profile identifiers for easier support lookup

`011_user_billing_accounts.sql` backfills and enforces explicit billing accounts:

- creates `user_billing_accounts` for existing databases
- inserts a Free billing account row for every existing user without one
- keeps active paid subscriptions reflected as subscription-sourced accounts
- refreshes `user_billing_account_summary` to read from the explicit account table

`016_analytics_events.sql` adds first-party beta analytics storage:

- stores explicit frontend UI events in `analytics_events`
- keeps anonymous/session IDs separate from app users for the initial beta slice
- indexes event name, session, and route path for funnel/debugging queries

`017_beta_waitlist.sql` adds beta membership and temporary access storage:

- binds each waitlist membership to one authenticated app user
- stores pending memberships plus approval, optional access expiration, and revocation timestamps
- keeps beta grants separate from billing accounts and Razorpay subscriptions

`018_beta_waitlist_manual_approval.sql` safely upgrades an already-applied beta waitlist migration:

- makes access start nullable until approval
- records approval time and approving app user for audit
- moves memberships created by the early auto-approval flow back to pending

`019_beta_waitlist_application_details.sql` adds constrained waitlist application details:

- stores role, experience level, and primary goal on the membership
- permits existing memberships to keep all three fields empty
- requires submitted detail sets to use supported values

`020_beta_waitlist_revocation_audit.sql` adds revocation audit ownership:

- records the administrator who revoked an approved beta grant
- preserves compatibility with memberships revoked before the audit field existed

`021_beta_waitlist_rerequest_history.sql` enables safe re-application:

- archives the previous approved and revoked membership cycle
- lets a revoked user submit a fresh pending application without losing audit history

`022_transactional_email_outbox.sql` adds durable email delivery:

- depends on `014_issue_reports.sql` and beta migrations through `021`
- captures new beta request, approval, revocation, re-request, and issue-report events in the same database transaction
- stores independent user/admin jobs with retry and lease state; repeated edits/actions do not send duplicate notices
- queues future events even while SMTP delivery is disabled, without backfilling existing records or changing access
- see [Zoho configuration and queue operations](../src/modules/email/README.md)

To apply the schema with `psql`:

```bash
psql "$DATABASE_URL" -f db/migrations/001_initial_postgres_schema.sql
psql "$DATABASE_URL" -f db/migrations/002_judge_reference_vectors.sql
psql "$DATABASE_URL" -f db/migrations/003_practice_stage_diagrams.sql
psql "$DATABASE_URL" -f db/migrations/004_stage_editorials.sql
psql "$DATABASE_URL" -f db/migrations/005_billing_onboarding.sql
psql "$DATABASE_URL" -f db/migrations/006_razorpay_billing_rename.sql
psql "$DATABASE_URL" -f db/migrations/007_plus_pro_plan_tiers.sql
psql "$DATABASE_URL" -f db/migrations/009_app_user_profile_metadata.sql
psql "$DATABASE_URL" -f db/migrations/010_user_billing_account_summary.sql
psql "$DATABASE_URL" -f db/migrations/011_user_billing_accounts.sql
psql "$DATABASE_URL" -f db/migrations/013_stage_editorial_diagrams.sql
psql "$DATABASE_URL" -f db/migrations/014_issue_reports.sql
psql "$DATABASE_URL" -f db/migrations/016_analytics_events.sql
psql "$DATABASE_URL" -f db/migrations/017_beta_waitlist.sql
psql "$DATABASE_URL" -f db/migrations/018_beta_waitlist_manual_approval.sql
psql "$DATABASE_URL" -f db/migrations/019_beta_waitlist_application_details.sql
psql "$DATABASE_URL" -f db/migrations/020_beta_waitlist_revocation_audit.sql
psql "$DATABASE_URL" -f db/migrations/021_beta_waitlist_rerequest_history.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/022_transactional_email_outbox.sql
```

The backend now upserts `app_users`, `user_problem_progress`, and `practice_sessions` from authenticated API calls under `/v1/persistence/*`. Billing, onboarding, and beta membership tables are written by `/v1/billing/*`, `/v1/onboarding/*`, `/v1/beta/*`, and Razorpay webhooks. Frontend analytics events are written by `/v1/analytics/events`.

To seed protected stage editorials for every catalog problem:

```bash
cd backend
npm run seed:stage-editorials
```

## Judge Reference Embeddings

Preferred solution text is generated from the full frontend problem catalog and the curated judge rubrics in `src/modules/judge/references/preferred-solution.chunks.ts`.

To feed those preferred solutions into Postgres:

```bash
cd backend
npm run seed:judge-embeddings
```

The seed covers every catalog problem and every practice stage:

- `requirements`
- `core-entities`
- `api-interface`
- `data-flow`
- `high-level-design`
- `deep-dives`

The seed replaces `judge_reference_chunks` on each run so stale vectors are removed when rubrics change.

The seed script requires:

- `DATABASE_URL`
- `EMBEDDING_PROVIDER=ollama`
- `EMBEDDING_DIMENSIONS`, defaulting to `768`
- `OLLAMA_BASE_URL`, defaulting to `http://localhost:11434`
- `OLLAMA_EMBEDDING_MODEL`, defaulting to `nomic-embed-text`

The migration defines `embedding VECTOR(768)`, so keep `EMBEDDING_DIMENSIONS=768` unless you also update the migration/table type. `nomic-embed-text` is the safest Ollama default for the current 768-dimensional table.

To seed:

```bash
ollama pull nomic-embed-text
npm run seed:judge-embeddings
```
