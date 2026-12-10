import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type ThemePreference = "system" | "light" | "dark";
type ResolvedTheme = "light" | "dark";
type LegacyMediaQueryList = MediaQueryList & {
  addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
};

const STORAGE_KEY = "system-design-lab.theme-preference";
const SYSTEM_THEME_MEDIA_QUERY = "(prefers-color-scheme: dark)";

const getSystemTheme = (): ResolvedTheme =>
  window.matchMedia(SYSTEM_THEME_MEDIA_QUERY).matches ? "dark" : "light";

const applyTheme = (theme: ResolvedTheme): void => {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
};

const readInitialPreference = (): ThemePreference => {
  let preference: ThemePreference = "system";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "system" || stored === "light" || stored === "dark") {
      preference = stored;
    }
  } catch {
    // Theme changes still work when browser storage is unavailable.
  }
  applyTheme(preference === "system" ? getSystemTheme() : preference);
  return preference;
};

const ThemeModeContext = createContext<{
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
} | null>(null);

export const ThemeModeProvider = ({ children }: { children: ReactNode }) => {
  const [preference, setPreference] = useState<ThemePreference>(readInitialPreference);
  const resolvedTheme = useMemo(
    () => preference === "system" ? getSystemTheme() : preference,
    [preference],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Keep the current selection for this visit without persistent storage.
    }
    applyTheme(resolvedTheme);
  }, [preference, resolvedTheme]);

  useEffect(() => {
    if (preference !== "system") return;
    const mediaQuery = window.matchMedia(SYSTEM_THEME_MEDIA_QUERY) as LegacyMediaQueryList;
    const handleChange = (): void => applyTheme(mediaQuery.matches ? "dark" : "light");
    if (mediaQuery.addEventListener) mediaQuery.addEventListener("change", handleChange);
    else mediaQuery.addListener?.(handleChange);
    return () => {
      if (mediaQuery.removeEventListener) mediaQuery.removeEventListener("change", handleChange);
      else mediaQuery.removeListener?.(handleChange);
    };
  }, [preference]);

  return (
    <ThemeModeContext.Provider value={{ preference, setPreference }}>
      {children}
    </ThemeModeContext.Provider>
  );
};

export const useThemeMode = () => {
  const context = useContext(ThemeModeContext);
  if (!context) throw new Error("Theme controls require ThemeModeProvider.");
  return context;
};
