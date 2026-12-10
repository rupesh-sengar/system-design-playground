import {
  type MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AlertTriangle } from "lucide-react";
import {
  findProblemById,
  isFreeStarterProblem,
  ProblemCatalogPanel,
  problems,
  useProblemLibrary,
} from "@/features/problem-library";
import { LandingPage } from "@/features/landing";
import { IssueReportDialog } from "@/features/issue-reporting";
import { AccountBillingPage, PricingPage } from "@/features/billing";
import {
  NewUserTutorial,
  OnboardingPage,
  type TutorialRouteTarget,
} from "@/features/onboarding";
import { useAppAuth } from "@/features/auth/app-auth";
import { AuthReturnNotice } from "@/features/auth/components/AuthReturnNotice";
import { AuthSessionControl } from "@/features/auth/components/AuthSessionControl";
import {
  buildLibraryRoute,
  buildPricingRoute,
  getCurrentRoutePath,
  scrollPageToTop,
  useAppRoute,
} from "@/app/router";
import { trackEvent } from "@/shared/analytics/analytics";
import { PracticePlaygroundPage } from "@/features/practice-playground";
import { frontendConfig } from "@/config/env";
import { useToast } from "@/shared/toast/toast-provider";
import "@/app/app-shell.css";
import "@/shared/ui/shared-ui.css";
import "@/styles/theme-overhaul.css";
import "@/app/app-navigation.css";
import "@/features/practice-playground/components/playground-sidebar-appearance.css";

const NEW_USER_TUTORIAL_STORAGE_KEY =
  "system-design-lab.new-user-tutorial.seen.v1";

export default function App() {
  const { features } = frontendConfig;
  const toast = useToast();
  const { isAuthenticated, userEmail, userName } = useAppAuth();
  const {
    goToHome,
    goToLibrary,
    goToPath,
    goToPlayground,
    goToPricing,
    route,
  } = useAppRoute();
  const [isIssueReportOpen, setIsIssueReportOpen] = useState(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const lastNonAccountPathRef = useRef("/");
  const toolbarRef = useRef<HTMLElement | null>(null);
  const lastTrackedRoutePathRef = useRef<string | null>(null);
  const {
    actions,
    access,
    bookmarkedIds,
    categories,
    difficultyCounts,
    difficultyLevels,
    filters,
    metrics,
    paginatedProblems,
    pagination,
    persistence,
    practicedIds,
    startedIds,
    visibleProblems,
  } = useProblemLibrary();
  const routeProblem =
    route.name === "playground" ? findProblemById(route.problemId) : null;
  const isProblemLocked = (problemId: string): boolean =>
    !access.hasPremiumCatalog && !isFreeStarterProblem(problemId);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsTutorialOpen(false);
      return;
    }

    try {
      if (window.localStorage.getItem(NEW_USER_TUTORIAL_STORAGE_KEY)) {
        return;
      }

      setIsTutorialOpen(true);
    } catch {
      setIsTutorialOpen(true);
    }
  }, [isAuthenticated]);

  const handlePickRandomProblem = (): void => {
    const randomProblemCandidates = visibleProblems.filter(
      (problem) => !isProblemLocked(problem.id),
    );

    if (randomProblemCandidates.length === 0) {
      trackEvent("random_problem_clicked", {
        candidateCount: 0,
      });
      toast.info("No accessible problems match these filters. Clear the filters to find a starter problem.");
      return;
    }

    const randomIndex = Math.floor(
      Math.random() * randomProblemCandidates.length,
    );
    const randomProblem = randomProblemCandidates[randomIndex];

    trackEvent("random_problem_clicked", {
      candidateCount: randomProblemCandidates.length,
      category: randomProblem.category,
      difficulty: randomProblem.difficulty,
      problemId: randomProblem.id,
    });
    actions.selectProblem(randomProblem.id);

    goToPlayground(randomProblem.id);
  };

  const handleSelectProblem = (problemId: string): void => {
    const selectedProblem = findProblemById(problemId);
    const isLocked = isProblemLocked(problemId);

    trackEvent("problem_selected", {
      category: selectedProblem?.category,
      difficulty: selectedProblem?.difficulty,
      isLocked,
      problemId,
    });
    actions.selectProblem(problemId);

    if (isLocked) {
      if (features.pricing) {
        goToPricing();
      } else {
        toast.info("This problem isn't included in Free access. Choose an unlocked starter problem to keep practicing.");
      }
      return;
    }

    goToPlayground(problemId);
  };

  const handleCloseTutorial = useCallback((): void => {
    setIsTutorialOpen(false);

    try {
      window.localStorage.setItem(NEW_USER_TUTORIAL_STORAGE_KEY, "true");
    } catch {
      // The tutorial can still be used if storage is unavailable.
    }
  }, []);

  const handleTutorialNavigate = useCallback(
    (targetRoute: TutorialRouteTarget): void => {
      if (targetRoute === "home") {
        goToHome();
        return;
      }

      if (targetRoute === "library") {
        goToLibrary();
        return;
      }

      const starterProblem = routeProblem ?? visibleProblems[0] ?? problems[0];

      if (!starterProblem) {
        goToLibrary();
        return;
      }

      actions.selectProblem(starterProblem.id);
      goToPlayground(starterProblem.id);
    },
    [
      actions,
      goToHome,
      goToLibrary,
      goToPlayground,
      routeProblem,
      visibleProblems,
    ],
  );

  const toolbarContext =
    route.name === "home"
      ? "Home"
      : route.name === "playground"
        ? "Practice Playground"
        : route.name === "pricing"
          ? "Pricing"
          : route.name === "onboarding" && features.onboarding
            ? "Setup"
            : route.name === "account"
              ? "Account"
              : "Problem Library";

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const updateHeight = (): void => {
      document.documentElement.style.setProperty(
        "--app-nav-height", `${Math.ceil(toolbar.getBoundingClientRect().height)}px`,
      );
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [route.name]);

  useEffect(() => {
    if (route.name !== "account") {
      lastNonAccountPathRef.current = getCurrentRoutePath() || "/";
    }
  }, [route]);

  useEffect(() => {
    const routePath = getCurrentRoutePath() || "/";

    if (lastTrackedRoutePathRef.current === routePath) {
      return;
    }

    lastTrackedRoutePathRef.current = routePath;
    trackEvent("route_viewed", {
      problemId: route.name === "playground" ? route.problemId : undefined,
      routeName: route.name,
    });
  }, [route]);

  const handleCloseAccount = useCallback((): void => {
    goToPath(lastNonAccountPathRef.current || "/");
  }, [goToPath]);

  const handleOpenAccountSection = useCallback(
    (section: "profile" | "learning" | "plan"): void => {
      trackEvent("account_opened", {
        routeName: route.name,
      });
      goToPath(`/account?section=${section}`);
      scrollPageToTop();
    },
    [goToPath, route.name],
  );

  const handleOpenAccount = useCallback((): void => {
    handleOpenAccountSection("profile");
  }, [handleOpenAccountSection]);

  const handleOpenIssueReport = (): void => {
    trackEvent("issue_report_opened", {
      problemId: route.name === "playground" ? route.problemId : undefined,
      routeName: route.name,
    });
    setIsIssueReportOpen(true);
  };

  const handleNavigation = (event: MouseEvent<HTMLAnchorElement>, path: string): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goToPath(path);
    scrollPageToTop();
  };

  const renderToolbar = () => (
    <header ref={toolbarRef} className="app-toolbar app-toolbar--navigation">
      <div className="app-toolbar__left">
        <button
          aria-label="Go to home"
          className="app-toolbar__brand"
          type="button"
          onClick={() => {
            goToHome();
            scrollPageToTop();
          }}
        >
          <span className="app-toolbar__brand-mark" aria-hidden="true" />
          <span className="app-toolbar__brand-copy">
            <span className="eyebrow app-toolbar__brand-name">
              <span>System Design</span>
              <span>Park</span>
            </span>
            <span className="app-toolbar__brand-context">
              {toolbarContext}
            </span>
          </span>
        </button>
      </div>

      <nav className="app-navigation" aria-label="Main navigation">
        <a
          aria-current={route.name === "library" ? "page" : route.name === "playground" ? "location" : undefined}
          className="app-navigation__link"
          href={buildLibraryRoute()}
          onClick={(event) => handleNavigation(event, buildLibraryRoute())}
        >
          Problems
        </a>
        {features.pricing ? <a
          aria-current={route.name === "pricing" ? "page" : undefined}
          className="app-navigation__link"
          href={buildPricingRoute()}
          onClick={(event) => handleNavigation(event, buildPricingRoute())}
        >
          Pricing
        </a> : null}
      </nav>

      <div className="app-toolbar__controls">
        {route.name !== "playground" && persistence.errorMessage ? (
          <span
            aria-label={persistence.errorMessage}
            className="app-toolbar__sync-status"
            role="status"
            title={persistence.errorMessage}
          >
            <AlertTriangle aria-hidden="true" size={14} strokeWidth={2} />
            Sync issue
          </span>
        ) : null}
        <AuthSessionControl
          activeAccountSection={
            route.name === "account"
              ? new URLSearchParams(window.location.search).get("section") ?? "profile"
              : null
          }
          onOpenAccount={handleOpenAccount}
          onOpenPersonalization={() => handleOpenAccountSection("learning")}
          onOpenPricing={features.pricing ? () => {
            goToPricing();
            scrollPageToTop();
          } : undefined}
          onOpenSettings={() => handleOpenAccountSection("plan")}
          onOpenReport={handleOpenIssueReport}
          onOpenGuide={
            isAuthenticated ? () => setIsTutorialOpen(true) : undefined
          }
          showGuestSignupPrompt={route.name === "home"}
        />
      </div>
    </header>
  );

  const renderHeader = () => (
    <>
      {renderToolbar()}
      <AuthReturnNotice />
    </>
  );

  const renderTutorial = () => (
    <NewUserTutorial
      currentRoute={
        route.name === "home" ||
        route.name === "library" ||
        route.name === "playground"
          ? route.name
          : "home"
      }
      isOpen={isAuthenticated && isTutorialOpen}
      onClose={handleCloseTutorial}
      onNavigate={handleTutorialNavigate}
    />
  );

  const renderOverlays = () => (
    <>
      <IssueReportDialog
        isOpen={isIssueReportOpen}
        problemId={route.name === "playground" ? route.problemId : null}
        problemTitle={routeProblem?.title ?? null}
        reporterEmail={isAuthenticated ? userEmail : null}
        reporterName={isAuthenticated ? userName : null}
        routeName={route.name}
        onClose={() => setIsIssueReportOpen(false)}
      />
      {renderTutorial()}
    </>
  );

  if (route.name === "playground") {
    return (
      <div className="shell shell--playground">
        {renderHeader()}

        <PracticePlaygroundPage
          isPracticed={routeProblem ? practicedIds.has(routeProblem.id) : false}
          isStarted={routeProblem ? startedIds.has(routeProblem.id) : false}
          problem={routeProblem}
          onBack={goToLibrary}
          onMarkPracticed={() => {
            if (!routeProblem || practicedIds.has(routeProblem.id)) {
              return;
            }

            actions.togglePracticed(routeProblem.id);
          }}
          onMarkStarted={() => {
            if (!routeProblem || startedIds.has(routeProblem.id)) {
              return;
            }

            actions.setStarted(routeProblem.id, true);
          }}
          onUnmarkStarted={() => {
            if (!routeProblem || !startedIds.has(routeProblem.id)) {
              return;
            }

            actions.setStarted(routeProblem.id, false);
          }}
          onOpenPricing={goToPricing}
        />
        {renderOverlays()}
      </div>
    );
  }

  if (route.name === "home") {
    return (
      <div className="shell shell--landing">
        {renderHeader()}

        <LandingPage
          categories={categories}
          featuredProblems={problems.slice(0, 3)}
          hasPremiumAccess={access.hasPremiumCatalog}
          metrics={metrics}
          practicedIds={practicedIds}
          onOpenLibrary={goToLibrary}
          onPickRandomProblem={handlePickRandomProblem}
          onSelectProblem={handleSelectProblem}
        />
        {renderOverlays()}
      </div>
    );
  }

  if (route.name === "pricing" && features.pricing) {
    return (
      <div className="shell">
        {renderHeader()}

        <PricingPage
          onOpenAccount={handleOpenAccount}
          onStartLearning={goToLibrary}
        />
        {renderOverlays()}
      </div>
    );
  }

  if (route.name === "onboarding" && features.onboarding) {
    return (
      <div className="shell">
        {renderHeader()}

        <OnboardingPage
          onOpenLibrary={goToLibrary}
          onOpenPricing={features.billing ? goToPricing : goToLibrary}
        />
        {renderOverlays()}
      </div>
    );
  }

  if (route.name === "account") {
    return (
      <div className="shell">
        {renderHeader()}

        <AccountBillingPage
          routePath={getCurrentRoutePath()}
          onClose={handleCloseAccount}
          onOpenPricing={goToPricing}
          onOpenSupport={handleOpenIssueReport}
          onStartLearning={handleSelectProblem}
        />
        {renderOverlays()}
      </div>
    );
  }

  return (
    <div className="shell">
      {renderHeader()}

      <main className="workspace workspace--library-only">
        <ProblemCatalogPanel
          access={access}
          bookmarkedIds={bookmarkedIds}
          categories={categories}
          difficultyCounts={difficultyCounts}
          difficultyLevels={difficultyLevels}
          filters={filters}
          metrics={metrics}
          paginatedProblems={paginatedProblems}
          pagination={pagination}
          persistence={persistence}
          practicedIds={practicedIds}
          startedIds={startedIds}
          onCategoryChange={actions.setCategory}
          onClearFilters={actions.clearFilters}
          onDifficultyChange={actions.setDifficulty}
          onPageChange={actions.setCurrentPage}
          onPickRandomProblem={handlePickRandomProblem}
          onResetProgress={actions.resetProgress}
          onSearchChange={actions.setSearch}
          onSelectProblem={handleSelectProblem}
          onSortChange={actions.setSortBy}
          onStatusChange={actions.setStatus}
          onToggleBookmark={actions.toggleBookmark}
        />
      </main>
      {renderOverlays()}
    </div>
  );
}
