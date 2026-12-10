"use client";

import type { ReactNode } from "react";

import {
  Leaf,
  LogOut,
  CloudCheck,
} from "lucide-react";

import Brand from "@/components/shared/Brand";

import OnboardingProgress from "./OnboardingProgress";

import type {
  OnboardingStepId,
} from "@/types/onboarding";

interface OnboardingShellProps {
  children: ReactNode;

  navigation?: ReactNode;

  currentStep: OnboardingStepId;

  completedSteps: OnboardingStepId[];

  saving?: boolean;

  hasSavedProgress?: boolean;

  onExit: () => void;

  exiting?: boolean;
  exitDisabled?: boolean;
}

export default function OnboardingShell({
  children,
  navigation,
  currentStep,
  completedSteps,
  saving = false,
  hasSavedProgress = false,
  onExit,
  exiting = false,
  exitDisabled = false,
}: OnboardingShellProps) {
  return (
    <div className="min-h-dvh bg-background">

      {/* Desktop sidebar */}

      <aside className="theme-gradient fixed inset-y-0 left-0 hidden w-[320px] flex-col overflow-y-auto p-7 text-white lg:flex">

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 size-96 rounded-full border border-white/10"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full border border-white/10"
        />

        <div className="relative">
          <Brand
            light
            showTagline
          />
        </div>

        <div className="relative mb-10 mt-12">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/60">
            A new beginning
          </p>

          <h2 className="mt-4 text-3xl leading-tight text-white">
            Create your sanctuary.
          </h2>

          <p className="mt-3 text-sm leading-6 text-white/70">
            A little more you, every step of the way.
          </p>
        </div>

        <div className="relative">
          <OnboardingProgress
            currentStep={currentStep}
            completedSteps={completedSteps}
          />
        </div>

        <div className="relative mt-auto pt-12">
          <div className="rounded-2xl border border-white/10 bg-white/10 p-5">
            <Leaf
              size={22}
              className="mb-3 text-accent"
            />

            <p className="font-serif text-lg italic text-white/90">
              Progress, not perfection.
            </p>

            <p className="mt-2 text-xs leading-5 text-white/65">
              This is your journey. There is no
              right or wrong way to begin.
            </p>
          </div>

          <button
            type="button"
            onClick={onExit}
            disabled={saving || exiting || exitDisabled}
            className="
              mt-5 flex min-h-11 w-full items-center
              gap-3 rounded-xl px-3 text-sm
              text-white/75 transition-colors
              hover:bg-white/10 hover:text-white
              disabled:cursor-not-allowed
              disabled:opacity-50
            "
          >
            <LogOut size={17} />

            {exiting
              ? "Leaving..."
              : "Exit onboarding"}
          </button>
        </div>
      </aside>

      {/* Main experience */}

      <div className="flex min-h-dvh flex-col lg:ml-[320px]">

        {/* Mobile header */}

        <header className="safe-top border-b border-border bg-surface lg:hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <Brand />

            <button
              type="button"
              onClick={onExit}
              disabled={saving || exiting || exitDisabled}
              className="
                flex min-h-11 items-center gap-2
                rounded-xl px-3 text-sm
                font-medium text-muted
                hover:bg-surface-secondary
                disabled:opacity-50
              "
            >
              <LogOut size={16} />
              Exit
            </button>
          </div>

          <div className="px-5 pb-5">
            <OnboardingProgress
              currentStep={currentStep}
              completedSteps={completedSteps}
            />
          </div>
        </header>

        {/* Onboarding content */}

        <main
          id="onboarding-content"
          className="paradise-background flex flex-1 flex-col"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-10 sm:px-8 sm:py-14 lg:px-12 lg:py-16">

            {/* Save status */}

            <div
              role="status"
              aria-live="polite"
              className="mb-8 flex min-h-6 justify-end"
            >
              {saving ? (
                <span className="text-xs text-muted">
                  Saving your progress...
                </span>
              ) : hasSavedProgress ? (
                <span className="flex items-center gap-2 text-xs text-muted">
                  <CloudCheck
                    size={16}
                    className="text-success"
                  />

                  Progress saved
                </span>
              ) : null}
            </div>

            {children}

          </div>
        </main>

        {/* Navigation */}

        {navigation && (
          <footer className="safe-bottom sticky bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur-md">
            <div className="mx-auto max-w-6xl px-5 py-5 sm:px-8 lg:px-12">
              {navigation}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}