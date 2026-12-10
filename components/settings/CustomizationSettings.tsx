"use client";

import { useTheme } from "@/components/ThemeProvider";
import { useIconStyle } from "@/components/IconStyleProvider";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { ACCENTS, PRESETS, sameAppearance, type Background, type Mode } from "@/lib/theme";
import type { IconStyle } from "@/lib/iconStyle";

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "light", label: "☀️ Light" },
  { value: "dark", label: "🌙 Dark" },
  { value: "system", label: "System" },
];

const ICON_STYLE_OPTIONS: { value: IconStyle; label: string }[] = [
  { value: "png", label: "Icons" },
  { value: "emoji", label: "Emoji" },
];

const RING = "ring-2 ring-zinc-900 ring-offset-2 ring-offset-zinc-50 dark:ring-white dark:ring-offset-black themed:ring-theme-accent themed:ring-offset-theme-page";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 themed:text-theme-text">{label}</p>
      {children}
      {hint && <p className="mt-2 text-xs text-zinc-500 themed:text-theme-text-secondary">{hint}</p>}
    </div>
  );
}

export default function CustomizationSettings() {
  const { appearance, resolvedMode, setAppearance } = useTheme();
  const { style, setStyle } = useIconStyle();

  // Tinting needs a colour, and pure black needs dark mode — options that
  // would do nothing right now aren't offered.
  const backgrounds: { value: Background; label: string }[] = [
    { value: "plain", label: "Plain" },
    ...(appearance.accent !== "mono" ? [{ value: "tinted" as const, label: "Tinted" }] : []),
    ...(resolvedMode === "dark" ? [{ value: "black" as const, label: "Pure black" }] : []),
  ];
  const background = backgrounds.some((b) => b.value === appearance.background) ? appearance.background : "plain";

  return (
    <div className="space-y-6">
      <Field label="Mode">
        <SegmentedControl
          label="Mode"
          options={MODE_OPTIONS}
          value={appearance.mode}
          onChange={(mode) => setAppearance({ ...appearance, mode })}
        />
      </Field>

      <Field label="Colour">
        <div role="group" aria-label="Colour" className="grid grid-cols-6 gap-y-3">
          {ACCENTS.map((a) => {
            const selected = appearance.accent === a.key;
            return (
              <button
                key={a.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setAppearance({ ...appearance, accent: a.key })}
                className="flex flex-col items-center gap-1.5 text-[11px] text-zinc-500 themed:text-theme-text-secondary"
              >
                {/* data-accent scopes that colour's variables to this swatch */}
                <span
                  data-accent={a.key}
                  className={`flex h-9 w-9 items-center justify-center rounded-full bg-(--accent-swatch) transition-transform active:scale-90 ${selected ? RING : ""}`}
                >
                  {selected && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="h-4 w-4"
                      fill="none"
                      stroke="var(--accent-on-swatch)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m3 8.5 3.5 3.5L13 5" />
                    </svg>
                  )}
                </span>
                {a.label}
              </button>
            );
          })}
        </div>
      </Field>

      {backgrounds.length > 1 && (
        <Field label="Background">
          <SegmentedControl
            label="Background"
            options={backgrounds}
            value={background}
            onChange={(next) => setAppearance({ ...appearance, background: next })}
          />
        </Field>
      )}

      <Field label="Ready-made themes" hint="Each one sets the mode, colour and background together.">
        <div role="group" aria-label="Ready-made themes" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {PRESETS.map(({ name, appearance: preset }) => {
            const selected = sameAppearance(appearance, preset);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={selected}
                onClick={() => setAppearance(preset)}
                className={`rounded-2xl text-left transition active:scale-95 ${selected ? RING : ""}`}
              >
                <span
                  data-accent={preset.accent}
                  data-preview={preset.mode === "dark" ? "dark" : "light"}
                  data-background={preset.background}
                  className="theme-preview block rounded-2xl p-3"
                >
                  <span className="mb-2 flex gap-1.5">
                    <span className="h-3 w-8 rounded-full bg-(--preview-accent)" />
                    <span className="h-3 w-3 rounded-full bg-(--preview-accent) opacity-40" />
                  </span>
                  <span className="block truncate text-xs font-semibold">{name}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="Navigation icons" hint="Everything here is saved on this device only.">
        <SegmentedControl label="Icon style" options={ICON_STYLE_OPTIONS} value={style} onChange={setStyle} />
      </Field>
    </div>
  );
}
