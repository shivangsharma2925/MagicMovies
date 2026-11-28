import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

export const THEME_STORAGE_KEY = "mm-theme";

const ThemeContext = createContext({
  theme: "dark",
  mode: "system",
  setMode: () => {},
  setTheme: () => {},
  toggleTheme: () => {},
});

const systemTheme = () =>
  window.matchMedia?.("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";

// "light" | "dark" | "system" (no saved value also means "system")
const storedMode = () => {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    return t === "light" || t === "dark" || t === "system" ? t : "system";
  } catch {
    return "system";
  }
};

const resolve = (mode) => (mode === "system" ? systemTheme() : mode);

const applyTheme = (theme, animate) => {
  const root = document.documentElement;
  if (animate) {
    root.classList.add("theme-transition");
    window.setTimeout(() => root.classList.remove("theme-transition"), 300);
  }
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-bs-theme", theme); // keep Bootstrap components in sync
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "light" ? "#f4f5f9" : "#0b0b0f");
};

/**
 * Theme for this device. `mode` is what the user picked (light / dark / system);
 * `theme` is what is actually shown. The initial theme is applied by a small script in
 * index.html before React loads, so the page never flashes the wrong theme.
 */
export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(storedMode);
  const [theme, setThemeState] = useState(
    () =>
      document.documentElement.getAttribute("data-theme") ||
      resolve(storedMode()),
  );

  const setMode = useCallback((next) => {
    setModeState(next);
    const resolved = resolve(next);
    setThemeState(resolved);
    applyTheme(resolved, true);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* private mode: the choice just won't persist */
    }
  }, []);

  // The header button switches between light and dark explicitly.
  const toggleTheme = useCallback(
    () => setMode(theme === "light" ? "dark" : "light"),
    [theme, setMode],
  );

  // In "system" mode, follow OS changes live.
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    if (!mq || mode !== "system") return undefined;
    const onChange = (e) => {
      const next = e.matches ? "light" : "dark";
      setThemeState(next);
      applyTheme(next, true);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode]);

  const value = useMemo(
    () => ({ theme, mode, setMode, setTheme: setMode, toggleTheme }),
    [theme, mode, setMode, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export default ThemeContext;
