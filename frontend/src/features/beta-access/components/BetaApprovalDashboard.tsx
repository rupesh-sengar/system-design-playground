import {
  BadgeCheck,
  ChevronLeft,
  Clock3,
  Loader2,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { useState } from "react";
import { buildBetaApprovalsRoute } from "@/app/router";
import { useAppAuth } from "@/features/auth/app-auth";
import { getApiErrorDetails } from "@/shared/api/http";
import {
  type BetaWaitlistExperienceLevel,
  type BetaWaitlistPrimaryGoal,
  type BetaWaitlistRole,
  useApproveBetaWaitlistApplicationMutation,
  useGetBetaWaitlistApplicationsQuery,
  useRevokeBetaWaitlistAccessMutation,
} from "../api/betaAccessApi";
import "./beta-approval-dashboard.css";

export interface BetaApprovalDashboardProps {
  onBack: () => void;
}

const BETA_WAITLIST_APPROVER_EMAILS = new Set([
  "rupeshsengar7198@gmail.com",
]);

const roleLabels: Record<BetaWaitlistRole, string> = {
  engineering_manager: "Engineering manager",
  other: "Other",
  product_manager: "Product manager",
  software_engineer: "Software engineer",
  student: "Student or new graduate",
};

const experienceLabels: Record<BetaWaitlistExperienceLevel, string> = {
  junior: "Junior · 0–2 years",
  learning: "Learning fundamentals",
  mid: "Mid-level · 3–5 years",
  senior: "Senior · 6–10 years",
  staff_plus: "Staff+ · 10+ years",
};

const goalLabels: Record<BetaWaitlistPrimaryGoal, string> = {
  architecture_practice: "Architecture practice",
  interview_preparation: "Interview preparation",
  other: "Other",
  skill_development: "Skill development",
  team_training: "Team training",
};

export const isBetaWaitlistApprover = (email: string | null): boolean =>
  Boolean(email && BETA_WAITLIST_APPROVER_EMAILS.has(email.trim().toLowerCase()));

const formatDate = (value: string): string => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const formatDetail = <TValue extends string>(
  value: TValue | null,
  labels: Record<TValue, string>,
): string => (value ? labels[value] : "Not provided");

export const BetaApprovalDashboard = ({
  onBack,
}: BetaApprovalDashboardProps) => {
  const {
    canRequestApiToken,
    isApiAuthReady,
    isAuthenticated,
    isConfigured,
    isLoading: isAuthLoading,
    login,
    userEmail,
  } = useAppAuth();
  const isAuthorized = isBetaWaitlistApprover(userEmail);
  const shouldLoadApplications = isApiAuthReady && isAuthenticated && isAuthorized;
  const {
    data: applications = [],
    error: applicationsError,
    isFetching,
    isLoading,
    refetch,
  } = useGetBetaWaitlistApplicationsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    skip: !shouldLoadApplications,
  });
  const [approveApplication, approvalState] =
    useApproveBetaWaitlistApplicationMutation();
  const [revokeAccess, revocationState] =
    useRevokeBetaWaitlistAccessMutation();
  const [approvingUserId, setApprovingUserId] = useState<string | null>(null);
  const [confirmingUserId, setConfirmingUserId] = useState<string | null>(null);
  const [confirmingRevokeUserId, setConfirmingRevokeUserId] =
    useState<string | null>(null);
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const pendingCount = applications.filter(
    ({ membership }) => membership.status === "pending",
  ).length;
  const activeCount = applications.filter(
    ({ membership }) => membership.status === "active",
  ).length;
  const applicationsErrorDetails = applicationsError
    ? getApiErrorDetails(applicationsError, "Unable to load beta applications.")
    : null;
  const approvalErrorDetails = approvalState.error
    ? getApiErrorDetails(approvalState.error, "Unable to approve this application.")
    : null;
  const revocationErrorDetails = revocationState.error
    ? getApiErrorDetails(revocationState.error, "Unable to revoke this access.")
    : null;
  const isMutating = approvalState.isLoading || revocationState.isLoading;

  const handleApprove = async (userId: string, label: string): Promise<void> => {
    setApprovingUserId(userId);
    setSuccessMessage(null);

    try {
      await approveApplication(userId).unwrap();
      setSuccessMessage(`${label} now has Beta Plus access.`);
    } catch {
      // The mutation error is rendered next to the application list.
    } finally {
      setApprovingUserId(null);
      setConfirmingUserId(null);
    }
  };

  const handleRevoke = async (userId: string, label: string): Promise<void> => {
    setRevokingUserId(userId);
    setSuccessMessage(null);

    try {
      await revokeAccess(userId).unwrap();
      setSuccessMessage(`${label}'s Beta Plus access has been revoked.`);
    } catch {
      // The mutation error is rendered next to the application list.
    } finally {
      setRevokingUserId(null);
      setConfirmingRevokeUserId(null);
    }
  };

  const renderAccessState = () => {
    if (!isConfigured || !canRequestApiToken) {
      return (
        <section className="beta-approval-state">
          <ShieldCheck aria-hidden="true" size={24} strokeWidth={2} />
          <h2>Approval dashboard unavailable</h2>
          <p>Auth0 and the API audience must be configured first.</p>
        </section>
      );
    }

    if (isAuthLoading) {
      return (
        <section className="beta-approval-state" role="status">
          <Loader2
            aria-hidden="true"
            className="beta-approval-spinner"
            size={24}
            strokeWidth={2}
          />
          <h2>Checking access</h2>
        </section>
      );
    }

    if (!isAuthenticated) {
      return (
        <section className="beta-approval-state">
          <ShieldCheck aria-hidden="true" size={24} strokeWidth={2} />
          <h2>Sign in required</h2>
          <p>This dashboard is restricted to the beta approver account.</p>
          <button
            className="primary-action beta-approval-state__action"
            type="button"
            onClick={() =>
              void login({ returnToPath: buildBetaApprovalsRoute() })
            }
          >
            Sign in
          </button>
        </section>
      );
    }

    if (!isAuthorized) {
      return (
        <section className="beta-approval-state">
          <ShieldCheck aria-hidden="true" size={24} strokeWidth={2} />
          <h2>Access restricted</h2>
          <p>This account is not authorized to review beta applications.</p>
          <button
            className="secondary-action beta-approval-state__action"
            type="button"
            onClick={onBack}
          >
            Return to problems
          </button>
        </section>
      );
    }

    return null;
  };

  const accessState = renderAccessState();

  return (
    <main className="beta-approval-page">
      <section className="beta-approval-shell" aria-labelledby="beta-approval-title">
        <header className="beta-approval-header">
          <div>
            <p className="eyebrow">Administration</p>
            <h1 id="beta-approval-title">Beta approvals</h1>
            <p>Review applications and manage Beta Plus access.</p>
          </div>
          <button
            className="secondary-action beta-approval-back"
            type="button"
            onClick={onBack}
          >
            <ChevronLeft aria-hidden="true" size={16} strokeWidth={2} />
            Back
          </button>
        </header>

        {accessState ?? (
          <div className="beta-approval-content">
            <div className="beta-approval-summary">
              <div className="beta-approval-summary__counts">
                <span>
                  <UsersRound aria-hidden="true" size={18} strokeWidth={2} />
                  <strong>{pendingCount}</strong>
                  pending
                </span>
                <span>
                  <BadgeCheck aria-hidden="true" size={18} strokeWidth={2} />
                  <strong>{activeCount}</strong>
                  active
                </span>
              </div>
              <button
                className="secondary-action beta-approval-refresh"
                disabled={isFetching}
                type="button"
                onClick={() => void refetch()}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={isFetching ? "beta-approval-spinner" : undefined}
                  size={16}
                  strokeWidth={2}
                />
                {isFetching ? "Refreshing" : "Refresh"}
              </button>
            </div>

            {successMessage ? (
              <p className="beta-approval-notice beta-approval-notice--success" role="status">
                <BadgeCheck aria-hidden="true" size={17} strokeWidth={2} />
                {successMessage}
              </p>
            ) : null}

            {applicationsErrorDetails || approvalErrorDetails || revocationErrorDetails ? (
              <p className="beta-approval-notice beta-approval-notice--error" role="alert">
                {approvalErrorDetails?.message ??
                  revocationErrorDetails?.message ??
                  applicationsErrorDetails?.message}
              </p>
            ) : null}

            {isLoading ? (
              <div className="beta-approval-loading" role="status">
                <Loader2
                  aria-hidden="true"
                  className="beta-approval-spinner"
                  size={22}
                  strokeWidth={2}
                />
                Loading applications
              </div>
            ) : applications.length === 0 && !applicationsErrorDetails ? (
              <div className="beta-approval-empty">
                <BadgeCheck aria-hidden="true" size={24} strokeWidth={2} />
                <h2>No applications to manage</h2>
                <p>There are no pending requests or active beta grants.</p>
              </div>
            ) : (
              <div className="beta-approval-list">
                {applications.map(({ membership, user }) => {
                  const applicantLabel =
                    user.displayName ?? user.email ?? user.username ?? "Applicant";
                  const isApproving = approvingUserId === user.id;
                  const isRevoking = revokingUserId === user.id;
                  const isActive = membership.status === "active";

                  return (
                    <article className="beta-approval-card" key={user.id}>
                      <div className="beta-approval-card__identity">
                        <div>
                          <h2>{applicantLabel}</h2>
                          {user.email && user.email !== applicantLabel ? (
                            <p>{user.email}</p>
                          ) : null}
                        </div>
                        <span>
                          <Clock3 aria-hidden="true" size={14} strokeWidth={2} />
                          {isActive && membership.approvedAt
                            ? `Approved ${formatDate(membership.approvedAt)}`
                            : `Applied ${formatDate(membership.joinedAt)}`}
                        </span>
                        <span
                          className={`beta-approval-card__status beta-approval-card__status--${isActive ? "active" : "pending"}`}
                        >
                          {isActive ? "Beta Plus active" : "Pending review"}
                        </span>
                      </div>

                      <dl className="beta-approval-card__details">
                        <div>
                          <dt>Role</dt>
                          <dd>{formatDetail(membership.role, roleLabels)}</dd>
                        </div>
                        <div>
                          <dt>Experience</dt>
                          <dd>
                            {formatDetail(
                              membership.experienceLevel,
                              experienceLabels,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>Goal</dt>
                          <dd>
                            {formatDetail(membership.primaryGoal, goalLabels)}
                          </dd>
                        </div>
                      </dl>

                      <div className="beta-approval-card__actions">
                        {isActive ? (
                          <>
                            <button
                              className="secondary-action beta-approval-card__revoke"
                              disabled={isMutating}
                              type="button"
                              onClick={() => {
                                if (confirmingRevokeUserId !== user.id) {
                                  setConfirmingRevokeUserId(user.id);
                                  setConfirmingUserId(null);
                                  setSuccessMessage(null);
                                  return;
                                }

                                void handleRevoke(user.id, applicantLabel);
                              }}
                            >
                              {isRevoking ? (
                                <Loader2
                                  aria-hidden="true"
                                  className="beta-approval-spinner"
                                  size={16}
                                  strokeWidth={2}
                                />
                              ) : (
                                <LockKeyhole
                                  aria-hidden="true"
                                  size={16}
                                  strokeWidth={2}
                                />
                              )}
                              {isRevoking
                                ? "Revoking"
                                : confirmingRevokeUserId === user.id
                                  ? "Confirm revoke"
                                  : "Revoke access"}
                            </button>
                            {confirmingRevokeUserId === user.id && !isRevoking ? (
                              <button
                                className="secondary-action beta-approval-card__cancel"
                                type="button"
                                onClick={() => setConfirmingRevokeUserId(null)}
                              >
                                Cancel
                              </button>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <button
                              className="primary-action beta-approval-card__approve"
                              disabled={isMutating}
                              type="button"
                              onClick={() => {
                                if (confirmingUserId !== user.id) {
                                  setConfirmingUserId(user.id);
                                  setConfirmingRevokeUserId(null);
                                  setSuccessMessage(null);
                                  return;
                                }

                                void handleApprove(user.id, applicantLabel);
                              }}
                            >
                              {isApproving ? (
                                <Loader2
                                  aria-hidden="true"
                                  className="beta-approval-spinner"
                                  size={16}
                                  strokeWidth={2}
                                />
                              ) : (
                                <BadgeCheck
                                  aria-hidden="true"
                                  size={16}
                                  strokeWidth={2}
                                />
                              )}
                              {isApproving
                                ? "Approving"
                                : confirmingUserId === user.id
                                  ? "Confirm approval"
                                  : "Approve Beta Plus"}
                            </button>
                            {confirmingUserId === user.id && !isApproving ? (
                              <button
                                className="secondary-action beta-approval-card__cancel"
                                type="button"
                                onClick={() => setConfirmingUserId(null)}
                              >
                                Cancel
                              </button>
                            ) : null}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
};
