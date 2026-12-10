"use client";

import {
  Sparkles,
  Leaf,
  Palette,
  Target,
  LayoutGrid,
  Heart,
  Globe,
  Check,
} from "lucide-react";

import {
  getTheme,
} from "@/config/themes";

import {
  intentions,
} from "@/config/onboarding";

import {
  features,
} from "@/config/features";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import { useTheme } from "@/hooks/useTheme";

import {
  MIDNIGHT_ACCENT_PRESETS,
} from "@/lib/appearance/accentColor";

import type {
  OnboardingStepProps,
} from "./types";

/* =========================================================
   Format wellness preferences
========================================================= */

function formatHydrationGoal(
  milliliters: number,
  locale: string
): string {
  const liters = milliliters / 1000;

  return `${new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  }).format(liters)} L`;
}

function formatSleepGoal(
  minutes: number
): string {
  const hours = Math.floor(minutes / 60);

  const remainingMinutes = minutes % 60;

  if (remainingMinutes === 0) {
    return `${hours} hr`;
  }

  if (hours === 0) {
    return `${remainingMinutes} min`;
  }

  return `${hours} hr ${remainingMinutes} min`;
}

/* =========================================================
   Completion step
========================================================= */

export default function CompletionStep({
  data,
}: OnboardingStepProps) {
  const theme = getTheme(data.theme);

  const { midnightAccent } = useTheme();

  const selectedAccent =
    data.midnightAccent === undefined
      ? midnightAccent
      : data.midnightAccent;

  const accentName =
    MIDNIGHT_ACCENT_PRESETS.find(
      (preset) => preset.color === selectedAccent
    )?.name ?? "Custom color";

  const selectedIntentions =
    intentions.filter((intention) =>
      data.intentions.includes(intention.id)
    );

  const enabledFeatures =
    features.filter(
      (feature) => data.features[feature.id]
    );

  const hydrationGoal = formatHydrationGoal(
    data.wellness.hydrationGoalMl,
    data.regional.locale
  );

  const sleepGoal = formatSleepGoal(
    data.wellness.sleepGoalMinutes
  );

  return (
    <div>
      <OnboardingStepHeader
        icon={Sparkles}
        eyebrow="A new chapter"
        title="Your journey begins here."
        description="Your sanctuary is ready to become a part of your everyday life."
      />

      {/* Welcome banner */}

      <section className="theme-gradient relative isolate overflow-hidden rounded-[2rem] p-8 text-white sm:p-12">
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 size-96 rounded-full border border-white/10"
        />

        <div
          aria-hidden="true"
          className="absolute -right-12 -top-12 size-72 rounded-full border border-white/10"
        />

        <div
          aria-hidden="true"
          className="absolute -bottom-32 -left-20 size-80 rounded-full bg-accent/15 blur-3xl"
        />

        <div className="relative">
          <div className="flex size-16 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
            <Leaf
              size={32}
              className="text-accent"
            />
          </div>

          <p className="mt-7 text-xs font-semibold uppercase tracking-[0.2em] text-white/65">
            Your personal sanctuary
          </p>

          <h2 className="mt-3 break-words text-4xl text-white sm:text-5xl">
            Welcome, {data.firstName}.
          </h2>

          <p className="mt-5 max-w-xl leading-7 text-white/80">
            A space to understand yourself,
            nurture your wellbeing, pursue
            meaningful goals and create a life
            that feels like your own.
          </p>

          <p className="mt-8 font-serif text-2xl italic text-white/90">
            Grow independently.
            Flourish together.
          </p>
        </div>
      </section>

      {/* Personalization summary */}

      <section className="mt-8">
        <h2 className="mb-5 text-2xl">
          Your sanctuary at a glance
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">

          {/* Appearance */}

          <div className="surface-card p-5 sm:p-6">
            <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary-light text-primary">
              <Palette size={22} />
            </div>

            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Your appearance
            </p>

            <h3 className="mt-2 text-lg">
              {theme.name}
            </h3>

            <p className="mt-2 text-sm capitalize text-muted">
              {data.appearanceMode
                ? data.appearanceMode + " appearance"
                : "Keep existing appearance mode"}
            </p>

            {data.theme === "midnight" && (
              <div className="mt-3 flex items-center gap-2 text-sm text-muted">
                <span
                  aria-hidden="true"
                  className="size-5 shrink-0 rounded-full border border-border"
                  style={{
                    backgroundColor:
                      selectedAccent ?? "#71717A",
                  }}
                />

                <span>
                  {selectedAccent === null
                    ? "Original monochrome"
                    : accentName + " accent · " + selectedAccent}
                </span>
              </div>
            )}

            <div
              aria-hidden="true"
              className="mt-4 flex gap-2"
            >
              {theme.preview.map((color) => (
                <span
                  key={color}
                  className="size-7 rounded-full border border-border"
                  style={{
                    backgroundColor: color,
                  }}
                />
              ))}
            </div>
          </div>

          {/* Enabled features */}

          <div className="surface-card p-5 sm:p-6">
            <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary-light text-primary">
              <LayoutGrid size={22} />
            </div>

            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Your experience
            </p>

            <h3 className="mt-2 text-lg">
              {enabledFeatures.length}{" "}
              features enabled
            </h3>

            <p className="mt-2 text-xs leading-5 text-muted">
              Your selected tools will shape
              your personalized experience.
            </p>
          </div>

          {/* Wellness preferences */}

          <div className="surface-card p-5 sm:p-6">
            <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary-light text-primary">
              <Heart size={22} />
            </div>

            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Your wellbeing
            </p>

            <h3 className="mt-2 text-lg">
              Your daily wellness goals
            </h3>

            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">
                  Hydration
                </span>

                <span className="font-medium text-foreground">
                  {hydrationGoal}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">
                  Sleep
                </span>

                <span className="font-medium text-foreground">
                  {sleepGoal}
                </span>
              </div>
            </div>
          </div>

          {/* Regional preferences */}

          <div className="surface-card p-5 sm:p-6">
            <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary-light text-primary">
              <Globe size={22} />
            </div>

            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Your preferences
            </p>

            <h3 className="mt-2 break-words text-lg">
              {data.regional.timezone.replaceAll(
                "_",
                " "
              )}
            </h3>

            <p className="mt-2 text-xs leading-5 text-muted">
              {data.regional.timeFormat}
              {" · "}
              {data.regional.measurementSystem}
            </p>
          </div>
        </div>
      </section>

      {/* Intentions */}

      <section className="surface-card mt-6 p-6 sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary-light text-primary">
            <Target size={23} />
          </div>

          <div>
            <h2 className="text-xl">
              Your intentions
            </h2>

            <p className="mt-1 text-xs text-muted">
              What you want to nurture.
            </p>
          </div>
        </div>

        {selectedIntentions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {selectedIntentions.map(
              (intention) => (
                <span
                  key={intention.id}
                  className="rounded-full border border-primary/15 bg-primary-light px-4 py-2 text-xs font-medium text-foreground"
                >
                  {intention.title}
                </span>
              )
            )}
          </div>
        ) : (
          <p className="text-sm leading-6 text-muted">
            You have chosen to explore at your
            own pace. You can define your
            intentions whenever you are ready.
          </p>
        )}
      </section>

      <div className="mt-8 flex items-start gap-3">
        <Check
          size={19}
          className="mt-0.5 shrink-0 text-success"
        />

        <p className="text-sm leading-6 text-muted">
          Everything you have selected can be
          changed later. Your sanctuary is
          designed to evolve with you.
        </p>
      </div>
    </div>
  );
}