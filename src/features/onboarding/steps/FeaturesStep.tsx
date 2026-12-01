"use client";

import {
  LayoutGrid,
  CalendarDays,
  Dumbbell,
  Brain,
  BriefcaseBusiness,
  Sprout,
  Repeat2,
  Target,
  BookOpen,
  ChartNoAxesCombined,
  HeartHandshake,
  LibraryBig,
  Droplets,
  Moon,
  BookMarked,
  Guitar,
  Search,
  FolderKanban,
  GraduationCap,
  Check,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";

import {
  features,
  createDefaultFeaturePreferences,
} from "@/config/features";

import type {
  FeatureId,
  FeatureDefinition,
} from "@/types/features";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import type {
  OnboardingStepProps,
} from "./types";

const featureIcons: Record<
  FeatureId,
  LucideIcon
> = {
  schedule: CalendarDays,

  "physical-wellness": Dumbbell,

  "mental-wellness": Brain,

  "professional-growth": BriefcaseBusiness,

  "personal-growth": Sprout,

  habits: Repeat2,

  goals: Target,

  journal: BookOpen,

  insights: ChartNoAxesCombined,

  relationship: HeartHandshake,

  library: LibraryBig,

  hydration: Droplets,

  sleep: Moon,

  reading: BookMarked,

  hobbies: Guitar,

  "job-search": Search,

  projects: FolderKanban,

  learning: GraduationCap,
};

const featureGroups: {
  id: FeatureDefinition["category"];
  title: string;
  description: string;
}[] = [
  {
    id: "wellness",
    title: "Wellness",
    description:
      "Care for your physical and mental wellbeing.",
  },
  {
    id: "growth",
    title: "Growth",
    description:
      "Develop your skills, interests and potential.",
  },
  {
    id: "productivity",
    title: "Intentional living",
    description:
      "Create structure and make time for what matters.",
  },
  {
    id: "reflection",
    title: "Reflection",
    description:
      "Understand yourself and recognize your progress.",
  },
  {
    id: "relationship",
    title: "Relationships",
    description:
      "Make space for meaningful connections.",
  },
  {
    id: "resources",
    title: "Resources",
    description:
      "Access educational and personal development material.",
  },
];

export default function FeaturesStep({
  data,
  onChange,
  disabled = false,
}: OnboardingStepProps) {
  const enabledCount = features.filter(
    (feature) => data.features[feature.id]
  ).length;

  function toggleFeature(featureId: FeatureId) {
    onChange({
      features: {
        ...data.features,

        [featureId]:
          !data.features[featureId],
      },
    });
  }

  function enableAll() {
    onChange({
      features: Object.fromEntries(
        features.map((feature) => [
          feature.id,
          true,
        ])
      ) as typeof data.features,
    });
  }

  function restoreDefaults() {
    onChange({
      features:
        createDefaultFeaturePreferences(),
    });
  }

  return (
    <div>
      <OnboardingStepHeader
        icon={LayoutGrid}
        eyebrow="Your experience"
        title="Make it your own."
        description="Choose which tools you would like in your sanctuary. You can enable or disable any of them later."
        optional
      />

      <div className="mb-9 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
        <div>
          <p
            aria-live="polite"
            className="font-semibold"
          >
            {enabledCount} of {features.length}{" "}
            features enabled
          </p>

          <p className="mt-1 text-xs text-muted">
            Build the experience that works for you.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={enableAll}
            disabled={disabled}
            className="button-secondary disabled:opacity-50"
          >
            <Check size={15} />
            Enable all
          </button>

          <button
            type="button"
            onClick={restoreDefaults}
            disabled={disabled}
            className="button-ghost disabled:opacity-50"
          >
            <RotateCcw size={15} />
            Defaults
          </button>
        </div>
      </div>

      <div className="space-y-9">
        {featureGroups.map((group) => {
          const groupFeatures = features.filter(
            (feature) =>
              feature.category === group.id
          );

          if (groupFeatures.length === 0) {
            return null;
          }

          return (
            <section key={group.id}>
              <div className="mb-4">
                <h2 className="text-xl">
                  {group.title}
                </h2>

                <p className="mt-1 text-sm text-muted">
                  {group.description}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {groupFeatures.map((feature) => {
                  const Icon =
                    featureIcons[feature.id];

                  const enabled =
                    data.features[feature.id];

                  return (
                    <button
                      key={feature.id}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={feature.name}
                      disabled={disabled}
                      onClick={() =>
                        toggleFeature(feature.id)
                      }
                      className={`
                        flex h-full w-full items-start
                        gap-4 rounded-2xl border
                        p-4 text-left transition-colors

                        ${
                          enabled
                            ? "border-primary/40 bg-primary-light"
                            : "border-border bg-surface hover:border-primary/30"
                        }

                        disabled:cursor-not-allowed
                        disabled:opacity-50
                      `}
                    >
                      <div
                        className={`
                          flex size-11 shrink-0
                          items-center justify-center
                          rounded-xl

                          ${
                            enabled
                              ? "bg-primary text-white"
                              : "bg-surface-secondary text-muted"
                          }
                        `}
                      >
                        <Icon size={21} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">
                          {feature.name}
                        </p>

                        <p className="mt-1 text-xs leading-5 text-muted">
                          {feature.description}
                        </p>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`
                          relative mt-1 h-6 w-11
                          shrink-0 rounded-full
                          transition-colors

                          ${
                            enabled
                              ? "bg-primary"
                              : "bg-border"
                          }
                        `}
                      >
                        <span
                          className={`
                            absolute left-1 top-1
                            size-4 rounded-full
                            bg-white shadow-sm
                            transition-transform

                            ${
                              enabled
                                ? "translate-x-5"
                                : "translate-x-0"
                            }
                          `}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="mt-8 rounded-2xl border border-border bg-surface p-5">
        <p className="text-sm font-semibold">
          Nothing is permanent.
        </p>

        <p className="mt-2 text-xs leading-5 text-muted">
          Disabling a feature will hide it from
          your experience without deleting its
          associated information.
        </p>
      </div>
    </div>
  );
}