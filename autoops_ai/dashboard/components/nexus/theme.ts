"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type NexusPreference = "dark" | "light" | "system";
const KEY = "autoops-nexus-theme";
const LIGHT_QUERY = "(prefers-color-scheme: light)";

function watchSystemAppearance(onChange: () => void) {
  const query = window.matchMedia(LIGHT_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useNexusTheme(initial: NexusPreference) {
  const [preference, updatePreference] = useState(initial);
  const systemLight = useSyncExternalStore(
    watchSystemAppearance,
    () => window.matchMedia(LIGHT_QUERY).matches,
    () => false,
  );

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(KEY);
        if (saved === "dark" || saved === "light" || saved === "system") updatePreference(saved);
        else if (initial === "dark" && window.localStorage.getItem("autoops-dashboard-theme") === "light") {
          updatePreference("light");
        }
      } catch {
        // Use the server preference when storage is unavailable.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [initial]);

  function setPreference(value: NexusPreference) {
    updatePreference(value);
    document.cookie = `nexus-theme=${value}; Path=/nexus; Max-Age=31536000; SameSite=Lax`;
    try {
      window.localStorage.setItem(KEY, value);
    } catch {
      // The active theme remains usable in restrictive browser profiles.
    }
  }

  const theme = preference === "system" ? (systemLight ? "light" : "dark") : preference;
  return { theme, preference, setPreference };
}
