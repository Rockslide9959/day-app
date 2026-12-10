"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  applyAppearance,
  parseAppearance,
  readStoredAppearance,
  resolveMode,
  systemPrefersDark,
  writeStoredAppearance,
  type Appearance,
  type ResolvedMode,
} from "@/lib/theme";

// Two tiny external stores (localStorage's day:appearance, and the OS's
// prefers-color-scheme) read via useSyncExternalStore rather than a manual
// useEffect+setState. That's not just style — a manual effect can't safely
// read localStorage/matchMedia during its first pass without either causing
// a hydration mismatch (client's real value vs. the server's "nothing to
// read") or a synchronous setState-in-effect. useSyncExternalStore is built
// for exactly this: getServerSnapshot supplies the deterministic default
// used for SSR and the first client render, then it swaps in the real
// value right after, as a normal subscription-driven update.

const preferenceListeners = new Set<() => void>();

function notifyPreferenceListeners() {
  preferenceListeners.forEach((listener) => listener());
}

// storage events only fire in *other* tabs than the one that wrote the
// value — this tab's own writes go through notifyPreferenceListeners()
// directly (see setAppearance below), so together these cover both cases.
function subscribePreference(onStoreChange: () => void) {
  preferenceListeners.add(onStoreChange);
  function onStorage(e: StorageEvent) {
    if (e.key === APPEARANCE_STORAGE_KEY) onStoreChange();
  }
  window.addEventListener("storage", onStorage);
  return () => {
    preferenceListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

// Snapshots are compared by identity, so hand back a string, not a fresh
// object each time.
function getPreferenceSnapshot(): string {
  return JSON.stringify(readStoredAppearance());
}

function getPreferenceServerSnapshot(): string {
  return JSON.stringify(DEFAULT_APPEARANCE);
}

function subscribeSystemDark(onStoreChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  mql.addEventListener("change", onStoreChange);
  return () => mql.removeEventListener("change", onStoreChange);
}

function getSystemDarkServerSnapshot(): boolean {
  return false;
}

type ThemeContextValue = {
  appearance: Appearance;
  resolvedMode: ResolvedMode;
  setAppearance: (appearance: Appearance) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribePreference, getPreferenceSnapshot, getPreferenceServerSnapshot);
  const appearance = useMemo(() => parseAppearance(stored, null), [stored]);
  // Only affects the result while mode is "system", so subscribing
  // unconditionally is still correct for an explicit Light/Dark choice.
  const systemDark = useSyncExternalStore(subscribeSystemDark, systemPrefersDark, getSystemDarkServerSnapshot);
  const resolvedMode = resolveMode(appearance.mode, systemDark);

  // A plain DOM side effect, not a React state update.
  useEffect(() => {
    applyAppearance(appearance, resolvedMode);
  }, [appearance, resolvedMode]);

  const setAppearance = useCallback((next: Appearance) => {
    writeStoredAppearance(next);
    notifyPreferenceListeners();
  }, []);

  const value = useMemo(() => ({ appearance, resolvedMode, setAppearance }), [appearance, resolvedMode, setAppearance]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}
