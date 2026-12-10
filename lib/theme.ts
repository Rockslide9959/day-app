// Device-local appearance settings — deliberately NOT synced through the
// account/API layer (see prisma/schema.prisma: no Theme field on User).
// Persisted only in localStorage, one device at a time.
//
// Three independent choices: light/dark mode, a colour, and a background
// style. The actual colour values live in app/globals.css, keyed off the
// classes and data attributes applyAppearance() puts on <html>.

export const APPEARANCE_STORAGE_KEY = "day:appearance";
// Before colours existed this held just "light" | "dark" | "system" |
// "crimson". Still read (never written) so nobody loses their choice.
export const LEGACY_THEME_STORAGE_KEY = "day:theme";

export const MODES = ["light", "dark", "system"] as const;
export type Mode = (typeof MODES)[number];

// "mono" is the original black-and-white look.
export const ACCENTS = [
  { key: "mono", label: "Mono" },
  { key: "red", label: "Red" },
  { key: "orange", label: "Orange" },
  { key: "gold", label: "Gold" },
  { key: "lime", label: "Lime" },
  { key: "green", label: "Green" },
  { key: "teal", label: "Teal" },
  { key: "cyan", label: "Cyan" },
  { key: "blue", label: "Blue" },
  { key: "indigo", label: "Indigo" },
  { key: "purple", label: "Purple" },
  { key: "pink", label: "Pink" },
] as const;
export type Accent = (typeof ACCENTS)[number]["key"];

// "tinted" washes the page in the chosen colour; "black" is pure black and
// only applies in dark mode.
export const BACKGROUNDS = ["plain", "tinted", "black"] as const;
export type Background = (typeof BACKGROUNDS)[number];

export type Appearance = { mode: Mode; accent: Accent; background: Background };
export type ResolvedMode = "light" | "dark";

export const DEFAULT_APPEARANCE: Appearance = { mode: "system", accent: "mono", background: "plain" };
const CRIMSON_NIGHT: Appearance = { mode: "dark", accent: "red", background: "black" };

export const PRESETS: { name: string; appearance: Appearance }[] = [
  { name: "Classic", appearance: DEFAULT_APPEARANCE },
  { name: "Crimson Night", appearance: CRIMSON_NIGHT },
  { name: "Ocean", appearance: { mode: "dark", accent: "blue", background: "tinted" } },
  { name: "Forest", appearance: { mode: "dark", accent: "green", background: "tinted" } },
  { name: "Royal", appearance: { mode: "dark", accent: "purple", background: "tinted" } },
  { name: "Sunset", appearance: { mode: "light", accent: "orange", background: "tinted" } },
  { name: "Sakura", appearance: { mode: "light", accent: "pink", background: "tinted" } },
  { name: "Lagoon", appearance: { mode: "light", accent: "teal", background: "tinted" } },
];

export function sameAppearance(a: Appearance, b: Appearance): boolean {
  return a.mode === b.mode && a.accent === b.accent && a.background === b.background;
}

// Any missing or unknown field falls back to its default.
export function normalizeAppearance(raw: unknown): Appearance {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    mode: MODES.find((m) => m === r.mode) ?? DEFAULT_APPEARANCE.mode,
    accent: ACCENTS.find((a) => a.key === r.accent)?.key ?? DEFAULT_APPEARANCE.accent,
    background: BACKGROUNDS.find((b) => b === r.background) ?? DEFAULT_APPEARANCE.background,
  };
}

// Takes the two raw localStorage values so it can double as a cheap,
// comparable snapshot for useSyncExternalStore.
export function parseAppearance(stored: string | null, legacy: string | null): Appearance {
  if (stored) {
    try {
      return normalizeAppearance(JSON.parse(stored));
    } catch {
      return DEFAULT_APPEARANCE;
    }
  }
  if (legacy === "crimson") return CRIMSON_NIGHT;
  return normalizeAppearance({ mode: legacy });
}

function readRaw(key: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  } catch {
    // Storage blocked (e.g. some private-browsing modes).
    return null;
  }
}

export function readStoredAppearance(): Appearance {
  return parseAppearance(readRaw(APPEARANCE_STORAGE_KEY), readRaw(LEGACY_THEME_STORAGE_KEY));
}

export function writeStoredAppearance(appearance: Appearance): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Quota/blocked — the choice just won't survive a refresh.
  }
}

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveMode(mode: Mode, systemDark: boolean): ResolvedMode {
  if (mode === "system") return systemDark ? "dark" : "light";
  return mode;
}

// Whether the `themed:` styles apply. Plain mono is the base design, so it
// needs none; a black background does, even without a colour.
export function isThemed({ accent, background }: Appearance, resolved: ResolvedMode): boolean {
  return accent !== "mono" || (background === "black" && resolved === "dark");
}

// <meta name="theme-color">: browser chrome / PWA status bar.
export const THEME_COLOR: Record<ResolvedMode, string> = { light: "#fafafa", dark: "#18181b" };

export function applyAppearance(appearance: Appearance, resolved: ResolvedMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("themed", isThemed(appearance, resolved));
  root.style.colorScheme = resolved;
  root.dataset.accent = appearance.accent;
  root.dataset.background = appearance.background;

  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", THEME_COLOR[resolved]);
}

// Runs once, synchronously, before React hydrates (see the inline <script>
// in app/layout.tsx) so the right look is on <html> before first paint.
//
// An inline script can't import, so this repeats parseAppearance,
// resolveMode, isThemed and applyAppearance — tests/lib/theme.test.ts runs
// both and compares them. Only fixed constants are interpolated; never put
// request or user data in this string.
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{
var s=localStorage.getItem("${APPEARANCE_STORAGE_KEY}"),l=localStorage.getItem("${LEGACY_THEME_STORAGE_KEY}"),a={};
if(s){try{a=JSON.parse(s)||{}}catch(e){}}else a=l==="crimson"?${JSON.stringify(CRIMSON_NIGHT)}:{mode:l};
function pick(v,o,d){return o.indexOf(v)>=0?v:d}
var m=pick(a.mode,${JSON.stringify(MODES)},"${DEFAULT_APPEARANCE.mode}"),
c=pick(a.accent,${JSON.stringify(ACCENTS.map((a) => a.key))},"${DEFAULT_APPEARANCE.accent}"),
b=pick(a.background,${JSON.stringify(BACKGROUNDS)},"${DEFAULT_APPEARANCE.background}");
var d=m==="dark"||(m==="system"&&!!window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);
var e=document.documentElement;
e.classList.toggle("dark",d);
e.classList.toggle("themed",c!=="mono"||(b==="black"&&d));
e.style.colorScheme=d?"dark":"light";
e.setAttribute("data-accent",c);e.setAttribute("data-background",b);
var t=document.querySelector('meta[name="theme-color"]');if(t)t.setAttribute("content",d?"${THEME_COLOR.dark}":"${THEME_COLOR.light}");
}catch(e){}})();`;
