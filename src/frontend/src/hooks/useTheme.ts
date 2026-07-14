"use client";

import { useState, useEffect, useCallback } from "react";

export type Theme = "dark" | "light";

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>("dark");

  // On mount: read localStorage, fall back to system preference
  useEffect(() => {
    const stored = localStorage.getItem("quorum-theme") as Theme | null;
    if (stored === "light" || stored === "dark") {
      apply(stored);
      setThemeState(stored);
    } else {
      const preferred: Theme = window.matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark";
      apply(preferred);
      setThemeState(preferred);
    }
  }, []);

  // Listen for system preference changes (only when user hasn't overridden)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const handler = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem("quorum-theme")) {
        const t: Theme = e.matches ? "light" : "dark";
        apply(t);
        setThemeState(t);
      }
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const setTheme = useCallback((t: Theme) => {
    apply(t);
    setThemeState(t);
    localStorage.setItem("quorum-theme", t);
  }, []);

  const toggle = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      apply(next);
      localStorage.setItem("quorum-theme", next);
      return next;
    });
  }, []);

  return { theme, setTheme, toggle };
}

function apply(t: Theme) {
  document.documentElement.setAttribute("data-theme", t);
}
