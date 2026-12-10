# System Design Park

A React + TypeScript + Vite practice app for system design interview prep. The project ships with a seeded library of interview-style prompts across social, storage, collaboration, commerce, infrastructure, AI, and other domains.

## Features

- 60+ seeded system design problems with `Easy`, `Medium`, and `Hard` difficulty labels
- Search, category, difficulty, and status filtering
- Random drill button for interview practice
- Public signup with immediate Free access; Plus and Pro subscriptions through Razorpay
- Bookmark and practiced state saved in the browser for Free users and synced to Postgres for Plus, Pro, and existing complimentary-access members
- Detail panel with scale targets, design focus areas, pitfalls, and follow-up variants
- A six-stage interview playground for requirements, entities, interfaces, data flow, high-level design, and deep dives
- Per-problem practice sessions saved in the browser for Free users and synced to Postgres for Plus, Pro, and existing complimentary-access members

## Project structure

- `src/features/problem-library/` contains the feature module: typed models, filtering and sorting logic, persistence hooks, and UI components
- `src/features/practice-playground/` contains the guided practice workspace and per-problem saved notes
- `src/data/problemLibrary.ts` contains the curated prompt library
- `src/shared/ui/` contains reusable presentational primitives
- `src/styles/app.css` contains the application styling

## Run locally

```bash
npm install
npm run dev
```

## Environment configuration

The frontend uses Vite environment files. Only variables prefixed with `VITE_`
are exposed to the browser bundle.

- `.env.development` contains checked-in local defaults.
- `.env.production` contains checked-in production defaults.
- `.env.local` is ignored by git and can override values on a developer machine.
  Copy `.env.local.example` to `.env.local` when local overrides are needed.
- Production hosts should set real secret-adjacent values, such as Auth0 IDs, in
  the deployment provider environment instead of committing them.

Useful scripts:

```bash
npm run dev:local
npm run build:local
npm run build:prod
```

Feature flags can be toggled per environment:

```bash
VITE_ENABLE_AUTH=true
VITE_ENABLE_BILLING=true
VITE_ENABLE_PRICING=false
VITE_ENABLE_ONBOARDING=true
VITE_ENABLE_AI_REVIEW=true
VITE_ENABLE_ANALYTICS=false
```

Signup opens Auth0 directly. Free members can immediately practice eight starter
problems and use their AI allowance. Existing Plus, Pro, and complimentary access
retain their current benefits.

`VITE_ENABLE_PRICING=false` is the default while collecting initial feedback.
It hides the Pricing navigation link and upgrade/plan-comparison actions. Direct
`/pricing` visits, legacy pricing hashes, retired beta links, and Auth0 returns to
pricing resolve to `/problems`. Locked problems keep their access restrictions
and explain that visitors can choose an unlocked starter problem. Account and AI
usage information remain available. Set this flag to `true` and rebuild when the
pricing page is ready; it does not change backend entitlements or AI allowances.

`VITE_ENABLE_BILLING=true` is the checked-in launch default. The pricing page
only offers checkout for intervals the backend marks `checkoutAvailable`.
Configure Razorpay keys and matching plan IDs on the backend; never add payment
secrets to Vite variables. If a deployment overrides billing to `false`, paid
checkout is unavailable until that override is removed and the frontend rebuilt.

The beta signup and approval screens are retired. Old `/beta`, `/waitlist`,
`/beta-approvals`, and `?waitlist=open` links resolve to the problem library while
pricing is hidden, or to pricing when it is enabled, including after Auth0 returns. Existing complimentary grants retain their original expiration
and benefits and appear as complimentary access in the account page. Previous
beta and development-notice environment flags are no longer read.

`VITE_ENABLE_ANALYTICS=true` enables first-party UI analytics. Events are sent
to the backend analytics ingestion route and stored in Postgres; do not send
notes, diagrams, answers, emails, names, or payment details as event
properties.

## Auth0 configuration

Auth0 Universal Login handles signup, sign-in, credentials, and callbacks.

```bash
VITE_AUTH0_DOMAIN=your-tenant.region.auth0.com
VITE_AUTH0_CLIENT_ID=your-spa-client-id
VITE_AUTH0_AUDIENCE=your-api-audience
VITE_AUTH0_CONNECTION=Username-Password-Authentication
```

Set `VITE_AUTH0_CONNECTION` to the database connection that should receive
password reset requests.

## Type-check and build

```bash
npm run typecheck
npm run build
```
