import { type ThemePreference, useThemeMode } from "../theme-mode";
import "./theme-mode-control.css";

const ThemeIcon = ({ mode }: { mode: ThemePreference }) => {
  if (mode === "system") {
    return (
      <svg
        aria-hidden="true"
        fill="none"
        height="18"
        viewBox="0 0 24 24"
        width="18"
      >
        <rect
          height="12"
          rx="2.5"
          stroke="currentColor"
          strokeWidth="1.8"
          width="16"
          x="4"
          y="5"
        />
        <path
          d="M9 19h6M11 17v2M13 17v2"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  if (mode === "light") {
    return (
      <svg
        aria-hidden="true"
        fill="none"
        height="18"
        viewBox="0 0 24 24"
        width="18"
      >
        <circle
          cx="12"
          cy="12"
          r="4.25"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path
          d="M12 2.75v2.5M12 18.75v2.5M21.25 12h-2.5M5.25 12h-2.5M18.54 5.46l-1.77 1.77M7.23 16.77l-1.77 1.77M18.54 18.54l-1.77-1.77M7.23 7.23L5.46 5.46"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="18"
      viewBox="0 0 24 24"
      width="18"
    >
      <path
        d="M18.5 14.8A7.8 7.8 0 1 1 9.2 5.5a6.4 6.4 0 0 0 9.3 9.3Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
};

export const ThemeModeControl = () => {
  const { preference, setPreference } = useThemeMode();

  return (
    <div className="theme-control theme-control--dropdown">
      <div
        aria-label="Theme"
        className="theme-control__group"
        role="group"
      >
        {(["system", "light", "dark"] as const).map((option) => (
          <button
            key={option}
            aria-checked={preference === option}
            aria-label={
              option === "system"
                ? "Use system theme"
                : option === "light"
                  ? "Use light theme"
                  : "Use dark theme"
            }
            className={`theme-control__button ${
              preference === option ? "theme-control__button--active" : ""
            }`}
            role="menuitemradio"
            tabIndex={-1}
            title={
              option === "system"
                ? "Auto"
                : option === "light"
                  ? "Light"
                  : "Dark"
            }
            type="button"
            onClick={() => setPreference(option)}
          >
            <ThemeIcon mode={option} />
          </button>
        ))}
      </div>
    </div>
  );
};
