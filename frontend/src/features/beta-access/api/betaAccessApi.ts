import {
  billingApi,
  type BillingAccount,
  type BetaAccessStatus,
  type BetaAccessSummary,
  type BetaWaitlistExperienceLevel,
  type BetaWaitlistPrimaryGoal,
  type BetaWaitlistRole,
} from "@/features/billing/api/billingApi";
import { baseApi } from "@/shared/api/baseApi";
import { getApiErrorDetails, requestJson } from "@/shared/api/http";

export type BetaWaitlistMembershipStatus = BetaAccessStatus;

export type {
  BetaWaitlistExperienceLevel,
  BetaWaitlistPrimaryGoal,
  BetaWaitlistRole,
};

export interface BetaWaitlistApplication {
  experienceLevel: BetaWaitlistExperienceLevel;
  primaryGoal: BetaWaitlistPrimaryGoal;
  role: BetaWaitlistRole;
}

export type BetaWaitlistMembership = BetaAccessSummary;

export interface BetaWaitlistState {
  account: BillingAccount;
  membership: BetaWaitlistMembership | null;
}

export interface BetaWaitlistAdminApplication {
  membership: BetaWaitlistMembership;
  user: {
    displayName: string | null;
    email: string | null;
    id: string;
    username: string | null;
  };
}

type BetaWaitlistEnvelope = {
  data: BetaWaitlistState;
};

type BetaWaitlistApplicationsEnvelope = {
  data: {
    applications: BetaWaitlistAdminApplication[];
  };
};

export type BetaAccessApiError = {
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
): BetaAccessApiError => {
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

export const betaAccessApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    approveBetaWaitlistApplication: builder.mutation<
      BetaWaitlistState,
      string
    >({
      invalidatesTags: ["BetaApplications"],
      queryFn: async (userId) => {
        try {
          const response = await requestJson<BetaWaitlistEnvelope>(
            `/v1/beta/waitlist/${encodeURIComponent(userId)}/approve`,
            {
              method: "POST",
              requiresAuth: true,
            },
          );

          return { data: response.data };
        } catch (error) {
          return {
            error: toQueryError(
              error,
              "Unable to approve this beta application.",
            ),
          };
        }
      },
    }),
    getBetaWaitlistApplications: builder.query<
      BetaWaitlistAdminApplication[],
      void
    >({
      providesTags: ["BetaApplications"],
      queryFn: async () => {
        try {
          const response = await requestJson<BetaWaitlistApplicationsEnvelope>(
            "/v1/beta/waitlist/applications",
            {
              requiresAuth: true,
            },
          );

          return { data: response.data.applications };
        } catch (error) {
          return {
            error: toQueryError(
              error,
              "Unable to load beta applications.",
            ),
          };
        }
      },
    }),
    revokeBetaWaitlistAccess: builder.mutation<BetaWaitlistState, string>({
      invalidatesTags: ["BetaApplications"],
      queryFn: async (userId) => {
        try {
          const response = await requestJson<BetaWaitlistEnvelope>(
            `/v1/beta/waitlist/${encodeURIComponent(userId)}/revoke`,
            {
              method: "POST",
              requiresAuth: true,
            },
          );

          return { data: response.data };
        } catch (error) {
          return {
            error: toQueryError(
              error,
              "Unable to revoke this beta access grant.",
            ),
          };
        }
      },
    }),
    getBetaWaitlistState: builder.query<BetaWaitlistState, void>({
      providesTags: ["BetaAccess"],
      queryFn: async () => {
        try {
          const response = await requestJson<BetaWaitlistEnvelope>(
            "/v1/beta/waitlist/me",
            {
              requiresAuth: true,
            },
          );

          return { data: response.data };
        } catch (error) {
          return {
            error: toQueryError(
              error,
              "Unable to load your beta access status.",
            ),
          };
        }
      },
    }),
    joinBetaWaitlist: builder.mutation<
      BetaWaitlistState,
      BetaWaitlistApplication
    >({
      invalidatesTags: ["BetaAccess", "BillingAccount"],
      onQueryStarted: async (_argument, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;

          dispatch(
            billingApi.util.upsertQueryData(
              "getBillingAccount",
              undefined,
              data.account,
            ),
          );
        } catch {
          // The mutation error is surfaced by the calling page.
        }
      },
      queryFn: async (body) => {
        try {
          const response = await requestJson<BetaWaitlistEnvelope>(
            "/v1/beta/waitlist",
            {
              body: JSON.stringify(body),
              method: "POST",
              requiresAuth: true,
            },
          );

          return { data: response.data };
        } catch (error) {
          return {
            error: toQueryError(
              error,
              "Unable to join the beta waitlist right now.",
            ),
          };
        }
      },
    }),
  }),
});

export const {
  useApproveBetaWaitlistApplicationMutation,
  useGetBetaWaitlistApplicationsQuery,
  useGetBetaWaitlistStateQuery,
  useJoinBetaWaitlistMutation,
  useRevokeBetaWaitlistAccessMutation,
} = betaAccessApi;
