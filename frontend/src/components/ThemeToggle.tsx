import { useEffect, useState, type ButtonHTMLAttributes } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type ThemeMode = "dark" | "light";

const THEME_STORAGE_KEY = "ie_theme";

function applyTheme(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("theme-transition");
  root.classList.toggle("light", mode === "light");
  root.classList.toggle("dark", mode === "dark");
  root.setAttribute("data-theme", mode);
  window.dispatchEvent(new CustomEvent<ThemeMode>("ie-theme-change", { detail: mode }));
}

function readStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    /* ignore storage errors */
  }
  return document.documentElement.classList.contains("light") ? "light" : "dark";
}

export interface ThemeToggleProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onChange"
> {
  showLabel?: boolean;
  size?: "sm" | "md";
  onThemeChange?: (theme: ThemeMode) => void;
}

export function ThemeToggle({
  showLabel = false,
  size = "md",
  className,
  onThemeChange,
  onClick,
  ...props
}: ThemeToggleProps) {
  const [theme, setTheme] = useState<ThemeMode>("dark");

  useEffect(() => {
    const initial = readStoredTheme();
    setTheme(initial);
    applyTheme(initial);

    const onExternalThemeChange = (event: Event) => {
      const next = (event as CustomEvent<ThemeMode>).detail;
      if (next === "light" || next === "dark") {
        setTheme(next);
      }
    };
    window.addEventListener("ie-theme-change", onExternalThemeChange);
    return () => window.removeEventListener("ie-theme-change", onExternalThemeChange);
  }, []);

  const toggleTheme = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;

    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
    applyTheme(next);
    onThemeChange?.(next);
  };

  const isDark = theme === "dark";
  const label = isDark ? "Light" : "Dark";
  const ariaLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={ariaLabel}
      aria-pressed={!isDark}
      title={ariaLabel}
      data-theme-mode={theme}
      className={cn(
        "theme-transition inline-flex items-center justify-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] hover:border-[var(--color-gold)]/60 hover:text-[var(--color-gold)] cursor-pointer shrink-0",
        size === "sm"
          ? showLabel
            ? "h-8 px-2.5 gap-1.5 text-xs font-medium"
            : "h-8 w-8"
          : showLabel
            ? "h-9 px-3 gap-2 text-xs font-medium"
            : "h-9 w-9",
        className,
      )}
      {...props}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
      )}
      {showLabel && <span className="whitespace-nowrap">{label}</span>}
    </button>
  );
}

export default ThemeToggle;
