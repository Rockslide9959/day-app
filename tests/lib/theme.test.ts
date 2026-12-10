import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACCENTS,
  APPEARANCE_STORAGE_KEY,
  BACKGROUNDS,
  DEFAULT_APPEARANCE,
  LEGACY_THEME_STORAGE_KEY,
  MODES,
  PRESETS,
  THEME_BOOTSTRAP_SCRIPT,
  applyAppearance,
  isThemed,
  parseAppearance,
  readStoredAppearance,
  resolveMode,
  writeStoredAppearance,
} from "@/lib/theme";

afterEach(() => vi.unstubAllGlobals());

function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
}

describe("stored appearance", () => {
  it("defaults to the original look", () => {
    stubStorage();
    expect(readStoredAppearance()).toEqual(DEFAULT_APPEARANCE);
  });

  it("round-trips every preset", () => {
    stubStorage();
    for (const { appearance } of PRESETS) {
      writeStoredAppearance(appearance);
      expect(readStoredAppearance()).toEqual(appearance);
    }
  });

  it("carries over the old theme setting, with Crimson becoming Crimson Night", () => {
    expect(parseAppearance(null, "dark")).toEqual({ ...DEFAULT_APPEARANCE, mode: "dark" });
    expect(parseAppearance(null, "crimson")).toEqual({ mode: "dark", accent: "red", background: "black" });
    expect(parseAppearance('{"mode":"light"}', "crimson").mode).toBe("light");
  });

  it("falls back field by field on bad values", () => {
    expect(parseAppearance("not json", null)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance('{"mode":"dark","accent":"beige"}', null)).toEqual({ ...DEFAULT_APPEARANCE, mode: "dark" });
  });

  it("survives blocked storage", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    expect(readStoredAppearance()).toEqual(DEFAULT_APPEARANCE);
    expect(() => writeStoredAppearance(DEFAULT_APPEARANCE)).not.toThrow();
  });
});

describe("resolveMode", () => {
  it("only follows the device when set to system", () => {
    expect(resolveMode("light", true)).toBe("light");
    expect(resolveMode("dark", false)).toBe("dark");
    expect(resolveMode("system", true)).toBe("dark");
    expect(resolveMode("system", false)).toBe("light");
  });
});

describe("isThemed", () => {
  it("leaves plain mono as the base design", () => {
    expect(isThemed(DEFAULT_APPEARANCE, "dark")).toBe(false);
    expect(isThemed({ ...DEFAULT_APPEARANCE, background: "black" }, "light")).toBe(false);
    expect(isThemed({ ...DEFAULT_APPEARANCE, background: "black" }, "dark")).toBe(true);
    expect(isThemed({ ...DEFAULT_APPEARANCE, accent: "blue" }, "light")).toBe(true);
  });
});

// The pre-paint script can't import lib/theme's functions, so run both
// against a fake <html> and check they agree.
describe("THEME_BOOTSTRAP_SCRIPT", () => {
  function fakePage(systemDark: boolean) {
    const classes = new Set<string>();
    const dataset: Record<string, string> = {};
    const style = { colorScheme: "" };
    const meta = { content: "", setAttribute: (_: string, v: string) => void (meta.content = v) };
    const root = {
      classList: { toggle: (c: string, on: boolean) => void (on ? classes.add(c) : classes.delete(c)) },
      dataset,
      style,
      setAttribute: (k: string, v: string) => void (dataset[k.replace("data-", "")] = v),
    };
    vi.stubGlobal("document", { documentElement: root, querySelector: () => meta });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: systemDark }) });
    return () => ({ classes: [...classes].sort(), dataset, style, content: meta.content });
  }

  const stored: Record<string, string>[] = [
    {},
    { [APPEARANCE_STORAGE_KEY]: "not json" },
    { [APPEARANCE_STORAGE_KEY]: "null" },
    ...["light", "dark", "system", "crimson", "junk"].map((v) => ({ [LEGACY_THEME_STORAGE_KEY]: v })),
    ...MODES.flatMap((mode) =>
      ["mono", "blue", "beige"].flatMap((accent) =>
        BACKGROUNDS.map((background) => ({ [APPEARANCE_STORAGE_KEY]: JSON.stringify({ mode, accent, background }) }))
      )
    ),
  ];

  it.each(stored)("matches applyAppearance for %o", (values) => {
    for (const systemDark of [true, false]) {
      stubStorage(values);
      const bootstrapped = fakePage(systemDark);
      new Function(THEME_BOOTSTRAP_SCRIPT)();
      const applied = fakePage(systemDark);
      const appearance = readStoredAppearance();
      applyAppearance(appearance, resolveMode(appearance.mode, systemDark));
      expect(bootstrapped()).toEqual(applied());
    }
  });
});

// WCAG contrast of the palette in app/globals.css.
describe("accent palette", () => {
  const css = readFileSync("app/globals.css", "utf8");

  function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  it.each(ACCENTS.map((a) => a.key))("%s is readable on buttons and as text", (key) => {
    const block = css.match(new RegExp(`\\[data-accent="${key}"\\]\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    const value = (name: string) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1] ?? "";
    const [base, bright, onBright, soft] = ["accent-base", "accent-bright", "accent-on-bright", "accent-soft"].map(value);
    expect(contrast(base, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(bright, onBright)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(soft, "#18181b")).toBeGreaterThanOrEqual(4.5);
  });
});
