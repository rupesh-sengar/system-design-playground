import { baseApi } from "@/shared/api/baseApi";
import { getApiErrorDetails, requestJson } from "@/shared/api/http";

export type PlanTier = "free" | "plus" | "pro";
export type BillingInterval = "monthly" | "yearly";

// Historical grant metadata remains compatible with existing billing accounts.
export type BetaAccessStatus = "active" | "expired" | "pending" | "revoked";
export type BetaWaitlistRole =
  | "engineering_manager"
  | "other"
  | "product_manager"
  | "software_engineer"
  | "student";
export type BetaWaitlistExperienceLevel =
  | "junior"
  | "learning"
  | "mid"
  | "senior"
  | "staff_plus";
export type BetaWaitlistPrimaryGoal =
  | "architecture_practice"
  | "interview_preparation"
  | "other"
  | "skill_development"
  | "team_training";

export interface BetaAccessSummary {
  accessExpiresAt: string | null;
  accessStartsAt: string | null;
  approvedAt: string | null;
  experienceLevel: BetaWaitlistExperienceLevel | null;
  joinedAt: string;
  primaryGoal: BetaWaitlistPrimaryGoal | null;
  revokedAt: string | null;
  role: BetaWaitlistRole | null;
  status: BetaAccessStatus;
}

export interface BillingPlanPrice {
  amountMinor: number;
  checkoutAvailable: boolean;
  currency: "INR";
  interval: BillingInterval;
}

export interface BillingPlan {
  entitlements: {
    advancedReview: boolean;
    aiFeedback: boolean;
    cloudSync: boolean;
    editorials: boolean;
    premiumCatalog: boolean;
  };
  isPaid: boolean;
  label: string;
  prices: BillingPlanPrice[];
  rank: number;
  tier: PlanTier;
  usageQuotas: {
    monthlyAi: number;
  };
}

export interface BillingAccount {
  betaAccess: BetaAccessSummary | null;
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
    source: "admin" | "beta" | "default" | "subscription";
    tier: PlanTier;
  };
  subscription: {
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string | null;
    currentPeriodStart: string | null;
    planTier: PlanTier;
    razorpayPlanId: string | null;
    razorpaySubscriptionId: string | null;
    status: string;
    updatedAt: string;
  } | null;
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

type BillingAccountEnvelope = {
  data: BillingAccount;
};

type BillingPlansEnvelope = {
  data: {
    plans: BillingPlan[];
  };
};

type UrlEnvelope = {
  data: {
    url: string;
  };
};

export interface RazorpayCheckoutOptions {
  description: string;
  key: string;
  name: string;
  notes: Record<string, string>;
  prefill: {
    email?: string;
    name?: string;
  };
  subscription_id: string;
  theme: {
    color: string;
  };
}

type CheckoutEnvelope = {
  data: {
    checkout: RazorpayCheckoutOptions;
  };
};

type RtkQueryCustomError = {
  error: string;
  data: {
    error: string;
    kind: ReturnType<typeof getApiErrorDetails>["kind"];
    retryable: boolean;
    statusCode: number | null;
  };
  status: "CUSTOM_ERROR";
};

const toQueryError = (
  error: unknown,
  fallbackMessage: string,
): RtkQueryCustomError => {
  const details = getApiErrorDetails(error, fallbackMessage);

  return {
    error: details.message,
    data: {
      error: details.message,
      kind: details.kind,
      retryable: details.retryable,
      statusCode: details.statusCode,
    },
    status: "CUSTOM_ERROR",
  };
};

export const billingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    createBillingPortalSession: builder.mutation<
      UrlEnvelope,
      {
        returnPath?: string;
      }
    >({
      queryFn: async (body) => {
        try {
          const response = await requestJson<UrlEnvelope>(
            "/v1/billing/customer-portal",
            {
              body: JSON.stringify(body),
              method: "POST",
              requiresAuth: true,
            },
          );

          return { data: response };
        } catch (error) {
          return {
            error: toQueryError(error, "Unable to open billing portal."),
          };
        }
      },
    }),
    createCheckoutSession: builder.mutation<
      CheckoutEnvelope,
      {
        interval: "monthly" | "yearly";
        plan: "plus" | "pro";
        returnPath?: string;
      }
    >({
      queryFn: async (body) => {
        try {
          const response = await requestJson<CheckoutEnvelope>(
            "/v1/billing/checkout-session",
            {
              body: JSON.stringify(body),
              method: "POST",
              requiresAuth: true,
            },
          );

          return { data: response };
        } catch (error) {
          return {
            error: toQueryError(error, "Unable to start checkout."),
          };
        }
      },
    }),
    getBillingPlans: builder.query<BillingPlan[], void>({
      providesTags: ["BillingPlans"],
      queryFn: async () => {
        try {
          const response = await requestJson<BillingPlansEnvelope>(
            "/v1/billing/plans",
          );

          return { data: response.data.plans };
        } catch (error) {
          return {
            error: toQueryError(error, "Unable to load billing plans."),
          };
        }
      },
    }),
    verifyRazorpaySubscription: builder.mutation<
      BillingAccountEnvelope,
      {
        razorpayPaymentId: string;
        razorpaySignature: string;
        razorpaySubscriptionId: string;
      }
    >({
      invalidatesTags: ["BillingAccount"],
      queryFn: async (body) => {
        try {
          const response = await requestJson<BillingAccountEnvelope>(
            "/v1/billing/verify-subscription",
            {
              body: JSON.stringify(body),
              method: "POST",
              requiresAuth: true,
            },
          );

          return { data: response };
        } catch (error) {
          return {
            error: toQueryError(error, "Unable to verify payment."),
          };
        }
      },
    }),
    getBillingAccount: builder.query<BillingAccount, void>({
      providesTags: ["BillingAccount"],
      queryFn: async () => {
        try {
          const response = await requestJson<BillingAccountEnvelope>(
            "/v1/billing/me",
            {
              requiresAuth: true,
            },
          );

          return { data: response.data };
        } catch (error) {
          return {
            error: toQueryError(error, "Unable to load billing account."),
          };
        }
      },
    }),
  }),
});

export const {
  useCreateBillingPortalSessionMutation,
  useCreateCheckoutSessionMutation,
  useGetBillingPlansQuery,
  useGetBillingAccountQuery,
  useVerifyRazorpaySubscriptionMutation,
} = billingApi;
