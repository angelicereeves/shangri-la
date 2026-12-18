"use client";

import { useMemo, useState } from "react";
import ColorPicker from "@/components/shared/ColorPicker";
import { Check, Palette, RotateCcw } from "lucide-react";

import {
  MIDNIGHT_ACCENT_PRESETS,
  normalizeAccentColor,
  createMidnightAccentPalette,
  type HexColor,
} from "@/lib/appearance/accentColor";

interface MidnightAccentPickerProps {
  value: HexColor | null;
  mode: "light" | "dark";
  onChange: (color: HexColor | null) => void;
  onInvalidInputChange: (invalid: boolean) => void;
  disabled?: boolean;
}

export function MidnightAccentPicker({
  value,
  mode,
  onChange,
  onInvalidInputChange,
  disabled = false,
}: MidnightAccentPickerProps) {
  const [resetVersion, setResetVersion] = useState(0);

  const selectedPreset = MIDNIGHT_ACCENT_PRESETS.find(
    (preset) => preset.color === value
  );

  const selectedName =
    value === null
      ? "Original monochrome"
      : selectedPreset?.name ?? "Custom color";



  const palette = useMemo(
    () => value === null ? null : createMidnightAccentPalette(value, mode),
    [value, mode]
  );

  function selectColor(color: HexColor | null) {
    if (color === null) {
      setResetVersion((current) => current + 1);
    }

    onInvalidInputChange(false);
    onChange(color);
  }

  return (
    <section
      className="space-y-6 rounded-2xl border border-border bg-surface p-4 sm:p-6"
      aria-label="Midnight accent customization"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-primary-light p-3 text-foreground">
          <Palette className="h-5 w-5" aria-hidden="true" />
        </div>

        <div>
          <h3 className="font-semibold text-foreground">
            Make Midnight yours
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            Personalize your progress bars, buttons, selected
            items and other interactive details while keeping
            Midnight&apos;s neutral appearance.
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={disabled}
        aria-pressed={value === null}
        onClick={() => selectColor(null)}
        className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 ${
          value === null
            ? "border-primary bg-primary/10"
            : "border-border bg-surface-secondary"
        }`}
      >
        <span
          className="h-10 w-10 shrink-0 rounded-full border border-border bg-gradient-to-br from-zinc-300 to-zinc-800"
          aria-hidden="true"
        />

        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">
            Original monochrome
          </span>

          <span className="mt-1 block text-xs text-muted">
            Midnight&apos;s original neutral palette
          </span>
        </span>

        {value === null && (
          <Check
            className="h-5 w-5 text-primary"
            aria-hidden="true"
          />
        )}
      </button>

      <ColorPicker
        key={resetVersion}
        label="Accent presets"
        value={value ?? ""}
        presets={MIDNIGHT_ACCENT_PRESETS.map((preset) => ({
          value: preset.color,
          color: preset.color,
          label: preset.name,
        }))}
        disabled={disabled}
        allowCustom
        fallbackColor="#71717A"
        onInvalidInputChange={onInvalidInputChange}
        onChange={(next) => {
          const color = normalizeAccentColor(next);

          if (color) {
            selectColor(color);
          }
        }}
      />

      <p className="text-xs leading-relaxed text-muted">
        Your selected color is automatically adjusted for light
        and dark appearance to improve readability.
      </p>

      <div className="space-y-4 rounded-xl border border-border bg-surface-secondary p-4"
        data-theme="midnight" data-mode={mode}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-foreground">
              Live preview
            </h4>

            <p
              className="mt-1 text-xs text-muted"
              aria-live="polite"
            >
              {selectedName}
              {value !== null ? ` · ${value}` : ""}
            </p>
          </div>

          {value !== null && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => selectColor(null)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>

        <div>
          <div className="mb-2 flex justify-between text-xs font-medium text-foreground">
            <span>Goal progress</span>
            <span>75%</span>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full w-3/4 rounded-full bg-primary transition-colors"
              style={
                palette
                  ? { backgroundColor: palette.primary }
                  : undefined
              }
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary"
            style={
              palette
                ? {
                    backgroundColor: palette.primary,
                    color: palette.onPrimary,
                  }
                : undefined
            }
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Complete
          </span>

          <span
            className="rounded-full bg-primary-light px-3 py-1.5 text-xs font-semibold text-foreground"
            style={
              palette
                ? { backgroundColor: palette.primaryLight }
                : undefined
            }
          >
            Selected
          </span>
        </div>
      </div>
    </section>
  );
}
