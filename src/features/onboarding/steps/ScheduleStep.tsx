"use client";

import {
  CalendarDays,
  CalendarPlus,
  Sparkles,
  LayoutTemplate,
  PenLine,
  Leaf,
  type LucideIcon,
} from "lucide-react";

import {
  scheduleStartingOptions,
} from "@/config/onboarding";

import type {
  ScheduleStartingOption,
} from "@/types/onboarding";

import SelectionCard from "../components/SelectionCard";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import type {
  OnboardingStepProps,
} from "./types";

const scheduleIcons: Record<
  ScheduleStartingOption,
  LucideIcon
> = {
  suggested: Sparkles,

  custom: PenLine,

  blank: Leaf,
};

export default function ScheduleStep({
  data,
  onChange,
  disabled = false,
}: OnboardingStepProps) {
  const scheduleEnabled =
    data.features.schedule;

  return (
    <div>
      <OnboardingStepHeader
        icon={CalendarDays}
        eyebrow="Your starting point"
        title="Find your rhythm."
        description="Decide how you would like to approach your daily routine. Structure should support your life, not control it."
        optional
      />

      {!scheduleEnabled ? (
        <div className="surface-card max-w-2xl p-7 sm:p-9">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-primary-light text-primary">
            <CalendarPlus size={27} />
          </div>

          <h2 className="mt-6 text-2xl">
            No schedule? No problem.
          </h2>

          <p className="mt-3 leading-7 text-muted">
            You currently have the Daily Schedule
            feature disabled. You can continue
            without creating a routine.
          </p>

          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              onChange({
                features: {
                  ...data.features,
                  schedule: true,
                },
              })
            }
            className="button-secondary mt-6 disabled:opacity-50"
          >
            <CalendarPlus size={17} />
            Enable Daily Schedule
          </button>
        </div>
      ) : (
        <>
          <div
            role="group"
            aria-label="Schedule starting point"
            className="grid gap-4 md:grid-cols-3"
          >
            {scheduleStartingOptions.map(
              (option) => (
                <SelectionCard
                  key={option.id}
                  title={option.title}
                  description={option.description}
                  icon={scheduleIcons[option.id]}
                  selected={
                    data.scheduleStartingOption ===
                    option.id
                  }
                  selectionType="single"
                  disabled={disabled}
                  onSelect={() =>
                    onChange({
                      scheduleStartingOption:
                        option.id,
                    })
                  }
                />
              )
            )}
          </div>

          <div className="mt-8 surface-card p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                <LayoutTemplate size={24} />
              </div>

              <div>
                <h2 className="text-lg">
                  A routine that grows with you
                </h2>

                <p className="mt-3 text-sm leading-7 text-muted">
                  Your schedule will be completely
                  editable. You will be able to
                  create different routines for
                  different days, adjust activities,
                  and adapt your plans as life changes.
                </p>

                <p className="mt-3 text-sm leading-7 text-muted">
                  Your selection here establishes
                  a starting preference. You can
                  build or personalize your routine
                  when the schedule tools are available.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}