"use client";

import {
  ArrowLeft,
  ArrowRight,
  LoaderCircle,
  Sparkles,
} from "lucide-react";

interface OnboardingNavigationProps {
  onBack?: () => void;

  onContinue: () => void;

  onSkip?: () => void;

  isFirstStep?: boolean;

  isLastStep?: boolean;

  canSkip?: boolean;
  skipDisabled?: boolean;

  canContinue?: boolean;

  saving?: boolean;

  continueLabel?: string;
}

export default function OnboardingNavigation({
  onBack,
  onContinue,
  onSkip,
  isFirstStep = false,
  isLastStep = false,
  canSkip = false,
  skipDisabled = false,
  canContinue = true,
  saving = false,
  continueLabel,
}: OnboardingNavigationProps) {
  const resolvedLabel =
    continueLabel ??
    (isLastStep
      ? "Enter your sanctuary"
      : "Continue");

  return (
    <nav
      aria-label="Onboarding navigation"
      className="flex items-center justify-between gap-3"
    >
      <div>
        {!isFirstStep && onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={saving}
            className="
              button-secondary
              disabled:cursor-not-allowed
              disabled:opacity-50
            "
          >
            <ArrowLeft size={17} />

            Back
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {canSkip && onSkip && !isLastStep && (
          <button
            type="button"
            onClick={onSkip}
            disabled={saving || skipDisabled}
            className="
              button-ghost
              disabled:cursor-not-allowed
              disabled:opacity-50
            "
          >
            Skip
          </button>
        )}

        <button
          type="button"
          onClick={onContinue}
          disabled={!canContinue || saving}
          className="
            button-primary
            disabled:cursor-not-allowed
            disabled:opacity-50
          "
        >
          {saving ? (
            <>
              <LoaderCircle
                size={18}
                className="animate-spin"
              />

              Saving...
            </>
          ) : (
            <>
              {resolvedLabel}

              {isLastStep ? (
                <Sparkles size={18} />
              ) : (
                <ArrowRight size={18} />
              )}
            </>
          )}
        </button>
      </div>
    </nav>
  );
}