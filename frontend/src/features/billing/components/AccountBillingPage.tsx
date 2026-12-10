import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  CreditCard,
  Gauge,
  LockKeyhole,
  LogOut,
  Mail,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Target,
  UserRound,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useAppAuth } from "@/features/auth/app-auth";
import {
  useGetOnboardingProfileQuery,
  useUpdateOnboardingProfileMutation,
} from "@/features/onboarding/api/onboardingProfileApi";
import { getPracticeSuggestions } from "../lib/learningPreferences";
import { legalEffectiveDate, privacyPolicySections, termsOfUseSections } from "../lib/legalDocuments";
import { getApiErrorMessage } from "@/shared/api/http";
import { trackEvent } from "@/shared/analytics/analytics";
import { useToast } from "@/shared/toast/toast-provider";
import { useGetBillingAccountQuery } from "../api/billingApi";
import {
  formatAccountDate,
  getAccountPlanLabel,
  getUsageReset,
} from "../lib/presentation";
import "./AccountBillingPage.css";
import { frontendConfig } from "@/config/env";

interface AccountBillingPageProps {
  routePath: string;
  onClose: () => void;
  onOpenPricing: () => void;
  onOpenSupport: () => void;
  onStartLearning: (id: string) => void;
}
const roles = [
  "Backend engineer",
  "Full-stack engineer",
  "Senior engineer",
  "Engineering manager",
  "Student",
];
const levels = ["Beginner", "Intermediate", "Senior", "Staff+"];
const timelines = ["This week", "2-4 weeks", "1-3 months", "No deadline"];
const focusOptions = [
  "Requirements",
  "APIs",
  "Data modeling",
  "Scalability",
  "Reliability",
  "Tradeoffs",
  "Diagrams",
  "Deep dives",
];
const sections = [
  { id: "profile", label: "My profile", icon: UserRound },
  { id: "learning", label: "Learning preferences", icon: Target },
  { id: "plan", label: "Plan & usage", icon: CreditCard },
] as const;
type Section = (typeof sections)[number]["id"] | "privacy" | "terms";
const readSection = (): Section => {
  const value = new URLSearchParams(window.location.search).get("section");
  return value === "privacy" || value === "terms" || sections.some((s) => s.id === value)
    ? (value as Section) : "profile";
};
export const AccountBillingPage = ({
  routePath,
  onClose,
  onOpenPricing,
  onOpenSupport,
  onStartLearning,
}: AccountBillingPageProps) => {
  const {
    isApiAuthReady,
    isAuthenticated,
    isLoading,
    isConfigured,
    login,
    logout,
    userEmail,
    userName,
    userPicture,
    requestPasswordReset,
  } = useAppAuth();
  const {
    data: account,
    error: accountError,
    isFetching,
    refetch,
  } = useGetBillingAccountQuery(undefined, { skip: !isApiAuthReady });
  const {
    data: profile,
    error: profileError,
    isFetching: isProfileFetching,
  } = useGetOnboardingProfileQuery(undefined, { skip: !isApiAuthReady });
  const [saveProfile, saveState] = useUpdateOnboardingProfileMutation();
  const [section, setSection] = useState<Section>(readSection);
  const [targetRole, setRole] = useState(roles[0]);
  const [experienceLevel, setLevel] = useState(levels[0]);
  const [interviewTimeline, setTimeline] = useState(timelines[1]);
  const [focusAreas, setFocus] = useState(["Requirements", "Scalability"]);
  const [resetBusy, setResetBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    setSection(readSection());
  }, [routePath]);
  useEffect(() => {
    const sync = () => setSection(readSection());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    if (!profile) return;
    setRole(profile.targetRole ?? roles[0]);
    setLevel(profile.experienceLevel ?? levels[0]);
    setTimeline(profile.interviewTimeline ?? timelines[1]);
    setFocus(profile.focusAreas);
  }, [profile]);
  const preferences = {
    targetRole,
    experienceLevel,
    interviewTimeline,
    focusAreas,
  };
  const path = getPracticeSuggestions(preferences);
  const hasChanges =
    targetRole !== (profile?.targetRole ?? roles[0]) ||
    experienceLevel !== (profile?.experienceLevel ?? levels[0]) ||
    interviewTimeline !== (profile?.interviewTimeline ?? timelines[1]) ||
    JSON.stringify(focusAreas) !==
      JSON.stringify(profile?.focusAreas ?? ["Requirements", "Scalability"]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      trackEvent("onboarding_save_clicked", { focusAreaCount: focusAreas.length });
      await saveProfile(preferences).unwrap();
      toast.success("Your learning preferences are saved.", {
        title: "Preferences updated",
      });
    } catch {
      /* The inline error preserves the form for retry. */
    }
  };
  const openSection = (id: Section) => {
    setSection(id);
    const url = new URL(window.location.href);
    url.searchParams.set("section", id);
    window.history.pushState({}, "", url.pathname + url.search);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  const usage = account?.usage.monthlyAi;
  const complimentary = account?.plan.source === "beta" || account?.plan.source === "admin";
  const paid =
    account?.plan.source === "subscription" && Boolean(account.subscription);
  const planLabel =
    isFetching && !account ? "Loading…" : getAccountPlanLabel(account);
  const usagePercent = usage?.limit
    ? Math.min(100, Math.round((usage.used / usage.limit) * 100))
    : 0;
  const title = sections.find((s) => s.id === section)?.label ?? (section === "privacy" ? "Privacy policy" : "Terms of use");
  const subtitle =
    section === "profile"
      ? "Your identity, sign-in, and account details."
      : section === "learning"
        ? "Shape the exercises you see first."
        : section === "plan" ? "Understand your access and keep track of your AI credits."
          : section === "privacy" ? "How your account information is handled." : "The terms that apply to your account.";
  if (!isAuthenticated)
    return (
      <main className="settings-page settings-page--guest">
        <UserRound size={28} />
        <h1>Your learning, in one place.</h1>
        <p>
          Create an account to view your plan, AI allowance, and practice preferences.
        </p>
        <button
          className="primary-action"
          disabled={!isConfigured || isLoading}
          onClick={() =>
            void login({ intent: "signup", returnToPath: "/account" })
          }
        >
          Create a free account <ArrowRight size={16} />
        </button>
      </main>
    );
  return (
    <main className="settings-page">
      <aside className="settings-sidebar">
        <button className="settings-back" onClick={onClose}>
          <ArrowLeft size={15} /> Back to learning
        </button>
        <p className="settings-nav-label">ACCOUNT</p>
        <nav aria-label="Account settings">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              aria-current={section === id ? "page" : undefined}
              className={section === id ? "is-active" : ""}
              onClick={() => openSection(id)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <div className="settings-sidebar__bottom">
          <button onClick={onOpenSupport}>
            <MessageSquare size={16} /> Help & support
          </button>
          <button onClick={() => openSection("privacy")} aria-current={section === "privacy" ? "page" : undefined}>
            <ShieldCheck size={16} /> Privacy policy
          </button>
          <button onClick={() => openSection("terms")} aria-current={section === "terms" ? "page" : undefined}>
            Terms of use <ArrowRight size={13} />
          </button>
          <button onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>
      <div className="settings-main">
        <header className="settings-heading">
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </header>
        {accountError && (
          <div className="settings-alert" role="alert">
            <span>
              {getApiErrorMessage(accountError, "Unable to load your account.")}
            </span>
            <button onClick={() => void refetch()}>Try again</button>
          </div>
        )}
        {section === "profile" && (
          <>
            <section className="settings-card">
              <div className="settings-card__head">
                <h2>Personal information</h2>
                <span className="settings-tag">
                  <LockKeyhole size={12} /> Private to you
                </span>
              </div>
              <div className="settings-identity">
                <span className="settings-avatar">
                  {userPicture ? (
                    <img src={userPicture} alt="" />
                  ) : (
                    (userName ?? userEmail ?? "SD").slice(0, 2).toUpperCase()
                  )}
                </span>
                <div>
                  <h3>{userName ?? "Your account"}</h3>
                  <p>{userEmail ?? "Email not available"}</p>
                </div>
              </div>
              <dl className="settings-details">
                <div>
                  <dt>Display name</dt>
                  <dd>{userName ?? "Not provided"}</dd>
                </div>
                <div>
                  <dt>Email address</dt>
                  <dd>{userEmail ?? "Not provided"}</dd>
                </div>
                <div>
                  <dt>Current plan</dt>
                  <dd>
                    {planLabel}
                    <button
                      className="settings-inline"
                      onClick={() => openSection("plan")}
                    >
                      View plan <ArrowRight size={13} />
                    </button>
                  </dd>
                </div>
              </dl>
              <p className="settings-footnote">
                Your name and email are provided by your sign-in provider. They
                are used for your account and are not a public profile.
              </p>
            </section>
            <section className="settings-card">
              <div className="settings-card__head">
                <div>
                  <h2>Sign-in & security</h2>
                  <p>Keep access to your account secure.</p>
                </div>
                <ShieldCheck size={19} />
              </div>
              <div className="settings-action-row">
                <div>
                  <strong>Password reset</strong>
                  <p>
                    For email and password accounts. Social sign-in passwords
                    are managed by your provider.
                  </p>
                </div>
                <button
                  className="secondary-action"
                  disabled={!userEmail || resetBusy}
                  onClick={async () => {
                    if (!userEmail) return;
                    setResetBusy(true);
                    try {
                      await requestPasswordReset(userEmail);
                      toast.success(
                        "If this email has a password account, reset instructions will be sent.",
                        { title: "Check your inbox" },
                      );
                    } catch (e) {
                      toast.error(
                        getApiErrorMessage(
                          e,
                          "Unable to request a password reset.",
                        ),
                      );
                    } finally {
                      setResetBusy(false);
                    }
                  }}
                >
                  <Mail size={14} />
                  {resetBusy ? "Sending…" : "Send reset email"}
                </button>
              </div>
            </section>
          </>
        )}
        {section === "learning" && (
          <form onSubmit={save}>
            <section className="settings-card">
              <div className="settings-card__head">
                <div>
                  <h2>Make practice relevant</h2>
                  <p>
                    Your focus areas suggest problems to try next.
                  </p>
                </div>
                <Target size={19} />
              </div>
              {profileError && (
                <p className="settings-alert" role="alert">
                  {getApiErrorMessage(
                    profileError,
                    "Unable to load preferences. Try again before editing.",
                  )}
                </p>
              )}
              <fieldset
                disabled={
                  isProfileFetching ||
                  Boolean(profileError) ||
                  saveState.isLoading
                }
                className="settings-fieldset"
              >
                <div className="settings-form-grid">
                  {[
                    {
                      label: "Target role",
                      value: targetRole,
                      set: setRole,
                      options: roles,
                    },
                    {
                      label: "Experience level",
                      value: experienceLevel,
                      set: setLevel,
                      options: levels,
                    },
                    {
                      label: "Interview timeline",
                      value: interviewTimeline,
                      set: setTimeline,
                      options: timelines,
                    },
                  ].map((field) => (
                    <label key={field.label}>
                      {field.label}
                      <select
                        value={field.value}
                        onChange={(e) => field.set(e.target.value)}
                      >
                        {field.options.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="settings-focus">
                  <span>What would you like to work on?</span>
                  <div>
                    {focusOptions.map((focus) => (
                      <button
                        type="button"
                        key={focus}
                        aria-pressed={focusAreas.includes(focus)}
                        onClick={() =>
                          setFocus((current) =>
                            current.includes(focus)
                              ? current.filter((f) => f !== focus)
                              : [...current, focus],
                          )
                        }
                      >
                        {focusAreas.includes(focus) && <Check size={13} />}
                        {focus}
                      </button>
                    ))}
                  </div>
                </div>
              </fieldset>
              <div className="settings-recommendation">
                <BookPath title={path.title} />
                <p>
                  {path.lessons
                    .map((l) => l.title.replace("Design ", ""))
                    .join(" → ")}
                </p>
                <button
                  className="settings-inline"
                  type="button"
                  onClick={() =>
                    onStartLearning(
                      getPracticeSuggestions(profile).lessons[0].problemId,
                    )
                  }
                >
                  Try a suggested problem <ArrowRight size={14} />
                </button>
              </div>
              {saveState.error && (
                <p className="settings-alert" role="alert">
                  {getApiErrorMessage(
                    saveState.error,
                    "Unable to save preferences.",
                  )}
                </p>
              )}
              <div className="settings-save">
                <span>
                  {saveState.isLoading
                    ? "Saving your preferences…"
                    : hasChanges
                      ? "You have unsaved changes"
                      : "Your preferences are up to date"}
                </span>
                <button
                  type="submit"
                  className="primary-action"
                  disabled={
                    !hasChanges ||
                    !isApiAuthReady ||
                    isProfileFetching ||
                    Boolean(profileError) ||
                    saveState.isLoading
                  }
                >
                  {saveState.isLoading ? "Saving…" : "Save preferences"}
                </button>
              </div>
            </section>
          </form>
        )}
        {section === "plan" && (
          <>
            <section className="settings-card settings-plan">
              <div className="settings-card__head">
                <span className="settings-tag">CURRENT PLAN</span>
                {account && (
                  <span className="settings-tag">
                    {complimentary
                      ? "Complimentary access"
                      : paid
                        ? "Subscription"
                        : "Free account"}
                  </span>
                )}
              </div>
              <h2>{planLabel}</h2>
              <p>
                {complimentary
                  ? "Your plan access is complimentary. No payment or automatic renewal is attached to this grant."
                  : paid
                    ? "Your paid subscription and renewal details are shown below."
                    : "Practice eight starter problems and track your AI allowance. Your plan benefits are shown below."}
              </p>
              <div className="settings-plan__benefits">
                <span>
                  <Cloud size={15} />
                  {account
                    ? account.entitlements.cloudSync
                      ? "Account saving included"
                      : "Saved in this browser"
                    : "Checking saved-work access…"}
                </span>
                <span>
                  <Sparkles size={15} />
                  {usage
                    ? `${usage.limit} AI credits per period`
                    : "Checking AI allowance…"}
                </span>
              </div>
              {frontendConfig.features.pricing ? <div className="settings-plan__actions">
                <button className="primary-action" onClick={onOpenPricing}>
                  Compare plans <ArrowRight size={15} />
                </button>
              </div> : null}
              {account?.plan.source === "beta" && (
                <dl className="settings-details">
                  <div>
                    <dt>Complimentary access started</dt>
                    <dd>
                      {formatAccountDate(account?.betaAccess?.accessStartsAt)}
                    </dd>
                  </div>
                  <div>
                    <dt>Complimentary access ends</dt>
                    <dd>
                      {account?.betaAccess?.accessExpiresAt
                        ? formatAccountDate(account.betaAccess.accessExpiresAt)
                        : "No end date scheduled"}
                    </dd>
                  </div>
                </dl>
              )}
              {paid && (
                <>
                  <dl className="settings-details">
                    <div>
                      <dt>Subscription status</dt>
                      <dd>{account?.subscription?.status}</dd>
                    </div>
                    <div>
                      <dt>
                        {account?.subscription?.cancelAtPeriodEnd
                          ? "Access ends"
                          : "Current period ends"}
                      </dt>
                      <dd>
                        {formatAccountDate(
                          account?.subscription?.currentPeriodEnd,
                        )}
                      </dd>
                    </div>
                  </dl>
                  <button className="settings-inline" onClick={onOpenSupport}>
                    Get help with your subscription <ArrowRight size={14} />
                  </button>
                </>
              )}
            </section>
            <section className="settings-card">
              <div className="settings-card__head">
                <div>
                  <h2>AI usage</h2>
                  <p>
                    Hints, stage feedback, and full-design reviews each use one
                    credit.
                  </p>
                </div>
                <Gauge size={19} />
              </div>
              {usage ? (
                <>
                  <div className="settings-usage">
                    <div>
                      <strong>{usage.remaining.toLocaleString()}</strong>
                      <span>
                        of {usage.limit.toLocaleString()} credits remaining
                      </span>
                    </div>
                    <span>{usagePercent}% used</span>
                  </div>
                  <meter
                    className="settings-meter"
                    min={0}
                    max={usage.limit || 1}
                    value={Math.min(usage.used, usage.limit || 1)}
                    aria-label="AI credits used"
                  />
                  <div className="settings-usage__footer">
                    <span>
                      {usage.used.toLocaleString()} credits used this period
                    </span>
                    <span>Resets {getUsageReset(usage)}</span>
                  </div>
                  <p className="settings-footnote">
                    Hints and validations share this allowance. Reaching your limit does not prevent you from continuing to write or draw.
                  </p>
                </>
              ) : (
                <p className="settings-footnote">
                  {isFetching
                    ? "Loading your current allowance…"
                    : "Your allowance could not be loaded. Use Try again above to refresh it."}
                </p>
              )}
            </section>
          </>
        )}
        {(section === "privacy" || section === "terms") && <section className="settings-card settings-legal">
          <p className="settings-footnote">Effective {legalEffectiveDate}</p>
          {(section === "privacy" ? privacyPolicySections : termsOfUseSections).map(item => <section key={item.title}>
            <h2>{item.title}</h2>
            {item.body?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            {item.items && <ul>{item.items.map(paragraph => <li key={paragraph}>{paragraph}</li>)}</ul>}
          </section>)}
        </section>}
        <nav className="settings-legal-links" aria-label="Account policies"><button onClick={() => openSection("privacy")}>Privacy policy</button><button onClick={() => openSection("terms")}>Terms of use</button></nav>
      </div>
    </main>
  );
};
const BookPath = ({ title }: { title: string }) => (
  <strong>
    <Target size={16} />
    {title}
  </strong>
);
