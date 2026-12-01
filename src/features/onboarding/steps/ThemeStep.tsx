"use client";

import {
  Palette,
  Sparkles,
} from "lucide-react";

import ThemeSelector from "../../../../ui/ThemeSelector";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import { getTheme } from "@/config/themes";

import type { ThemeId } from "@/config/themes";

import type {
  OnboardingStepProps,
} from "./types";

interface ThemeStepProps
  extends OnboardingStepProps {
  onThemeSelect: (themeId: ThemeId) => void;
}

export default function ThemeStep({
  data,
  onThemeSelect,
  disabled = false,
}: ThemeStepProps) {
  const selectedTheme = getTheme(data.theme);

  return (
    <div>
      <OnboardingStepHeader
        icon={Palette}
        eyebrow="Your sanctuary"
        title="Find your paradise."
        description="Choose an appearance that feels like you. Select any theme to see your entire sanctuary transform."
        optional
      />

      <ThemeSelector
        selectedTheme={data.theme}
        onSelect={onThemeSelect}
        disabled={disabled}
      />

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
            rounded-xl bg-primary-dark
            text-white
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
            Your current selection. You can
            change your appearance whenever
            you like in Settings.
          </p>
        </div>
      </div>
    </div>
  );
}