"use client";

import {
  Palette,
  Sparkles,
  Sun,
  Moon,
  Monitor,
  Check,
} from "lucide-react";

import ThemeSelector from "../../../../ui/ThemeSelector";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import { getTheme } from "@/config/themes";

import type { ThemeId } from "@/config/themes";

import type { AppearanceMode } from "@/types/user";

import { useTheme } from "@/hooks/useTheme";
import type { HexColor } from "@/lib/appearance/accentColor";
import { MidnightAccentPicker } from "@/components/appearance/MidnightAccentPicker";

const modeOptions = [
  {
    id: "light",
    name: "Light",
    description: "Bright and refreshing.",
    icon: Sun,
  },
  {
    id: "dark",
    name: "Dark",
    description: "Calm and comfortable.",
    icon: Moon,
  },
  {
    id: "system",
    name: "System",
    description: "Follow your device.",
    icon: Monitor,
  },
] as const;

import type {
  OnboardingStepProps,
} from "./types";

interface ThemeStepProps
  extends OnboardingStepProps {
  onThemeSelect: (themeId: ThemeId) => void;
  onModeSelect: (mode: AppearanceMode) => void;
  onAccentSelect: (color: HexColor | null) => void;
  onInvalidAccentChange: (invalid: boolean) => void;
}

export default function ThemeStep({
  data,
  onThemeSelect,
  onModeSelect,
  onAccentSelect,
  onInvalidAccentChange,
  disabled = false,
}: ThemeStepProps) {
  const selectedTheme = getTheme(data.theme);

  const {
    appearanceMode,
    midnightAccent,
    resolvedAppearanceMode,
  } = useTheme();

  const selectedMode =
    data.appearanceMode ?? appearanceMode;

  return (
    <div>
      <OnboardingStepHeader
        icon={Palette}
        eyebrow="Your sanctuary"
        title="Find your paradise."
        description="Choose an appearance that feels like you. Select any theme to see your entire sanctuary transform."
        optional
      />

      <section
        className="mb-8"
        aria-labelledby="onboarding-mode-heading"
      >
        <h2
          id="onboarding-mode-heading"
          className="text-xl"
        >
          Set the mood.
        </h2>

        <p className="mt-2 text-sm leading-6 text-muted">
          Choose how light or dark your sanctuary feels.
          Every theme works with every appearance mode.
        </p>

        <div
          role="group"
          aria-label="Appearance mode"
          className="mt-4 grid gap-3 sm:grid-cols-3"
        >
          {modeOptions.map((option) => {
            const Icon = option.icon;
            const selected = selectedMode === option.id;

            return (
              <button
                key={option.id}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => onModeSelect(option.id)}
                className={
                  "relative flex min-w-0 flex-col items-start gap-3 " +
                  "rounded-2xl border-2 p-4 text-left transition-colors " +
                  "focus-visible:outline-2 focus-visible:outline-offset-2 " +
                  "focus-visible:outline-primary disabled:opacity-60 " +
                  (selected
                    ? "border-primary bg-primary-light"
                    : "border-border bg-surface hover:border-primary/40")
                }
              >
                <Icon
                  size={24}
                  className="text-primary"
                  aria-hidden="true"
                />

                <span className="font-semibold">
                  {option.name}
                </span>

                <span className="text-xs leading-5 text-muted">
                  {option.description}
                </span>

                {selected && (
                  <Check
                    size={18}
                    className="absolute right-4 top-4 text-primary"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <p
          aria-live="polite"
          className="mt-3 text-xs text-muted"
        >
          Currently previewing:{" "}
          <span className="font-semibold capitalize text-foreground">
            {resolvedAppearanceMode}
          </span>
          {selectedMode === "system" && " — following your device"}
        </p>
      </section>

      <h2 className="mb-4 text-xl">
        Choose your paradise.
      </h2>

      <ThemeSelector
        selectedTheme={data.theme}
        onSelect={(theme) => {
          if (theme !== "midnight") onInvalidAccentChange(false);
          onThemeSelect(theme);
        }}
        disabled={disabled}
      />

      {data.theme === "midnight" && (
        <div className="mt-7">
          <MidnightAccentPicker
            value={
              data.midnightAccent === undefined
                ? midnightAccent
                : data.midnightAccent
            }
            mode={resolvedAppearanceMode}
            onChange={onAccentSelect}
            onInvalidInputChange={onInvalidAccentChange}
            disabled={disabled}
          />
        </div>
      )}

      <div
        className="
          mt-7 flex items-center gap-4
          rounded-2xl border border-primary/20
          bg-primary-light p-5
        "
      >
        <div
          className="
            flex size-11 shrink-0
            items-center justify-center
            rounded-xl bg-primary
            text-on-primary
          "
        >
          <Sparkles
            size={21}
            aria-hidden="true"
          />
        </div>

        <div>
          <p className="text-sm font-semibold text-primary">
            {selectedTheme.name}
          </p>

          <p className="mt-1 text-xs leading-5 text-muted">
            Your current selection is a live preview.
            Your appearance preferences will be applied
            when you complete onboarding. You can change
            them anytime in Settings.
          </p>
        </div>
      </div>
    </div>
  );
}