import { frontendConfig } from "@/config/env";

type AnalyticsPrimitive = boolean | number | string | null;
export type AnalyticsProperties = Record<
  string,
  | AnalyticsPrimitive
  | AnalyticsPrimitive[]
  | Record<string, AnalyticsPrimitive>
  | undefined
>;

export type AnalyticsEventName =
  | "account_opened"
  | "ai_hints_requested"
  | "ai_validation_requested"
  | "beta_cta_clicked"
  | "beta_explore_clicked"
  | "beta_waitlist_join_failed"
  | "beta_waitlist_join_succeeded"
  | "checkout_clicked"
  | "issue_report_opened"
  | "issue_report_submitted"
  | "onboarding_save_clicked"
  | "plan_selected"
  | "playground_surface_changed"
  | "practice_stage_changed"
  | "practice_stage_completion_toggled"
  | "problem_selected"
  | "random_problem_clicked"
  | "route_viewed";

interface AnalyticsEventPayload {
  anonymousId: string;
  clientEventId: string;
  environment: string;
  eventName: AnalyticsEventName;
  occurredAt: string;
  properties: Record<string, unknown>;
  routePath: string;
  sessionId: string;
}

const ANALYTICS_ANONYMOUS_ID_KEY =
  "system-design-park.analytics.anonymous-id.v1";
const ANALYTICS_SESSION_ID_KEY =
  "system-design-park.analytics.session-id.v1";
const FLUSH_DELAY_MS = 2_000;
const FLUSH_BATCH_SIZE = 20;
const MAX_QUEUE_SIZE = 100;

let anonymousIdFallback: string | null = null;
let sessionIdFallback: string | null = null;
let flushTimer: number | null = null;
let hasInitialized = false;
let isFlushing = false;
let pendingEvents: AnalyticsEventPayload[] = [];

const isBrowser = (): boolean => typeof window !== "undefined";

const createClientId = (): string => {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
};

const readStoredId = (
  storage: Storage,
  key: string,
  fallbackValue: string | null,
): string | null => {
  try {
    return storage.getItem(key) ?? fallbackValue;
  } catch {
    return fallbackValue;
  }
};

const writeStoredId = (storage: Storage, key: string, value: string): void => {
  try {
    storage.setItem(key, value);
  } catch {
    return;
  }
};

const getAnonymousId = (): string => {
  if (!isBrowser()) {
    return anonymousIdFallback ?? createClientId();
  }

  const storedId = readStoredId(
    window.localStorage,
    ANALYTICS_ANONYMOUS_ID_KEY,
    anonymousIdFallback,
  );

  if (storedId) {
    anonymousIdFallback = storedId;
    return storedId;
  }

  const nextId = createClientId();
  anonymousIdFallback = nextId;
  writeStoredId(window.localStorage, ANALYTICS_ANONYMOUS_ID_KEY, nextId);

  return nextId;
};

const getSessionId = (): string => {
  if (!isBrowser()) {
    return sessionIdFallback ?? createClientId();
  }

  const storedId = readStoredId(
    window.sessionStorage,
    ANALYTICS_SESSION_ID_KEY,
    sessionIdFallback,
  );

  if (storedId) {
    sessionIdFallback = storedId;
    return storedId;
  }

  const nextId = createClientId();
  sessionIdFallback = nextId;
  writeStoredId(window.sessionStorage, ANALYTICS_SESSION_ID_KEY, nextId);

  return nextId;
};

const getCurrentRoutePath = (): string => {
  if (!isBrowser()) {
    return "/";
  }

  return window.location.pathname || "/";
};

const isAnalyticsEnabled = (): boolean =>
  isBrowser() && frontendConfig.features.analytics;

const sanitizeProperties = (
  properties: AnalyticsProperties = {},
): Record<string, unknown> => {
  const sanitizedProperties: Record<string, unknown> = {};

  Object.entries(properties).forEach(([key, value]) => {
    if (value === undefined) {
      return;
    }

    sanitizedProperties[key] = value;
  });

  return sanitizedProperties;
};

const buildRequestBody = (events: AnalyticsEventPayload[]): string =>
  JSON.stringify({ events });

const postEvents = async (
  events: AnalyticsEventPayload[],
  keepalive = false,
): Promise<void> => {
  const response = await fetch(
    `${frontendConfig.apiBaseUrl}/v1/analytics/events`,
    {
      body: buildRequestBody(events),
      headers: {
        "Content-Type": "application/json",
      },
      keepalive,
      method: "POST",
    },
  );

  if (!response.ok) {
    throw new Error(`Analytics request failed with status ${response.status}.`);
  }
};

const sendBeaconEvents = (events: AnalyticsEventPayload[]): boolean => {
  if (!navigator.sendBeacon) {
    return false;
  }

  const payload = new Blob([buildRequestBody(events)], {
    type: "application/json",
  });

  return navigator.sendBeacon(
    `${frontendConfig.apiBaseUrl}/v1/analytics/events`,
    payload,
  );
};

export const flushAnalyticsEvents = async (
  options: { keepalive?: boolean; useBeacon?: boolean } = {},
): Promise<void> => {
  if (!isAnalyticsEnabled() || isFlushing || pendingEvents.length === 0) {
    return;
  }

  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }

  isFlushing = true;
  const events = pendingEvents.splice(0, FLUSH_BATCH_SIZE);

  try {
    if (options.useBeacon && sendBeaconEvents(events)) {
      return;
    }

    await postEvents(events, options.keepalive);
  } catch {
    pendingEvents = [...events, ...pendingEvents].slice(0, MAX_QUEUE_SIZE);
  } finally {
    isFlushing = false;
  }
};

const scheduleFlush = (): void => {
  if (!isAnalyticsEnabled() || flushTimer !== null) {
    return;
  }

  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushAnalyticsEvents();
  }, FLUSH_DELAY_MS);
};

export const trackEvent = (
  eventName: AnalyticsEventName,
  properties: AnalyticsProperties = {},
): void => {
  if (!isAnalyticsEnabled()) {
    return;
  }

  pendingEvents.push({
    anonymousId: getAnonymousId(),
    clientEventId: createClientId(),
    environment: frontendConfig.appEnv,
    eventName,
    occurredAt: new Date().toISOString(),
    properties: sanitizeProperties(properties),
    routePath: getCurrentRoutePath(),
    sessionId: getSessionId(),
  });
  pendingEvents = pendingEvents.slice(-MAX_QUEUE_SIZE);

  if (pendingEvents.length >= FLUSH_BATCH_SIZE) {
    void flushAnalyticsEvents();
    return;
  }

  scheduleFlush();
};

export const initializeAnalytics = (): void => {
  if (!isAnalyticsEnabled() || hasInitialized) {
    return;
  }

  hasInitialized = true;

  window.addEventListener("pagehide", () => {
    void flushAnalyticsEvents({ keepalive: true, useBeacon: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void flushAnalyticsEvents({ keepalive: true, useBeacon: true });
    }
  });
};
