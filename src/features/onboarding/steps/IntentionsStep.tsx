"use client";

import {
  Activity,
  Brain,
  HeartPulse,
  Shield,
  Compass,
  CalendarDays,
  Repeat2,
  BriefcaseBusiness,
  Wallet,
  BookOpen,
  Palette,
  HeartHandshake,
  Mountain,
  Sun,
  Scale,
  Target,
  type LucideIcon,
} from "lucide-react";

import {
  intentions,
} from "@/config/onboarding";

import type {
  IntentionId,
} from "@/types/onboarding";

import SelectionCard from "../components/SelectionCard";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import type {
  OnboardingStepProps,
} from "./types";

const intentionIcons: Record<
  IntentionId,
  LucideIcon
> = {
  "physical-health": Activity,

  "mental-wellness": Brain,

  "emotional-regulation": HeartPulse,

  "self-confidence": Shield,

  "self-discovery": Compass,

  "daily-structure": CalendarDays,

  "healthy-habits": Repeat2,

  "professional-growth": BriefcaseBusiness,

  "financial-stability": Wallet,

  "knowledge-learning": BookOpen,

  creativity: Palette,

  relationships: HeartHandshake,

  independence: Mountain,

  enjoyment: Sun,

  balance: Scale,
};

export default function IntentionsStep({
  data,
  onChange,
  disabled = false,
}: OnboardingStepProps) {
  function toggleIntention(
    intentionId: IntentionId
  ) {
    const isSelected =
      data.intentions.includes(intentionId);

    onChange({
      intentions: isSelected
        ? data.intentions.filter(
            (id) => id !== intentionId
          )
        : [...data.intentions, intentionId],
    });
  }

  return (
    <div>
      <OnboardingStepHeader
        icon={Target}
        eyebrow="Your intentions"
        title="What matters to you?"
        description="Think about the areas of your life you would like to nurture. Select anything that feels meaningful to you right now."
        optional
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted">
          Select as many as you like.
        </p>

        <div className="flex items-center gap-3">
          <span
            aria-live="polite"
            className="rounded-full bg-primary-light px-4 py-2 text-xs font-semibold text-primary-dark"
          >
            {data.intentions.length} selected
          </span>

          {data.intentions.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChange({
                  intentions: [],
                })
              }
              className="text-xs font-medium text-muted hover:text-primary disabled:opacity-50"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {intentions.map((intention) => (
          <SelectionCard
            key={intention.id}
            title={intention.title}
            description={intention.description}
            icon={intentionIcons[intention.id]}
            selected={data.intentions.includes(
              intention.id
            )}
            disabled={disabled}
            onSelect={() =>
              toggleIntention(intention.id)
            }
          />
        ))}
      </div>

      <p className="mt-7 text-sm leading-6 text-muted">
        Your intentions can evolve as you do.
        Nothing you select here is a commitment
        or a measure of success.
      </p>
    </div>
  );
}