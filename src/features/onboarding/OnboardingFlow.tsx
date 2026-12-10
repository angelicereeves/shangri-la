"use client";

import {
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { useRouter } from "next/navigation";

import {
  CircleAlert,
  RefreshCw,
  LogOut,
} from "lucide-react";

import LoadingScreen from "@/components/shared/LoadingScreen";

import FormAlert from "../../../ui/FormAlert";

import OnboardingShell from "./components/OnboardingShell";

import OnboardingNavigation from "./components/OnboardingNavigation";

import OnboardingTransition from "./components/OnboardingTransition";

import {
  WelcomeStep,
  ThemeStep,
  IntentionsStep,
  FeaturesStep,
  PreferencesStep,
  CompletionStep,
} from "./steps";

import {
  useOnboarding,
} from "./hooks/useOnboarding";

import {
  onboardingDataSchema,
} from "@/lib/validation/onboarding";

import {
  useAuth,
} from "@/hooks/useAuth";

export default function OnboardingFlow() {
  const router = useRouter();

  const { isAuthenticated } = useAuth();
  const [invalidAccent, setInvalidAccent] = useState(false);

  const {
    data,
    currentStep,
    completedSteps,
    isFirstStep,
    isLastStep,
    canSkip,
    loading,
    saving,
    exiting,
    error,
    direction,
    completed,
    hasSavedProgress,
    retry,
    updateData,
    selectTheme,
    selectAppearanceMode,
    selectMidnightAccent,
    goNext,
    goBack,
    skipStep,
    complete,
    exit,
  } = useOnboarding();

  // ========================================
  // NAVIGATION AFTER COMPLETION
  // ========================================

  useEffect(() => {
    if (completed) {
      router.replace("/dashboard");
    }
  }, [completed, router]);

  useEffect(() => {
    if (!isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, router]);

  // ========================================
  // LOADING STATE
  // ========================================

  if (loading) {
    return (
      <LoadingScreen
        message="Preparing your personal sanctuary..."
      />
    );
  }

  if (completed) {
    return (
      <LoadingScreen
        message="Welcome to your sanctuary..."
      />
    );
  }

  // ========================================
  // INITIALIZATION ERROR
  // ========================================

  if (!data) {
    return (
      <main className="paradise-background flex min-h-dvh items-center justify-center px-5">
        <div className="surface-card w-full max-w-md p-8 text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-danger/10 text-danger">
            <CircleAlert size={30} />
          </div>

          <h1 className="mt-6 text-2xl">
            Unable to load your sanctuary.
          </h1>

          <p className="mt-4 text-sm leading-6 text-muted">
            {error ??
              "Something went wrong while loading your onboarding progress."}
          </p>

          <button
            type="button"
            onClick={retry}
            className="button-primary mt-7 w-full"
          >
            <RefreshCw size={17} />
            Try again
          </button>

          <button
            type="button"
            onClick={() => void exit()}
            disabled={exiting}
            className="button-secondary mt-3 w-full disabled:opacity-50"
          >
            <LogOut size={17} />
            Sign out
          </button>
        </div>
      </main>
    );
  }

  // ========================================
  // STEP VALIDATION
  // ========================================

  const busy = saving || exiting;

  const validation =
    onboardingDataSchema.safeParse(data);

  const canContinue =
    validation.success && !busy && (currentStep !== "theme" || !invalidAccent);

  const stepProps = {
    data,

    onChange: updateData,

    disabled: busy,
  };

  // ========================================
  // RENDER CURRENT STEP
  // ========================================

  let stepContent: ReactNode;

  switch (currentStep) {
    case "welcome":
      stepContent = (
        <WelcomeStep {...stepProps} />
      );
      break;

    case "theme":
      stepContent = (
        <ThemeStep
          {...stepProps}
          onThemeSelect={selectTheme}
          onModeSelect={selectAppearanceMode}
          onAccentSelect={selectMidnightAccent}
          onInvalidAccentChange={setInvalidAccent}
        />
      );
      break;

    case "intentions":
      stepContent = (
        <IntentionsStep {...stepProps} />
      );
      break;

    case "features":
      stepContent = (
        <FeaturesStep {...stepProps} />
      );
      break;

    case "preferences":
      stepContent = (
        <PreferencesStep {...stepProps} />
      );
      break;

    case "completion":
      stepContent = (
        <CompletionStep {...stepProps} />
      );
      break;
  }

  // ========================================
  // COMPLETE OR ADVANCE
  // ========================================

  function handleContinue() {
    if (!canContinue) {
      return;
    }

    if (isLastStep) {
      void complete();
      return;
    }

    void goNext();
  }

  // ========================================
  // ONBOARDING EXPERIENCE
  // ========================================

  return (
    <OnboardingShell
      currentStep={currentStep}
      completedSteps={completedSteps}
      saving={saving}
      exiting={exiting}
      hasSavedProgress={hasSavedProgress}
      onExit={() => void exit()}
      exitDisabled={currentStep === "theme" && invalidAccent}
      navigation={
        <OnboardingNavigation
          onBack={() => { setInvalidAccent(false); void goBack(); }}
          onContinue={handleContinue}
          onSkip={() => { setInvalidAccent(false); void skipStep(); }}
          isFirstStep={isFirstStep}
          isLastStep={isLastStep}
          canSkip={canSkip}
          skipDisabled={currentStep === "theme" && invalidAccent}
          canContinue={canContinue}
          saving={busy}
        />
      }
    >
      {error && (
        <div className="mb-6">
          <FormAlert message={error} />
          <button type="button" className="button-secondary mt-3" onClick={() => { setInvalidAccent(false); retry(); }} disabled={saving || exiting}>
            Reload saved progress
          </button>
        </div>
      )}

      <OnboardingTransition
        step={currentStep}
        direction={direction}
      >
        {stepContent}
      </OnboardingTransition>
    </OnboardingShell>
  );
}