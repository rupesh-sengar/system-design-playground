import type { AppConfig } from "../../config/env.js";
import {
  PaymentRequiredRequestError,
  TooManyRequestsError,
} from "../../shared/http/errors.js";
import type {
  BetaWaitlistMembership,
  BetaWaitlistRepository,
} from "../beta/beta.repository.js";
import type {
  BillingAccountRecord,
  BillingAccountRepository,
  BillingPlanSource,
  PlanTier,
  UsageEventRepository,
  UsageEventType,
  UserSubscriptionRecord,
  UserSubscriptionRepository,
} from "./billing.repository.js";

export type EffectiveBillingPlanSource = BillingPlanSource | "beta";

export interface BillingAccountState {
  betaAccess: BetaWaitlistMembership | null;
  entitlements: {
    advancedReview: boolean;
    aiFeedback: boolean;
    cloudSync: boolean;
    editorials: boolean;
    premiumCatalog: boolean;
  };
  plan: {
    isPaid: boolean;
    monthlyAiQuotaOverride: number | null;
    source: EffectiveBillingPlanSource;
    tier: PlanTier;
  };
  subscription: UserSubscriptionRecord | null;
  usage: {
    monthlyAi: {
      limit: number;
      periodEnd: string | null;
      periodStart: string;
      remaining: number;
      used: number;
    };
  };
}

const PAID_ACTIVE_STATUSES = new Set(["authenticated", "active"]);
const FREE_STARTER_PROBLEM_IDS = new Set([
  "url-shortener",
  "pastebin",
  "rate-limiter",
  "autocomplete",
  "notification-service",
  "feature-flags",
  "session-store",
  "audit-log",
]);

interface AiUsagePeriod {
  end: Date | null;
  start: Date;
}

const getCalendarMonthUsagePeriod = (): AiUsagePeriod => {
  const now = new Date();

  return {
    end: null,
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
  };
};

interface EffectivePlan {
  source: EffectiveBillingPlanSource;
  tier: PlanTier;
}

const hasActivePaidSubscription = (
  subscription: UserSubscriptionRecord | null,
): subscription is UserSubscriptionRecord =>
  Boolean(
    subscription &&
      subscription.planTier !== "free" &&
      PAID_ACTIVE_STATUSES.has(subscription.status),
  );

const resolveEffectivePlan = (
  billingAccount: BillingAccountRecord,
  subscription: UserSubscriptionRecord | null,
  betaAccess: BetaWaitlistMembership | null,
): EffectivePlan => {
  if (billingAccount.planSource === "admin") {
    return {
      source: "admin",
      tier: billingAccount.planTier,
    };
  }

  if (hasActivePaidSubscription(subscription)) {
    return {
      source: "subscription",
      tier: subscription.planTier,
    };
  }

  if (betaAccess?.status === "active") {
    return {
      source: "beta",
      tier: "plus",
    };
  }

  if (billingAccount.planSource === "subscription") {
    return {
      source: "default",
      tier: "free",
    };
  }

  return {
    source: billingAccount.planSource,
    tier: billingAccount.planTier,
  };
};

const getMonthlyAiLimit = (
  config: AppConfig,
  billingAccount: BillingAccountRecord,
  tier: PlanTier,
): number => {
  return (
    billingAccount.monthlyAiQuotaOverride ?? config.usageQuotas.monthlyAi[tier]
  );
};

const parseOptionalDate = (value: string | null): Date | null => {
  if (!value) {
    return null;
  }

  const parsedDate = new Date(value);

  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
};

const resolveAiUsagePeriod = (
  tier: PlanTier,
  subscription: UserSubscriptionRecord | null,
  source: EffectiveBillingPlanSource,
): AiUsagePeriod => {
  if (tier === "free" || source !== "subscription") {
    return getCalendarMonthUsagePeriod();
  }

  const subscriptionPeriodStart = parseOptionalDate(
    subscription?.currentPeriodStart ?? null,
  );

  if (!subscriptionPeriodStart) {
    return getCalendarMonthUsagePeriod();
  }

  return {
    end: parseOptionalDate(subscription?.currentPeriodEnd ?? null),
    start: subscriptionPeriodStart,
  };
};

export class BillingAccessService {
  constructor(
    private readonly config: AppConfig,
    private readonly billingAccountRepository: BillingAccountRepository,
    private readonly betaWaitlistRepository: BetaWaitlistRepository,
    private readonly subscriptionRepository: UserSubscriptionRepository,
    private readonly usageEventRepository: UsageEventRepository,
  ) {}

  async getAccountState(userId: string): Promise<BillingAccountState> {
    let billingAccount = await this.billingAccountRepository.ensureForUser(
      userId,
    );
    const [betaAccess, subscription] = await Promise.all([
      this.betaWaitlistRepository.findByUserId(userId),
      this.subscriptionRepository.findCurrentByUserId(userId),
    ]);
    const hasActiveSubscription = hasActivePaidSubscription(subscription);

    if (
      subscription &&
      billingAccount.planSource !== "admin" &&
      ((hasActiveSubscription &&
        (billingAccount.planTier !== subscription.planTier ||
          billingAccount.planSource !== "subscription")) ||
        (!hasActiveSubscription &&
          billingAccount.planSource === "subscription"))
    ) {
      billingAccount =
        await this.billingAccountRepository.syncFromSubscription({
          planTier: subscription.planTier,
          status: subscription.status,
          userId,
        });
    }

    const effectivePlan = resolveEffectivePlan(
      billingAccount,
      subscription,
      betaAccess,
    );
    const { source, tier } = effectivePlan;
    const monthlyAiLimit = getMonthlyAiLimit(
      this.config,
      billingAccount,
      tier,
    );
    const aiUsagePeriod = resolveAiUsagePeriod(tier, subscription, source);
    const monthlyAiUsed = await this.usageEventRepository.countAiUsage({
      periodEnd: aiUsagePeriod.end,
      periodStart: aiUsagePeriod.start,
      userId,
    });
    const hasPaidFeatures = tier !== "free";
    const isPaid = hasPaidFeatures && source !== "beta";

    return {
      betaAccess,
      entitlements: {
        advancedReview: tier === "pro",
        aiFeedback: monthlyAiLimit > 0,
        cloudSync: hasPaidFeatures,
        editorials: hasPaidFeatures,
        premiumCatalog: hasPaidFeatures,
      },
      plan: {
        isPaid,
        monthlyAiQuotaOverride: billingAccount.monthlyAiQuotaOverride,
        source,
        tier,
      },
      subscription,
      usage: {
        monthlyAi: {
          limit: monthlyAiLimit,
          periodEnd: aiUsagePeriod.end?.toISOString() ?? null,
          periodStart: aiUsagePeriod.start.toISOString(),
          remaining: Math.max(0, monthlyAiLimit - monthlyAiUsed),
          used: monthlyAiUsed,
        },
      },
    };
  }

  async assertCanUseCloudSync(userId: string): Promise<BillingAccountState> {
    const accountState = await this.getAccountState(userId);

    if (!accountState.entitlements.cloudSync) {
      throw new PaymentRequiredRequestError(
        "Upgrade to Plus or Pro to save progress and practice sessions to your account.",
      );
    }

    return accountState;
  }

  async assertCanReadEditorials(userId: string): Promise<BillingAccountState> {
    const accountState = await this.getAccountState(userId);

    if (!accountState.entitlements.editorials) {
      throw new PaymentRequiredRequestError(
        "Upgrade to Plus or Pro to read stage editorials.",
      );
    }

    return accountState;
  }

  async assertCanAccessProblem(input: {
    problemId: string;
    userId: string;
  }): Promise<BillingAccountState | null> {
    if (FREE_STARTER_PROBLEM_IDS.has(input.problemId)) {
      return null;
    }

    const accountState = await this.getAccountState(input.userId);

    if (!accountState.entitlements.premiumCatalog) {
      throw new PaymentRequiredRequestError(
        "Upgrade to Plus or Pro to access the full problem catalog.",
      );
    }

    return accountState;
  }

  async assertCanUseAi(userId: string): Promise<BillingAccountState> {
    const accountState = await this.getAccountState(userId);

    if (!accountState.entitlements.aiFeedback) {
      throw new PaymentRequiredRequestError(
        "Upgrade to Plus or Pro to enable AI feedback.",
      );
    }

    if (accountState.usage.monthlyAi.remaining <= 0) {
      throw new TooManyRequestsError(
        "Monthly AI feedback quota reached. Upgrade or wait for the quota reset.",
      );
    }

    return accountState;
  }

  async assertCanUseAdvancedReview(userId: string): Promise<BillingAccountState> {
    const accountState = await this.getAccountState(userId);

    if (!accountState.entitlements.advancedReview) {
      throw new PaymentRequiredRequestError(
        "Upgrade to Pro to review the full design across all stages.",
      );
    }

    if (!accountState.entitlements.aiFeedback) {
      throw new PaymentRequiredRequestError(
        "Upgrade to Pro to enable advanced AI review.",
      );
    }

    if (accountState.usage.monthlyAi.remaining <= 0) {
      throw new TooManyRequestsError(
        "Monthly AI feedback quota reached. Upgrade or wait for the quota reset.",
      );
    }

    return accountState;
  }

  async recordAiUsage(input: {
    eventType: UsageEventType;
    metadata?: Record<string, unknown>;
    userId: string;
  }): Promise<void> {
    await this.usageEventRepository.record({
      eventType: input.eventType,
      userId: input.userId,
      ...(input.metadata ? { metadata: input.metadata } : {}),
    });
  }
}
