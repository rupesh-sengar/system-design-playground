import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BookOpenCheck,
  Clock3,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Send,
  UserPlus,
  X,
} from "lucide-react";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { getCurrentRoutePath } from "@/app/router";
import { useAppAuth } from "@/features/auth/app-auth";
import { trackEvent } from "@/shared/analytics/analytics";
import { getApiErrorDetails } from "@/shared/api/http";
import {
  type BetaWaitlistApplication,
  type BetaWaitlistExperienceLevel,
  type BetaWaitlistPrimaryGoal,
  type BetaWaitlistRole,
  type BetaWaitlistState,
  useGetBetaWaitlistStateQuery,
  useJoinBetaWaitlistMutation,
} from "../api/betaAccessApi";
import "./beta-waitlist-dialog.css";

export interface BetaWaitlistDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onExplore: () => void;
}

type ApplicationDraft = {
  experienceLevel: BetaWaitlistExperienceLevel | "";
  primaryGoal: BetaWaitlistPrimaryGoal | "";
  role: BetaWaitlistRole | "";
};

type SelectOption<TValue extends string> = {
  label: string;
  value: TValue;
};

const WAITLIST_DRAFT_STORAGE_KEY =
  "system-design-park.beta-waitlist-application.v1";

const roleOptions: Array<SelectOption<BetaWaitlistRole>> = [
  { label: "Software engineer", value: "software_engineer" },
  { label: "Engineering manager", value: "engineering_manager" },
  { label: "Student or new graduate", value: "student" },
  { label: "Product manager", value: "product_manager" },
  { label: "Another role", value: "other" },
];

const experienceOptions: Array<SelectOption<BetaWaitlistExperienceLevel>> = [
  { label: "Learning the fundamentals", value: "learning" },
  { label: "Junior · 0–2 years", value: "junior" },
  { label: "Mid-level · 3–5 years", value: "mid" },
  { label: "Senior · 6–10 years", value: "senior" },
  { label: "Staff+ · 10+ years", value: "staff_plus" },
];

const goalOptions: Array<SelectOption<BetaWaitlistPrimaryGoal>> = [
  { label: "Prepare for interviews", value: "interview_preparation" },
  { label: "Develop system design skills", value: "skill_development" },
  { label: "Practice architecture decisions", value: "architecture_practice" },
  { label: "Support team learning", value: "team_training" },
  { label: "Something else", value: "other" },
];

const emptyDraft: ApplicationDraft = {
  experienceLevel: "",
  primaryGoal: "",
  role: "",
};

const isOptionValue = <TValue extends string>(
  value: unknown,
  options: Array<SelectOption<TValue>>,
): value is TValue =>
  typeof value === "string" &&
  options.some((option) => option.value === value);

const readStoredDraft = (): ApplicationDraft => {
  try {
    const storedValue = window.sessionStorage.getItem(
      WAITLIST_DRAFT_STORAGE_KEY,
    );

    if (!storedValue) {
      return emptyDraft;
    }

    const parsedValue = JSON.parse(storedValue) as Record<string, unknown>;

    return {
      experienceLevel: isOptionValue(
        parsedValue.experienceLevel,
        experienceOptions,
      )
        ? parsedValue.experienceLevel
        : "",
      primaryGoal: isOptionValue(parsedValue.primaryGoal, goalOptions)
        ? parsedValue.primaryGoal
        : "",
      role: isOptionValue(parsedValue.role, roleOptions)
        ? parsedValue.role
        : "",
    };
  } catch {
    return emptyDraft;
  }
};

const storeDraft = (draft: ApplicationDraft): void => {
  try {
    window.sessionStorage.setItem(
      WAITLIST_DRAFT_STORAGE_KEY,
      JSON.stringify(draft),
    );
  } catch {
    // The form remains usable when session storage is unavailable.
  }
};

const clearStoredDraft = (): void => {
  try {
    window.sessionStorage.removeItem(WAITLIST_DRAFT_STORAGE_KEY);
  } catch {
    // A stale draft is harmless if session storage cannot be changed.
  }
};

const toApplication = (
  draft: ApplicationDraft,
): BetaWaitlistApplication | null => {
  if (!draft.role || !draft.experienceLevel || !draft.primaryGoal) {
    return null;
  }

  return {
    experienceLevel: draft.experienceLevel,
    primaryGoal: draft.primaryGoal,
    role: draft.role,
  };
};

const buildDraftFromMembership = (
  state: BetaWaitlistState | undefined,
): ApplicationDraft | null => {
  const membership = state?.membership;

  if (
    !membership?.role ||
    !membership.experienceLevel ||
    !membership.primaryGoal
  ) {
    return null;
  }

  return {
    experienceLevel: membership.experienceLevel,
    primaryGoal: membership.primaryGoal,
    role: membership.role,
  };
};

const getOptionLabel = <TValue extends string>(
  value: TValue | null,
  options: Array<SelectOption<TValue>>,
): string =>
  options.find((option) => option.value === value)?.label ?? "Not provided";

const formatDate = (value: string | null): string => {
  if (!value) {
    return "Not set";
  }

  const parsedDate = new Date(value);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Not set";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
  }).format(parsedDate);
};

const buildWaitlistReturnPath = (): string => {
  const returnUrl = new URL(getCurrentRoutePath(), window.location.origin);

  returnUrl.searchParams.set("waitlist", "open");

  return returnUrl.pathname + returnUrl.search + returnUrl.hash;
};

const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter(
    (element) =>
      element.getAttribute("aria-hidden") !== "true" &&
      element.offsetParent !== null,
  );

export const BetaWaitlistDialog = ({
  isOpen,
  onClose,
  onExplore,
}: BetaWaitlistDialogProps) => {
  const {
    authError,
    canRequestApiToken,
    isApiAuthReady,
    isAuthenticated,
    isConfigured,
    login,
    userEmail,
  } = useAppAuth();
  const descriptionId = useId();
  const errorId = useId();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const experienceSelectRef = useRef<HTMLSelectElement | null>(null);
  const goalSelectRef = useRef<HTMLSelectElement | null>(null);
  const roleSelectRef = useRef<HTMLSelectElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [draft, setDraft] = useState<ApplicationDraft>(readStoredDraft);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isStartingAuth, setIsStartingAuth] = useState(false);
  const [submittedState, setSubmittedState] =
    useState<BetaWaitlistState | null>(null);
  const shouldLoadState = isOpen && isApiAuthReady && isAuthenticated;
  const {
    data: queriedState,
    error: queryError,
    isFetching,
    isLoading,
    refetch,
  } = useGetBetaWaitlistStateQuery(undefined, {
    refetchOnMountOrArgChange: true,
    skip: !shouldLoadState,
  });
  const [joinBetaWaitlist, joinState] = useJoinBetaWaitlistMutation();
  const waitlistState =
    !isFetching && queriedState
      ? queriedState
      : (submittedState ?? queriedState);
  const membership = waitlistState?.membership ?? null;
  const account = waitlistState?.account ?? null;
  const membershipDraft = buildDraftFromMembership(waitlistState);
  const hasApplicationDetails = membershipDraft !== null;
  const hasPaidAccess = Boolean(
    account?.plan.isPaid &&
      account.plan.tier !== "free" &&
      account.plan.source !== "beta",
  );
  const isBusy = joinState.isLoading || isStartingAuth;
  const queryErrorDetails = queryError
    ? getApiErrorDetails(queryError, "Unable to load your waitlist status.")
    : null;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setErrorMessage(null);
    setIsEditing(false);
    setSubmittedState(null);
    const storedDraft = readStoredDraft();

    if (toApplication(storedDraft)) {
      setDraft(storedDraft);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !membershipDraft || isEditing) {
      return;
    }

    setDraft(membershipDraft);
  }, [isEditing, isOpen, membershipDraft]);

  useEffect(() => {
    if (!isOpen || joinState.isLoading || !submittedState) {
      return;
    }

    const focusTimer = window.setTimeout(() => {
      const nextFocusTarget =
        panelRef.current?.querySelector<HTMLElement>(
          ".beta-waitlist-dialog__content button:not([disabled]), .beta-waitlist-dialog__content [tabindex]:not([tabindex='-1'])",
        ) ?? titleRef.current;

      nextFocusTarget?.focus();
    }, 0);

    return () => window.clearTimeout(focusTimer);
  }, [isOpen, joinState.isLoading, submittedState]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    triggerRef.current = document.activeElement as HTMLElement | null;
    const appRoot = document.getElementById("app");
    const previousOverflow = document.body.style.overflow;

    appRoot?.setAttribute("inert", "");
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      const firstFormField =
        panelRef.current?.querySelector<HTMLSelectElement>("select");

      (firstFormField ?? titleRef.current)?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) {
        return;
      }

      const focusableElements = getFocusableElements(panelRef.current);

      if (focusableElements.length === 0) {
        event.preventDefault();
        titleRef.current?.focus();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement;

      if (!focusableElements.includes(activeElement as HTMLElement)) {
        event.preventDefault();

        if (event.shiftKey) {
          lastElement?.focus();
        } else {
          firstElement?.focus();
        }

        return;
      }

      if (event.shiftKey && activeElement === firstElement) {
        event.preventDefault();
        lastElement?.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      appRoot?.removeAttribute("inert");
      triggerRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const updateDraft =
    (field: keyof ApplicationDraft) =>
    (event: ChangeEvent<HTMLSelectElement>): void => {
      const nextDraft = {
        ...draft,
        [field]: event.target.value,
      } as ApplicationDraft;

      setDraft(nextDraft);
      storeDraft(nextDraft);
      setErrorMessage(null);
    };

  const showIncompleteApplicationError = (): void => {
    setErrorMessage("Choose an answer for each required question.");

    window.requestAnimationFrame(() => {
      const firstIncompleteField = !draft.role
        ? roleSelectRef.current
        : !draft.experienceLevel
          ? experienceSelectRef.current
          : goalSelectRef.current;

      firstIncompleteField?.focus();
    });
  };

  const beginAuthentication = async (
    intent: "login" | "signup",
  ): Promise<void> => {
    const application = toApplication(draft);

    if (!application) {
      showIncompleteApplicationError();
      return;
    }

    if (!isConfigured || !canRequestApiToken) {
      setErrorMessage("Account authentication is not configured here.");
      return;
    }

    storeDraft(draft);
    setErrorMessage(null);
    setIsStartingAuth(true);

    try {
      await login({
        intent,
        returnToPath: buildWaitlistReturnPath(),
      });
      setIsStartingAuth(false);
    } catch (error) {
      setErrorMessage(
        getApiErrorDetails(error, "Unable to start account signup.").message,
      );
      setIsStartingAuth(false);
    }
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    const application = toApplication(draft);

    if (!application) {
      showIncompleteApplicationError();
      return;
    }

    if (!isAuthenticated) {
      await beginAuthentication("signup");
      return;
    }

    if (!isApiAuthReady) {
      setErrorMessage("Your account is still connecting. Try again shortly.");
      return;
    }

    setErrorMessage(null);
    trackEvent("beta_cta_clicked", {
      isAuthenticated: true,
      source: hasApplicationDetails ? "waitlist_details_edit" : "waitlist_dialog",
    });

    try {
      const nextState = await joinBetaWaitlist(application).unwrap();

      setSubmittedState(nextState);
      setIsEditing(false);
      clearStoredDraft();
      trackEvent("beta_waitlist_join_succeeded", {
        accessGranted:
          nextState.membership?.status === "active" &&
          nextState.account.plan.source === "beta",
        membershipStatus: nextState.membership?.status ?? "not_joined",
        source: "waitlist_dialog",
      });
    } catch (error) {
      const details = getApiErrorDetails(
        error,
        "We couldn’t send your request. Your answers are still here.",
      );

      setErrorMessage(details.message);
      trackEvent("beta_waitlist_join_failed", {
        errorKind: details.kind,
        source: "waitlist_dialog",
        statusCode: details.statusCode,
      });
    }
  };

  const handleExplore = (): void => {
    onClose();
    onExplore();
  };

  const renderApplicationForm = (
    isLegacyPending = false,
    isReapplication = false,
  ) => (
    <form
      aria-describedby={errorMessage ? errorId : undefined}
      className="beta-waitlist-dialog__form"
      noValidate
      onSubmit={handleSubmit}
    >
      <p className="beta-waitlist-dialog__application-note">
        {isReapplication
          ? "Submit updated details for a new review. Approval is manual."
          : isLegacyPending
          ? "Complete these details to keep your application current."
          : "Approval is manual. These details help us review your request."}
      </p>

      {isAuthenticated ? (
        <div className="beta-waitlist-dialog__identity">
          <BadgeCheck aria-hidden="true" size={16} strokeWidth={2} />
          <span>
            Applying as <strong>{userEmail ?? "your signed-in account"}</strong>
          </span>
        </div>
      ) : null}

      <div className="beta-waitlist-dialog__field-grid">
        <label className="beta-waitlist-dialog__field">
          <span>Your role</span>
          <select
            ref={roleSelectRef}
            aria-describedby={
              errorMessage && !draft.role
                ? descriptionId + " " + errorId
                : descriptionId
            }
            aria-invalid={Boolean(errorMessage && !draft.role)}
            required
            value={draft.role}
            onChange={updateDraft("role")}
          >
            <option value="">Choose a role</option>
            {roleOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="beta-waitlist-dialog__field">
          <span>Experience level</span>
          <select
            ref={experienceSelectRef}
            aria-describedby={
              errorMessage && !draft.experienceLevel ? errorId : undefined
            }
            aria-invalid={Boolean(errorMessage && !draft.experienceLevel)}
            required
            value={draft.experienceLevel}
            onChange={updateDraft("experienceLevel")}
          >
            <option value="">Choose a level</option>
            {experienceOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="beta-waitlist-dialog__field">
        <span>Primary goal</span>
        <select
          ref={goalSelectRef}
          aria-describedby={
            errorMessage && !draft.primaryGoal ? errorId : undefined
          }
          aria-invalid={Boolean(errorMessage && !draft.primaryGoal)}
          required
          value={draft.primaryGoal}
          onChange={updateDraft("primaryGoal")}
        >
          <option value="">Choose your main goal</option>
          {goalOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {errorMessage ? (
        <p className="beta-waitlist-dialog__error" id={errorId} role="alert">
          <AlertTriangle aria-hidden="true" size={16} strokeWidth={2} />
          {errorMessage}
        </p>
      ) : null}

      <div className="beta-waitlist-dialog__actions">
        <button
          className="primary-action beta-waitlist-dialog__primary-action"
          disabled={isBusy}
          type="submit"
        >
          {isBusy ? (
            <Loader2
              aria-hidden="true"
              className="beta-waitlist-dialog__spinner"
              size={16}
              strokeWidth={2}
            />
          ) : isAuthenticated ? (
            <Send aria-hidden="true" size={16} strokeWidth={2} />
          ) : (
            <UserPlus aria-hidden="true" size={16} strokeWidth={2} />
          )}
          {isBusy
            ? isAuthenticated
              ? "Sending request…"
              : "Opening account…"
            : isAuthenticated
              ? isReapplication
                ? "Submit new request"
                : isLegacyPending || hasApplicationDetails
                ? "Save changes"
                : "Submit application"
              : "Continue to account"}
          {!isBusy ? (
            <ArrowRight aria-hidden="true" size={16} strokeWidth={2} />
          ) : null}
        </button>

        {!isAuthenticated ? (
          <button
            className="secondary-action beta-waitlist-dialog__secondary-action"
            disabled={isBusy}
            type="button"
            onClick={() => void beginAuthentication("login")}
          >
            Sign in instead
          </button>
        ) : isEditing ? (
          <button
            className="secondary-action beta-waitlist-dialog__secondary-action"
            disabled={isBusy}
            type="button"
            onClick={() => {
              setDraft(membershipDraft ?? readStoredDraft());
              setErrorMessage(null);
              setIsEditing(false);
            }}
          >
            Cancel editing
          </button>
        ) : null}
      </div>

      <p className="beta-waitlist-dialog__privacy-note">
        Used for application review and beta planning. Stored with your account
        under Account → Privacy. No payment details required.
      </p>
    </form>
  );

  const renderStatusDetails = () => (
    <dl className="beta-waitlist-dialog__details">
      <div>
        <dt>Role</dt>
        <dd>{getOptionLabel(membership?.role ?? null, roleOptions)}</dd>
      </div>
      <div>
        <dt>Experience</dt>
        <dd>
          {getOptionLabel(
            membership?.experienceLevel ?? null,
            experienceOptions,
          )}
        </dd>
      </div>
      <div>
        <dt>Goal</dt>
        <dd>{getOptionLabel(membership?.primaryGoal ?? null, goalOptions)}</dd>
      </div>
    </dl>
  );

  const renderState = () => {
    if (!isConfigured || !canRequestApiToken) {
      return (
        <div className="beta-waitlist-dialog__state">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--muted">
            <LockKeyhole aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Unavailable here</p>
          <h3>Waitlist unavailable</h3>
          <p>An account connection is required to submit a request.</p>
          <button
            className="secondary-action beta-waitlist-dialog__secondary-action"
            type="button"
            onClick={handleExplore}
          >
            Explore starter access
          </button>
        </div>
      );
    }

    if (!isAuthenticated && authError) {
      return (
        <div className="beta-waitlist-dialog__state" role="alert">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--warning">
            <AlertTriangle aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Account action required</p>
          <h3>Account sign-in was not completed</h3>
          <p>
            {authError} Your answers are saved in this browser.
          </p>
          <div className="beta-waitlist-dialog__actions beta-waitlist-dialog__actions--split">
            <button
              className="primary-action beta-waitlist-dialog__primary-action"
              type="button"
              onClick={() => void beginAuthentication("login")}
            >
              Try again
            </button>
            <button
              className="secondary-action beta-waitlist-dialog__secondary-action"
              type="button"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      );
    }

    if (!isAuthenticated) {
      return renderApplicationForm();
    }

    if (!isApiAuthReady || ((isLoading || isFetching) && !waitlistState)) {
      return (
        <div className="beta-waitlist-dialog__loading" role="status">
          <Loader2
            aria-hidden="true"
            className="beta-waitlist-dialog__spinner"
            size={21}
            strokeWidth={2}
          />
          <div>
            <h3>Checking waitlist status</h3>
            <p>Please wait.</p>
          </div>
        </div>
      );
    }

    if (queryErrorDetails && !waitlistState) {
      return (
        <div className="beta-waitlist-dialog__state">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--warning">
            <AlertTriangle aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Status unavailable</p>
          <h3>Couldn’t load your status</h3>
          <p className="beta-waitlist-dialog__error" role="alert">
            {queryErrorDetails.message}
          </p>
          <button
            className="secondary-action beta-waitlist-dialog__secondary-action"
            disabled={isFetching}
            type="button"
            onClick={() => void refetch()}
          >
            <RefreshCw aria-hidden="true" size={16} strokeWidth={2} />
            Try again
          </button>
        </div>
      );
    }

    if (membership?.status === "pending" && (!hasApplicationDetails || isEditing)) {
      return renderApplicationForm(!hasApplicationDetails);
    }

    if (membership?.status === "revoked" && isEditing) {
      return renderApplicationForm(false, true);
    }

    if (membership?.status === "pending") {
      return (
        <div className="beta-waitlist-dialog__state" role="status">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--pending">
            <Clock3 aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Pending</p>
          <h3>Your application is under review</h3>
          <p>
            Submitted {formatDate(membership.joinedAt)}. Plus access starts only
            if your application is approved.
          </p>
          {renderStatusDetails()}
          <div className="beta-waitlist-dialog__actions beta-waitlist-dialog__actions--split">
            <button
              className="secondary-action beta-waitlist-dialog__secondary-action"
              type="button"
              onClick={() => setIsEditing(true)}
            >
              Edit application
            </button>
            <button
              className="secondary-action beta-waitlist-dialog__secondary-action"
              disabled={isFetching}
              type="button"
              onClick={() => void refetch()}
            >
              <RefreshCw aria-hidden="true" size={16} strokeWidth={2} />
              {isFetching ? "Refreshing…" : "Refresh status"}
            </button>
          </div>
        </div>
      );
    }

    if (hasPaidAccess && account) {
      const planLabel =
        account.plan.tier.charAt(0).toUpperCase() + account.plan.tier.slice(1);

      return (
        <div className="beta-waitlist-dialog__state" role="status">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--success">
            <BadgeCheck aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Plan active</p>
          <h3>Your {planLabel} access is active</h3>
          <p>You already have full access. A beta application is not needed.</p>
          <button
            className="primary-action beta-waitlist-dialog__primary-action"
            type="button"
            onClick={handleExplore}
          >
            Explore {planLabel}
            <ArrowRight aria-hidden="true" size={16} strokeWidth={2} />
          </button>
        </div>
      );
    }

    if (
      membership?.status === "active" &&
      account?.plan.source === "beta"
    ) {
      return (
        <div className="beta-waitlist-dialog__state" role="status">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--success">
            <BadgeCheck aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Approved</p>
          <h3>Beta Plus is active</h3>
          <p>
            Your access is available
            {membership.accessExpiresAt
              ? " until " + formatDate(membership.accessExpiresAt)
              : " for the beta"}
            .
          </p>
          <button
            className="primary-action beta-waitlist-dialog__primary-action"
            type="button"
            onClick={handleExplore}
          >
            <BookOpenCheck aria-hidden="true" size={16} strokeWidth={2} />
            Explore Plus
            <ArrowRight aria-hidden="true" size={16} strokeWidth={2} />
          </button>
        </div>
      );
    }

    if (membership?.status === "active") {
      return (
        <div className="beta-waitlist-dialog__state" role="status">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--pending">
            <Clock3 aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Approved</p>
          <h3>Access is still being applied</h3>
          <p>
            Refresh your status shortly. Starter access remains available.
          </p>
          <div className="beta-waitlist-dialog__actions beta-waitlist-dialog__actions--split">
            <button
              className="secondary-action beta-waitlist-dialog__secondary-action"
              disabled={isFetching}
              type="button"
              onClick={() => void refetch()}
            >
              <RefreshCw aria-hidden="true" size={16} strokeWidth={2} />
              Refresh status
            </button>
            <button
              className="secondary-action beta-waitlist-dialog__secondary-action"
              type="button"
              onClick={handleExplore}
            >
              Explore starter access
            </button>
          </div>
        </div>
      );
    }

    if (membership?.status === "expired") {
      return (
        <div className="beta-waitlist-dialog__state" role="status">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--warning">
            <AlertTriangle aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Expired</p>
          <h3>Beta access has ended</h3>
          <p>
            Access ended on {formatDate(membership.accessExpiresAt)}. Starter
            problems remain available.
          </p>
          <button
            className="secondary-action beta-waitlist-dialog__secondary-action"
            type="button"
            onClick={handleExplore}
          >
            Explore starter access
          </button>
        </div>
      );
    }

    if (membership?.status === "revoked") {
      return (
        <div className="beta-waitlist-dialog__state" role="status">
          <span className="beta-waitlist-dialog__state-icon beta-waitlist-dialog__state-icon--warning">
            <LockKeyhole aria-hidden="true" size={19} strokeWidth={2} />
          </span>
          <p className="eyebrow">Unavailable</p>
          <h3>Beta access is not active</h3>
          <p>
            You can submit a new application for review. Access will remain on
            the Starter plan unless the new request is approved.
          </p>
          <div className="beta-waitlist-dialog__actions beta-waitlist-dialog__actions--split">
            <button
              className="primary-action beta-waitlist-dialog__primary-action"
              type="button"
              onClick={() => setIsEditing(true)}
            >
              <Send aria-hidden="true" size={16} strokeWidth={2} />
              Request access again
            </button>
            <button
              className="secondary-action beta-waitlist-dialog__secondary-action"
              type="button"
              onClick={handleExplore}
            >
              Explore starter access
            </button>
          </div>
        </div>
      );
    }

    return renderApplicationForm();
  };

  return createPortal(
    <div className="beta-waitlist-dialog">
      <div
        className="beta-waitlist-dialog__backdrop"
        aria-hidden="true"
        onMouseDown={onClose}
      />
      <div
        ref={panelRef}
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        aria-modal="true"
        className="beta-waitlist-dialog__panel"
        role="dialog"
      >
        <header className="beta-waitlist-dialog__header">
          <div className="beta-waitlist-dialog__heading">
            <h2 ref={titleRef} id={titleId} tabIndex={-1}>
              Beta waitlist
            </h2>
            <p id={descriptionId}>
              Apply for Plus access or check your application status.
            </p>
          </div>
          <button
            aria-label="Close beta waitlist"
            className="beta-waitlist-dialog__close"
            type="button"
            onClick={onClose}
          >
            <X aria-hidden="true" size={18} strokeWidth={2} />
          </button>
        </header>

        <div className="beta-waitlist-dialog__content">
          {queryErrorDetails && waitlistState ? (
            <div
              className="beta-waitlist-dialog__refresh-warning"
              role="alert"
            >
              <AlertTriangle aria-hidden="true" size={16} strokeWidth={2} />
              <span>
                We couldn’t refresh this status. The result below is the last
                one we received.
              </span>
              <button
                className="beta-waitlist-dialog__inline-retry"
                disabled={isFetching}
                type="button"
                onClick={() => void refetch()}
              >
                Retry
              </button>
            </div>
          ) : null}
          {renderState()}
        </div>
      </div>
    </div>,
    document.body,
  );
};
