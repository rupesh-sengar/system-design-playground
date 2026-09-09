import { useEffect, useState } from "react";

export type AuthMode = "login" | "signup" | "reset-password";

export type AppRoute =
  | {
      name: "home";
    }
  | {
      name: "account";
    }
  | {
      name: "betaApprovals";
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
  const routePath = path.split("?")[0] ?? path;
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

  if (routePath === "/beta-approvals") {
    return {
      name: "betaApprovals",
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

export const buildBetaApprovalsRoute = (): string => "/beta-approvals";

export const buildOnboardingRoute = (): string => "/onboarding";

export const buildAccountRoute = (): string => "/account";

export const buildPlaygroundRoute = (problemId: string): string =>
  `/playground/${encodeURIComponent(problemId)}`;

export const getCurrentRoutePath = (): string =>
  `${window.location.pathname}${window.location.search}`;

const getLegacyHashPath = (): string | null => {
  const { hash } = window.location;

  if (!hash.startsWith("#/")) {
    return null;
  }

  const legacyPath = hash.replace(/^#/, "");

  return legacyPath || "/";
};

const getBrowserRoutePath = (): string =>
  getLegacyHashPath() ?? getCurrentRoutePath();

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

  useEffect(() => {
    const handlePopState = (): void => {
      setRoute(parseRoute(getBrowserRoutePath()));
    };

    setRoute(parseRoute(migrateLegacyHashPath()));
    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  const navigateTo = (path: string): void => {
    if (path === getCurrentRoutePath()) {
      return;
    }

    window.history.pushState({}, document.title, path);
    setRoute(parseRoute(path));
  };

  const goToLibrary = (): void => {
    navigateTo(buildLibraryRoute());
  };

  const goToPricing = (): void => {
    navigateTo(buildPricingRoute());
  };

  const goToBetaApprovals = (): void => {
    navigateTo(buildBetaApprovalsRoute());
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
    goToBetaApprovals,
    goToHome,
    goToLibrary,
    goToOnboarding,
    goToPlayground,
    goToPricing,
    goToPath: navigateTo,
  };
};
