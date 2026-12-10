import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { buildApp } from "../../src/app.js";
import { getEnv } from "../../src/config/env.js";
import type { PostgresDatabase } from "../../src/database/postgres.js";
import type { BetaWaitlistMembership, BetaWaitlistRepository } from "../../src/modules/beta/beta.repository.js";
import type {
  BillingAccountRecord, BillingAccountRepository, UsageEventRepository,
  UserSubscriptionRecord, UserSubscriptionRepository,
} from "../../src/modules/billing/billing.repository.js";
import { BillingAccessService } from "../../src/modules/billing/entitlements.js";

// No .env, database, Auth0, Razorpay, or SMTP connections are used by this suite.
const config = getEnv();
const membership = (status: BetaWaitlistMembership["status"]): BetaWaitlistMembership => ({
  status, accessExpiresAt: "2099-12-01T00:00:00.000Z",
  accessStartsAt: "2026-01-01T00:00:00.000Z", approvedAt: "2026-01-01T00:00:00.000Z",
  joinedAt: "2025-12-01T00:00:00.000Z", revokedAt: null,
  experienceLevel: null, primaryGoal: null, role: null,
});
const service = (legacy: BetaWaitlistMembership | null = null, subscription: UserSubscriptionRecord | null = null) => {
  const account: BillingAccountRecord = {
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    userId: "user", planSource: "default", planTier: "free", monthlyAiQuotaOverride: null,
  };
  return new BillingAccessService(
    { ...config, usageQuotas: { monthlyAi: { free: 10, plus: 200, pro: 600 } } },
    {
      ensureForUser: async () => account,
      syncFromSubscription: async () => ({ ...account, planTier: subscription!.planTier, planSource: "subscription" }),
    } as unknown as BillingAccountRepository,
    { findByUserId: async () => legacy } as unknown as BetaWaitlistRepository,
    { findCurrentByUserId: async () => subscription } as unknown as UserSubscriptionRepository,
    { countAiUsage: async () => 0 } as unknown as UsageEventRepository,
  );
};

test("all retired beta endpoints reject old clients without touching storage", async (t) => {
  let queries = 0;
  const database = { query: async () => { queries += 1; throw new Error("Unexpected database access"); } } as unknown as PostgresDatabase;
  const app = buildApp({ ...config, ai: { validationProvider: "rule-engine" } }, database);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const [method, path] of [
    ["GET", "/waitlist/me"], ["POST", "/waitlist"], ["GET", "/waitlist/applications"],
    ["POST", "/waitlist/user/approve"], ["POST", "/waitlist/user/revoke"],
  ]) {
    const response = await fetch(`${origin}/v1/beta${path}`, { method, headers: { Authorization: "Bearer obsolete-token" } });
    assert.equal(response.status, 410, `${method} ${path}`);
    assert.equal((await response.json()).code, "BETA_RETIRED");
  }
  const plans = await fetch(`${origin}/v1/billing/plans`);
  assert.equal(plans.status, 200);
  assert.deepEqual((await plans.json()).data.plans.map((plan: { tier: string }) => plan.tier), ["free", "plus", "pro"]);
  assert.equal(queries, 0);
});

test("new Free accounts use AI and starter problems immediately without an application", async () => {
  const access = service();
  const account = await access.assertCanUseAi("user");
  assert.equal(account.plan.tier, "free");
  assert.equal(account.usage.monthlyAi.remaining, 10);
  assert.equal(account.betaAccess, null);
  assert.equal(await access.assertCanAccessProblem({ userId: "user", problemId: "url-shortener" }), null);
  await assert.rejects(access.assertCanAccessProblem({ userId: "user", problemId: "distributed-cache" }), /Upgrade to Plus or Pro/);
  await assert.rejects(access.assertCanUseCloudSync("user"), /Upgrade to Plus or Pro/);
});

for (const status of ["pending", "expired", "revoked"] as const) {
  test(`legacy ${status} applications leave Free access available without granting Plus`, async () => {
    const account = await service(membership(status)).assertCanUseAi("user");
    assert.equal(account.plan.tier, "free");
    assert.equal(account.entitlements.premiumCatalog, false);
    assert.equal(account.usage.monthlyAi.remaining, 10);
  });
}

test("existing complimentary grants keep their benefits and original dates", async () => {
  const legacy = membership("active");
  const account = await service(legacy).assertCanUseCloudSync("user");
  assert.equal(account.plan.tier, "plus");
  assert.equal(account.plan.isPaid, false);
  assert.equal(account.entitlements.editorials, true);
  assert.equal(account.entitlements.premiumCatalog, true);
  assert.equal(account.usage.monthlyAi.limit, 200);
  assert.deepEqual(account.betaAccess, legacy);
});

test("paid Pro subscriptions retain precedence over legacy complimentary grants", async () => {
  const account = await service(membership("active"), {
    status: "active", planTier: "pro", cancelAtPeriodEnd: false,
    currentPeriodStart: "2026-11-01T00:00:00.000Z", currentPeriodEnd: "2026-12-01T00:00:00.000Z",
    razorpayPlanId: "test-plan", razorpaySubscriptionId: "test-subscription", updatedAt: "2026-11-01T00:00:00.000Z",
  }).assertCanUseAdvancedReview("user");
  assert.equal(account.plan.tier, "pro");
  assert.equal(account.plan.source, "subscription");
  assert.equal(account.plan.isPaid, true);
  assert.equal(account.usage.monthlyAi.limit, 600);
});
