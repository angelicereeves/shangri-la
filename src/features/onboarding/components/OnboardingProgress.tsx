"use client";

import { Check } from "lucide-react";

import {
  onboardingSteps,
  TOTAL_ONBOARDING_STEPS,
} from "@/config/onboarding";

import type {
  OnboardingStepId,
} from "@/types/onboarding";

interface OnboardingProgressProps {
  currentStep: OnboardingStepId;
  completedSteps: OnboardingStepId[];
}

export default function OnboardingProgress({
  currentStep,
  completedSteps,
}: OnboardingProgressProps) {
  const currentIndex = onboardingSteps.findIndex(
    (step) => step.id === currentStep
  );

  const currentStepNumber = currentIndex + 1;

  const progressPercentage = Math.round(
    (completedSteps.length / TOTAL_ONBOARDING_STEPS) * 100
  );

  return (
    <>
      {/* Desktop progress */}

      <div className="hidden lg:block">
        <div className="mb-8">
          <div className="flex items-center justify-between text-xs font-medium text-white/75">
            <span>Your journey</span>
            <span>{progressPercentage}%</span>
          </div>

          <div
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercentage}
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full bg-accent transition-all duration-500"
              style={{
                width: `${progressPercentage}%`,
              }}
            />
          </div>
        </div>

        <ol className="space-y-2">
          {onboardingSteps.map((step, index) => {
            const isCurrent =
              step.id === currentStep;

            const isCompleted =
              completedSteps.includes(step.id);

            return (
              <li
                key={step.id}
                aria-current={
                  isCurrent ? "step" : undefined
                }
                className={`
                  relative flex items-center gap-4
                  rounded-2xl px-4 py-3.5
                  transition-colors

                  ${
                    isCurrent
                      ? "bg-white/15"
                      : ""
                  }
                `}
              >
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-3 left-0 top-3 w-1 rounded-full bg-accent"
                  />
                )}

                <div
                  className={`
                    flex size-9 shrink-0
                    items-center justify-center
                    rounded-full border
                    text-sm font-semibold

                    ${
                      isCurrent
                        ? "border-accent bg-accent text-slate-950"
                        : isCompleted
                          ? "border-white/20 bg-white/20 text-white"
                          : "border-white/15 text-white/45"
                    }
                  `}
                >
                  {isCompleted && !isCurrent ? (
                    <Check size={17} />
                  ) : (
                    index + 1
                  )}
                </div>

                <div>
                  <p
                    className={`
                      text-sm font-semibold

                      ${
                        isCurrent || isCompleted
                          ? "text-white"
                          : "text-white/50"
                      }
                    `}
                  >
                    {step.title}
                  </p>

                  {isCurrent && (
                    <p className="mt-1 text-xs text-white/65">
                      Step {currentStepNumber} of{" "}
                      {TOTAL_ONBOARDING_STEPS}
                    </p>
                  )}
                </div>

                {isCompleted && (
                  <span className="sr-only">
                    Reviewed
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {/* Mobile progress */}

      <div className="lg:hidden">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted">
              Step {currentStepNumber} of{" "}
              {TOTAL_ONBOARDING_STEPS}
            </p>

            <p className="mt-1 text-sm font-semibold">
              {onboardingSteps[currentIndex]?.title}
            </p>
          </div>

          <span className="text-sm font-semibold text-primary">
            {progressPercentage}%
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercentage}
          className="mt-4 flex gap-1.5"
        >
          {onboardingSteps.map((step) => {
            const isCompleted =
              completedSteps.includes(step.id);

            const isCurrent =
              step.id === currentStep;

            return (
              <div
                key={step.id}
                className={`
                  h-1.5 flex-1 rounded-full
                  transition-colors

                  ${
                    isCompleted
                      ? "bg-primary"
                      : isCurrent
                        ? "bg-secondary"
                        : "bg-border"
                  }
                `}
              />
            );
          })}
        </div>
      </div>
    </>
  );
}