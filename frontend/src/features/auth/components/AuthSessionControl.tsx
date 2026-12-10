import {
  Bug,
  ChevronRight,
  CircleUserRound,
  Gauge,
  LifeBuoy,
  LogIn,
  LogOut,
  Settings,
  Sparkles,
  SunMoon,
  UserPlus,
  X,
} from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useGetBillingAccountQuery } from "@/features/billing/api/billingApi";
import { ThemeModeControl } from "@/features/theme/components/ThemeModeControl";
import { useAppAuth } from "../app-auth";
import { useBackendHealth } from "../hooks/useBackendHealth";
import "./auth-session-control.css";
import "./profile-dropdown.css";

interface AuthSessionControlProps {
  activeAccountSection?: string | null;
  onOpenAccount?: () => void;
  onOpenGuide?: () => void;
  onOpenPersonalization?: () => void;
  onOpenPricing?: () => void;
  onOpenSettings?: () => void;
  onOpenReport?: () => void;
  showGuestSignupPrompt?: boolean;
}

const GUEST_SIGNUP_PROMPT_DISMISSED_KEY =
  "system-design-lab.guest-signup-prompt.dismissed.v1";
const MENU_ITEM_SELECTOR = '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)';

const hasDismissedGuestSignupPrompt = (): boolean => {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.sessionStorage.getItem(GUEST_SIGNUP_PROMPT_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
};

const buildInitials = (value: string | null): string => {
  if (!value) {
    return "SD";
  }

  const tokens = value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (tokens.length === 0) {
    return "SD";
  }

  return tokens
    .map((token) => token.charAt(0).toUpperCase())
    .join("");
};

const getBackendStatusTone = (
  status: "idle" | "connecting" | "connected" | "reconnecting" | "disconnected",
): "connected" | "checking" | "reconnecting" | "disconnected" => {
  if (status === "connected") {
    return "connected";
  }

  if (status === "reconnecting") {
    return "reconnecting";
  }

  if (status === "disconnected") {
    return "disconnected";
  }

  return "checking";
};

const formatPlanLabel = (value: string | null): string => {
  if (!value) {
    return "Guest";
  }

  return value.charAt(0).toUpperCase() + value.slice(1);
};

const isEmailVerificationNotice = (message: string | null): boolean => {
  if (!message) {
    return false;
  }

  const normalizedMessage = message.toLowerCase();

  return (
    normalizedMessage.includes("verify your email") ||
    normalizedMessage.includes("email verification") ||
    normalizedMessage.includes("email is not verified") ||
    normalizedMessage.includes("email not verified") ||
    normalizedMessage.includes("unverified email")
  );
};

export const AuthSessionControl = ({
  activeAccountSection,
  onOpenAccount,
  onOpenGuide,
  onOpenPersonalization,
  onOpenPricing,
  onOpenSettings,
  onOpenReport,
  showGuestSignupPrompt = false,
}: AuthSessionControlProps) => {
  const {
    authError,
    canRequestApiToken,
    isApiAuthReady,
    isAuthenticated,
    isConfigured,
    isLoading,
    login,
    logout,
    userEmail,
    userName,
    userPicture,
  } = useAppAuth();
  const {
    errorMessage,
    providerLabel,
    retryCount,
    status,
  } = useBackendHealth(isAuthenticated);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [
    isGuestSignupPromptDismissed,
    setIsGuestSignupPromptDismissed,
  ] = useState(hasDismissedGuestSignupPrompt);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const profileMenuId = useId();
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const initialMenuFocusRef = useRef<"first" | "last">("first");
  const {
    data: billingAccount,
    error: billingError,
    isFetching: isBillingFetching,
  } = useGetBillingAccountQuery(undefined, {
    skip: !isApiAuthReady,
  });
  const displayName = userName ?? userEmail ?? "Signed in";
  const pendingDisplayName = userName ?? userEmail ?? "Pending account";
  const initials = useMemo(
    () => buildInitials(userName ?? userEmail),
    [userEmail, userName],
  );
  const accountTypeLabel = isBillingFetching && !billingAccount
    ? "Loading plan…"
    : billingError
      ? "Plan unavailable"
      : formatPlanLabel(billingAccount?.plan.tier ?? "free");
  const backendStatusTone = getBackendStatusTone(status);
  const backendStatusLabel =
    backendStatusTone === "connected"
      ? "Backend connected"
      : backendStatusTone === "reconnecting"
        ? "Reconnecting"
        : backendStatusTone === "disconnected"
          ? "Disconnected"
          : "Checking";
  const backendStatusDetail =
    backendStatusTone === "connected"
      ? providerLabel
        ? `Healthy via ${providerLabel}.`
        : "Backend health checks are passing."
      : backendStatusTone === "reconnecting"
        ? `${errorMessage ?? "Backend is temporarily unreachable."} Retry ${retryCount} of 5.`
      : backendStatusTone === "disconnected"
        ? `${errorMessage ?? "Backend is unreachable."} Health checks paused after ${retryCount} failed attempts.`
          : "Running the initial backend health check.";
  const authNotice = authError
    ? authError
    : !canRequestApiToken
      ? "Protected API tokens are disabled until the Auth0 audience is configured."
      : null;
  const isEmailVerificationPending = isEmailVerificationNotice(authError);
  const shouldShowGuestSignupPrompt =
    showGuestSignupPrompt &&
    !isGuestSignupPromptDismissed;

  const dismissGuestSignupPrompt = (): void => {
    setIsGuestSignupPromptDismissed(true);

    try {
      window.sessionStorage.setItem(GUEST_SIGNUP_PROMPT_DISMISSED_KEY, "true");
    } catch {
      // The prompt can still hide for this render if session storage is unavailable.
    }
  };

  const openMenuFromKeyboard = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    initialMenuFocusRef.current = event.key === "ArrowUp" ? "last" : "first";
    setIsMenuOpen(true);
    if (isMenuOpen) {
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
        MENU_ITEM_SELECTOR,
      );
      (event.key === "ArrowUp" ? items?.[items.length - 1] : items?.[0])?.focus();
    }
  };

  const handleMenuKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
  ): void => {
    if (event.key === "Tab") {
      window.setTimeout(() => setIsMenuOpen(false), 0);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(MENU_ITEM_SELECTOR) ?? [],
    );
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home"
      ? 0
      : event.key === "End"
        ? items.length - 1
        : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  const selectMenuAction = (action: () => void): void => {
    setIsMenuOpen(false);
    action();
  };

  const renderThemeSelector = () => (
    <div className="profile-dropdown__theme">
      <span className="profile-dropdown__theme-label">
        <SunMoon aria-hidden="true" size={18} strokeWidth={1.7} />
        Theme
      </span>
      <ThemeModeControl />
    </div>
  );

  const renderReportAction = () => onOpenReport ? (
    <button
      className="profile-dropdown__item"
      role="menuitem"
      tabIndex={-1}
      type="button"
      onClick={() => selectMenuAction(onOpenReport)}
    >
      <Bug aria-hidden="true" size={18} strokeWidth={1.7} />
      Report an issue
    </button>
  ) : null;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const root = rootRef.current;
    if (!isMenuOpen || !menu || !root) return;

    const positionMenu = (): void => {
      menu.style.right = "0px";
      const { left, right } = menu.getBoundingClientRect();
      if (left < 12) menu.style.right = `${left - 12}px`;
      else if (right > window.innerWidth - 12) {
        menu.style.right = `${right - window.innerWidth + 12}px`;
      }
      const menuTop = root.getBoundingClientRect().top + menu.offsetTop;
      menu.style.maxHeight = `${Math.max(0, window.innerHeight - menuTop - 12)}px`;
    };

    positionMenu();
    window.addEventListener("resize", positionMenu);
    return () => window.removeEventListener("resize", positionMenu);
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isAuthenticated && !isEmailVerificationPending) {
      setIsMenuOpen(false);
    }
  }, [isAuthenticated, isEmailVerificationPending]);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
        profileTriggerRef.current?.focus();
      }
    };

    const handleFocusIn = (event: FocusEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    const menuItems = menuRef.current?.querySelectorAll<HTMLButtonElement>(MENU_ITEM_SELECTOR);
    const firstItem = initialMenuFocusRef.current === "last"
      ? menuItems?.[menuItems.length - 1]
      : menuItems?.[0];
    firstItem?.focus();

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("focusin", handleFocusIn);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("focusin", handleFocusIn);
    };
  }, [isMenuOpen]);

  if (!isAuthenticated && isEmailVerificationPending) {
    return (
      <div ref={rootRef} className="session-nav">
        <button
          ref={profileTriggerRef}
          aria-controls={isMenuOpen ? profileMenuId : undefined}
          aria-expanded={isMenuOpen}
          aria-haspopup="menu"
          aria-label="Open pending verification menu"
          className="session-nav__trigger"
          title="Email verification pending"
          type="button"
          onClick={() => setIsMenuOpen((current) => !current)}
          onKeyDown={openMenuFromKeyboard}
        >
          <span className="session-nav__avatar">
            {userPicture ? (
              <img
                alt=""
                className="session-nav__avatar-image"
                src={userPicture}
              />
            ) : (
              buildInitials(userName ?? userEmail ?? "Pending account")
            )}
          </span>
          <span
            className="session-nav__status-dot session-nav__status-dot--pending"
            title="Email verification pending"
          />
        </button>

        {isMenuOpen ? (
          <div
            ref={menuRef}
            id={profileMenuId}
            className="profile-dropdown"
            aria-label="Pending verification menu"
            role="menu"
            onKeyDown={handleMenuKeyDown}
          >
            <section className="session-nav__profile-summary">
              <span className="session-nav__profile-avatar">
                {userPicture ? (
                  <img
                    alt=""
                    className="session-nav__avatar-image"
                    src={userPicture}
                  />
                ) : (
                  buildInitials(userName ?? userEmail ?? "Pending account")
                )}
              </span>
              <span className="session-nav__profile-copy">
                <span className="session-nav__menu-label">Verification pending</span>
                <strong>{pendingDisplayName}</strong>
                {userEmail && userEmail !== pendingDisplayName ? (
                  <span>{userEmail}</span>
                ) : null}
                <span className="session-nav__account-line">
                  Status <b>Email not verified</b>
                </span>
              </span>
            </section>

            <p className="session-nav__menu-note session-nav__menu-note--warning">
              Verify your email before continuing, or sign out to use another
              account.
            </p>

            {renderThemeSelector()}
            <div className="profile-dropdown__divider" role="separator" />
            {renderReportAction()}

            <button
              className="profile-dropdown__item"
              role="menuitem"
              tabIndex={-1}
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                logout();
              }}
            >
              <LogOut aria-hidden="true" size={16} strokeWidth={2} />
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div ref={rootRef} className="session-nav session-nav--guest">
        <div className="session-nav__auth-actions">
          <button
            className="session-nav__signin"
            disabled={isLoading || !isConfigured}
            type="button"
            onClick={() => {
              setIsMenuOpen(false);
              void login();
            }}
          >
            <LogIn aria-hidden="true" size={15} strokeWidth={2} />
            {isLoading ? "Loading..." : "Sign in"}
          </button>
          <button
            className="session-nav__signin session-nav__signin--signup"
            disabled={isLoading || !isConfigured}
            type="button"
            onClick={() => {
              dismissGuestSignupPrompt();
              setIsMenuOpen(false);
              void login({ intent: "signup" });
            }}
          >
            <UserPlus aria-hidden="true" size={15} strokeWidth={2} />
            {isLoading ? "Loading..." : "Sign up"}
          </button>
        </div>

        <button
          ref={profileTriggerRef}
          aria-controls={isMenuOpen ? profileMenuId : undefined}
          aria-expanded={isMenuOpen}
          aria-haspopup="menu"
          aria-label="Open preferences menu"
          className="session-nav__trigger"
          type="button"
          onClick={() => {
            initialMenuFocusRef.current = "first";
            setIsMenuOpen((current) => !current);
          }}
          onKeyDown={openMenuFromKeyboard}
        >
          <CircleUserRound aria-hidden="true" size={22} strokeWidth={1.6} />
        </button>

        {isMenuOpen ? (
          <div
            ref={menuRef}
            id={profileMenuId}
            className="profile-dropdown"
            aria-label="Preferences menu"
            role="menu"
            onKeyDown={handleMenuKeyDown}
          >
            {renderThemeSelector()}
            <div className="profile-dropdown__divider" role="separator" />
            {renderReportAction()}
            <button
              className="profile-dropdown__item"
              disabled={isLoading || !isConfigured}
              role="menuitem"
              tabIndex={-1}
              type="button"
              onClick={() => {
                dismissGuestSignupPrompt();
                selectMenuAction(() => { void login({ intent: "signup" }); });
              }}
            >
              <UserPlus aria-hidden="true" size={18} strokeWidth={1.7} />
              Create a free account
            </button>
            <button
              className="profile-dropdown__item"
              disabled={isLoading || !isConfigured}
              role="menuitem"
              tabIndex={-1}
              type="button"
              onClick={() => selectMenuAction(() => { void login(); })}
            >
              <LogIn aria-hidden="true" size={18} strokeWidth={1.7} />
              Sign in
            </button>
          </div>
        ) : null}

        {shouldShowGuestSignupPrompt ? (
          <aside
            className="session-nav__signup-popout"
            aria-label="Signup invitation"
          >
            <span className="session-nav__signup-popout-title">
              New here?
            </span>
            <button
              aria-label="Dismiss signup invitation"
              className="session-nav__signup-popout-close"
              type="button"
              onClick={dismissGuestSignupPrompt}
            >
              <X aria-hidden="true" size={14} strokeWidth={2} />
            </button>
            <span className="session-nav__signup-popout-copy">
              Create a free account to use AI feedback and start practicing.
            </span>
          </aside>
        ) : null}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="session-nav">
      <button
        ref={profileTriggerRef}
        aria-controls={isMenuOpen ? profileMenuId : undefined}
        aria-expanded={isMenuOpen}
        aria-haspopup="menu"
        aria-label="Open profile menu"
        className="session-nav__trigger"
        title={`${backendStatusLabel}. ${backendStatusDetail}`}
        type="button"
        onClick={() => {
          initialMenuFocusRef.current = "first";
          setIsMenuOpen((current) => !current);
        }}
        onKeyDown={openMenuFromKeyboard}
      >
        <span className="session-nav__avatar">{initials}</span>
        <span
          className={`session-nav__status-dot session-nav__status-dot--${backendStatusTone}`}
          title={`${backendStatusLabel}. ${backendStatusDetail}`}
        />
      </button>

      {isMenuOpen ? (
        <div
          ref={menuRef}
          id={profileMenuId}
          className="profile-dropdown"
          aria-label="Profile menu"
          role="menu"
          onKeyDown={handleMenuKeyDown}
        >
          <button
            className="profile-dropdown__identity"
            disabled={!onOpenAccount}
            role="menuitem"
            tabIndex={-1}
            title={userEmail ?? displayName}
            type="button"
            onClick={() => onOpenAccount && selectMenuAction(onOpenAccount)}
          >
            <span className="profile-dropdown__avatar" aria-hidden="true">
              {userPicture ? <img alt="" src={userPicture} /> : initials}
            </span>
            <span className="profile-dropdown__identity-copy">
              <strong>{displayName}</strong>
              <span>{accountTypeLabel}</span>
            </span>
            <ChevronRight className="profile-dropdown__chevron" aria-hidden="true" size={17} />
          </button>

          {authNotice ? (
            <p
              className={`session-nav__menu-note profile-dropdown__notice ${
                authError
                  ? "session-nav__menu-note--error"
                  : "session-nav__menu-note--warning"
              }`}
            >
              {authNotice}
            </p>
          ) : null}

          <div className="profile-dropdown__divider" role="separator" />

          <div className="profile-dropdown__items" role="group" aria-label="Account">
            {onOpenPricing ? (
              <button
                className="profile-dropdown__item"
                role="menuitem"
                tabIndex={-1}
                type="button"
                onClick={() => selectMenuAction(onOpenPricing)}
              >
                <Sparkles aria-hidden="true" size={20} strokeWidth={1.7} />
                {billingAccount?.plan.tier === "pro" ? "Manage plan" : "Upgrade plan"}
              </button>
            ) : null}
            {onOpenPersonalization ? (
              <button
                aria-current={activeAccountSection === "learning" ? "page" : undefined}
                className="profile-dropdown__item"
                role="menuitem"
                tabIndex={-1}
                type="button"
                onClick={() => selectMenuAction(onOpenPersonalization)}
              >
                <Gauge aria-hidden="true" size={20} strokeWidth={1.7} />
                Personalization
              </button>
            ) : null}
            {onOpenAccount ? (
              <button
                aria-current={activeAccountSection === "profile" ? "page" : undefined}
                className="profile-dropdown__item"
                role="menuitem"
                tabIndex={-1}
                type="button"
                onClick={() => selectMenuAction(onOpenAccount)}
              >
                <CircleUserRound aria-hidden="true" size={20} strokeWidth={1.7} />
                Profile
              </button>
            ) : null}
            {onOpenSettings ? (
              <button
                aria-current={activeAccountSection === "plan" ? "page" : undefined}
                className="profile-dropdown__item"
                role="menuitem"
                tabIndex={-1}
                type="button"
                onClick={() => selectMenuAction(onOpenSettings)}
              >
                <Settings aria-hidden="true" size={20} strokeWidth={1.7} />
                Settings
              </button>
            ) : null}
          </div>

          {renderThemeSelector()}

          <div className="profile-dropdown__divider" role="separator" />

          <div className="profile-dropdown__items" role="group" aria-label="Help and session">
            {onOpenGuide ? (
              <button
                className="profile-dropdown__item"
                role="menuitem"
                tabIndex={-1}
                type="button"
                onClick={() => selectMenuAction(onOpenGuide)}
              >
                <LifeBuoy aria-hidden="true" size={20} strokeWidth={1.7} />
                Help
                <ChevronRight className="profile-dropdown__chevron" aria-hidden="true" size={16} />
              </button>
            ) : null}
            {renderReportAction()}
            <button
              className="profile-dropdown__item"
              role="menuitem"
              tabIndex={-1}
              type="button"
              onClick={() => selectMenuAction(logout)}
            >
              <LogOut aria-hidden="true" size={20} strokeWidth={1.7} />
              Log out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
