import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { frontendConfig } from "@/config/env";
import { resolveLaunchPath as resolveLaunchRoutePath } from "./route-policy";

export type AuthMode = "login" | "signup" | "reset-password";

export type AppRoute =
  | {
      name: "home";
    }
  | {
      name: "account";
    }
  | {
      name: "library";
    }
  | {
      name: "onboarding";
    }
  | {
      name: "playground";
      problemId: string;
    }
  | {
      name: "pricing";
    };

const normalizePath = (path: string): string => {
  const routePath = path.split(/[?#]/)[0] ?? path;
  const normalizedPath = routePath.startsWith("/")
    ? routePath
    : `/${routePath}`;

  if (normalizedPath.startsWith("//")) {
    return "/";
  }

  if (normalizedPath.length <= 1) {
    return "/";
  }

  return normalizedPath.replace(/\/+$/, "");
};

const parseRoute = (path: string): AppRoute => {
  const routePath = normalizePath(path);

  if (
    routePath === "" ||
    routePath === "/" ||
    routePath === "/home"
  ) {
    return {
      name: "home",
    };
  }

  if (routePath === "/problems" || routePath === "/library") {
    return {
      name: "library",
    };
  }

  if (routePath === "/pricing") {
    return {
      name: "pricing",
    };
  }

  if (routePath === "/onboarding" || routePath === "/setup") {
    return {
      name: "onboarding",
    };
  }

  if (routePath === "/account" || routePath === "/billing") {
    return {
      name: "account",
    };
  }

  if (routePath.startsWith("/playground/")) {
    const [, , rawProblemId] = routePath.split("/");

    if (rawProblemId) {
      return {
        name: "playground",
        problemId: decodeURIComponent(rawProblemId),
      };
    }
  }

  return {
    name: "home",
  };
};

export const buildHomeRoute = (): string => "/";

export const buildLibraryRoute = (): string => "/problems";

export const buildPricingRoute = (): string => "/pricing";

export const buildOnboardingRoute = (): string => "/onboarding";

export const buildAccountRoute = (): string => "/account";

export const buildPlaygroundRoute = (problemId: string): string =>
  `/playground/${encodeURIComponent(problemId)}`;

export const getCurrentRoutePath = (): string =>
  `${window.location.pathname}${window.location.search}`;

export const scrollPageToTop = (): void => {
  document.body.scrollTo(0, 0);
};

const PAGE_SCROLL_STATE = "systemDesignParkPageScroll";
let scrollEntrySequence = 0;
type PageScrollEntry = { id: string; top: number };

const createScrollEntry = (): PageScrollEntry => ({
  id: `${Date.now()}-${++scrollEntrySequence}`,
  top: 0,
});

const getScrollEntry = (): PageScrollEntry => {
  const entry = window.history.state?.[PAGE_SCROLL_STATE];
  if (typeof entry?.id === "string" && typeof entry?.top === "number") {
    return entry;
  }
  const nextEntry = createScrollEntry();
  window.history.replaceState(
    { ...window.history.state, [PAGE_SCROLL_STATE]: nextEntry }, document.title,
  );
  return nextEntry;
};

const getLegacyHashPath = (): string | null => {
  const { hash } = window.location;

  if (!hash.startsWith("#/")) {
    return null;
  }

  const legacyPath = hash.replace(/^#/, "");

  return legacyPath || "/";
};

// Apply the same policy to direct visits, legacy hashes, and Auth0 return paths.
const resolveLaunchPath = (path: string): string =>
  resolveLaunchRoutePath(path, window.location.origin, frontendConfig.features.pricing);

const getBrowserRoutePath = (): string =>
  resolveLaunchPath(
    getLegacyHashPath() ?? getCurrentRoutePath() + window.location.hash,
  );

const replaceRetiredBetaPath = (): string => {
  const currentPath = getCurrentRoutePath() + window.location.hash;
  const nextPath = resolveLaunchPath(currentPath);

  if (nextPath !== currentPath) {
    window.history.replaceState(window.history.state, document.title, nextPath);
  }
  return nextPath;
};

const migrateLegacyHashPath = (): string => {
  const legacyPath = getLegacyHashPath();

  if (!legacyPath) {
    return getCurrentRoutePath();
  }

  const legacySearchStart = legacyPath.indexOf("?");
  const legacyPathname =
    legacySearchStart >= 0 ? legacyPath.slice(0, legacySearchStart) : legacyPath;
  const legacySearch =
    legacySearchStart >= 0 ? legacyPath.slice(legacySearchStart) : "";
  const nextPath = `${normalizePath(legacyPathname)}${
    window.location.search || legacySearch
  }`;

  window.history.replaceState({}, document.title, nextPath);

  return nextPath;
};

export const useAppRoute = () => {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(getBrowserRoutePath()),
  );
  const scrollPositionsRef = useRef(new Map<string, number>());
  const activeScrollEntryRef = useRef<string | null>(null);
  const pendingScrollTopRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (pendingScrollTopRef.current === null) return;
    document.body.scrollTo(0, pendingScrollTopRef.current);
    pendingScrollTopRef.current = null;
  }, [route]);

  useEffect(() => {
    const handlePopState = (): void => {
      migrateLegacyHashPath();
      replaceRetiredBetaPath();
      const entry = getScrollEntry();
      activeScrollEntryRef.current = entry.id;
      pendingScrollTopRef.current = scrollPositionsRef.current.get(entry.id) ?? entry.top;
      setRoute(parseRoute(getBrowserRoutePath()));
    };

    const rememberScroll = (): void => {
      if (activeScrollEntryRef.current) {
        scrollPositionsRef.current.set(activeScrollEntryRef.current, document.body.scrollTop);
      }
    };
    const persistScroll = (): void => {
      const entry = getScrollEntry();
      window.history.replaceState({
        ...window.history.state,
        [PAGE_SCROLL_STATE]: { ...entry, top: document.body.scrollTop },
      }, document.title);
    };

    const handlePageKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest('[role="menu"]')) return;
      const isPageRoot = target === document.body || target === document.documentElement;
      if (!isPageRoot && !target.closest(".app-toolbar")) return;
      if (getComputedStyle(document.body).overflowY === "hidden") return;

      const page = document.body.clientHeight * 0.9;
      let top = document.body.scrollTop;
      switch (event.key) {
        case "PageDown": top += page; break;
        case "PageUp": top -= page; break;
        case "ArrowDown": top += 40; break;
        case "ArrowUp": top -= 40; break;
        case "Home": top = 0; break;
        case "End": top = document.body.scrollHeight; break;
        case " ":
          if (target.closest("button")) return;
          top += event.shiftKey ? -page : page;
          break;
        default: return;
      }
      event.preventDefault();
      document.body.scrollTo(0, top);
    };

    migrateLegacyHashPath();
    replaceRetiredBetaPath();
    handlePopState();
    window.addEventListener("popstate", handlePopState);
    document.body.addEventListener("scroll", rememberScroll, { passive: true });
    window.addEventListener("pagehide", persistScroll);
    window.addEventListener("keydown", handlePageKey);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      document.body.removeEventListener("scroll", rememberScroll);
      window.removeEventListener("pagehide", persistScroll);
      window.removeEventListener("keydown", handlePageKey);
    };
  }, []);

  const navigateTo = useCallback(
    (path: string, options: { replace?: boolean } = {}): void => {
      const nextPath = resolveLaunchPath(path);
      if (nextPath === getCurrentRoutePath() + window.location.hash) {
        return;
      }

      const currentEntry = getScrollEntry();
      const currentScrollTop = document.body.scrollTop;
      scrollPositionsRef.current.set(currentEntry.id, currentScrollTop);
      window.history.replaceState({
        ...window.history.state,
        [PAGE_SCROLL_STATE]: { ...currentEntry, top: currentScrollTop },
      }, document.title);

      const nextEntry = createScrollEntry();

      if (options.replace) {
        window.history.replaceState(
          { ...window.history.state, [PAGE_SCROLL_STATE]: nextEntry }, document.title, nextPath,
        );
      } else {
        window.history.pushState({ [PAGE_SCROLL_STATE]: nextEntry }, document.title, nextPath);
      }
      activeScrollEntryRef.current = nextEntry.id;
      pendingScrollTopRef.current = 0;
      setRoute(parseRoute(getCurrentRoutePath()));
    },
    [],
  );

  const goToLibrary = (): void => {
    navigateTo(buildLibraryRoute());
  };

  const goToPricing = (): void => {
    navigateTo(buildPricingRoute());
  };

  const goToOnboarding = (): void => {
    navigateTo(buildOnboardingRoute());
  };

  const goToAccount = (): void => {
    navigateTo(buildAccountRoute());
  };

  const goToHome = (): void => {
    navigateTo(buildHomeRoute());
  };

  const goToPlayground = (problemId: string): void => {
    navigateTo(buildPlaygroundRoute(problemId));
  };

  return {
    route,
    goToAccount,
    goToHome,
    goToLibrary,
    goToOnboarding,
    goToPlayground,
    goToPricing,
    goToPath: navigateTo,
  };
};
