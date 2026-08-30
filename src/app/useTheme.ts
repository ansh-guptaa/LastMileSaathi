import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";
const storageKey = "last-mile-saathi-theme";

const savedTheme = (): ThemeMode => {
  const saved = window.localStorage.getItem(storageKey);
  return saved === "light" || saved === "dark" || saved === "system"
    ? saved
    : "system";
};

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(savedTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const resolved = mode === "system" ? (systemDark ? "dark" : "light") : mode;

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
  }, [resolved]);

  const select = (next: ThemeMode) => {
    window.localStorage.setItem(storageKey, next);
    setMode(next);
  };
  return { mode, resolved, select };
}
