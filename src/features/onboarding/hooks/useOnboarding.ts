"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { auth } from "@/lib/firebase/client";

import { useAuth } from "@/hooks/useAuth";
import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useTheme } from "@/hooks/useTheme";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

import {
  onboardingSteps,
} from "@/config/onboarding";

import {
  onboardingDataSchema,
} from "@/lib/validation/onboarding";

import {
  initializeOnboarding,
  saveOnboardingProgress,
  finishOnboarding,
  OnboardingConflictError,
  markOnboardingStepCompleted,
  getNextOnboardingStep,
  getPreviousOnboardingStep,
} from "@/services/onboardingService";

import type {
  OnboardingData,
  OnboardingProgress,
} from "@/types/onboarding";

import type {
  ThemeId,
} from "@/config/themes";

import type { AppearanceMode } from "@/types/user";
import type { HexColor } from "@/lib/appearance/accentColor";

function onboardingErrorMessage(error: unknown): string {
  return error instanceof OnboardingConflictError
    ? error.message
    : getAuthErrorMessage(error);
}

export function useOnboarding() {
  const confirm = useConfirmation();
  const {
    user,
    profile,
    preferences,
    refreshProfile,
    refreshPreferences,
    logout,
  } = useAuth();

  const {
    previewAppearance,
    cancelPreview,
  } = useTheme();

  const uid = user?.uid;

  const [progress, setProgress] =
    useState<OnboardingProgress | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [exiting, setExiting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [direction, setDirection] =
    useState(1);

  const [hasSavedProgress, setHasSavedProgress] =
    useState(false);

  const [completed, setCompleted] =
    useState(false);

  const [retryCount, setRetryCount] =
    useState(0);

  const activeOperation = useRef<number | null>(null);

  const mountedRef = useRef(false);

  const sessionRef = useRef(0);

  const lastSavedProgress =
    useRef<OnboardingProgress | null>(null);

  const accountRef = useRef({
    profile,
    preferences,
  });

  // ========================================
  // LIFECYCLE
  // ========================================

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      sessionRef.current += 1;
    };
  }, []);

  useEffect(() => {
    accountRef.current = {
      profile,
      preferences,
    };
  }, [profile, preferences]);

  const isCurrentSession = useCallback(
    (session: number) => {
      return (
        mountedRef.current &&
        sessionRef.current === session &&
        auth.currentUser === user
      );
    },
    [user]
  );

  // ========================================
  // INITIALIZE OR RESTORE ONBOARDING
  // ========================================

  useEffect(() => {
    const session = ++sessionRef.current;
    activeOperation.current = null;

    async function loadOnboarding() {
      const accountProfile =
        accountRef.current.profile;

      const accountPreferences =
        accountRef.current.preferences;

      if (
        !uid ||
        !accountProfile ||
        accountProfile.uid !== uid ||
        !accountPreferences
      ) {
        return;
      }

      try {
        const restoredProgress =
          await initializeOnboarding(
            accountProfile,
            accountPreferences
          );

        if (!isCurrentSession(session)) {
          return;
        }

        lastSavedProgress.current =
          restoredProgress;

        setProgress(restoredProgress);
        setHasSavedProgress(true);

        if (restoredProgress.completedAt) {
          await Promise.all([
            refreshProfile(),
            refreshPreferences().catch(() => undefined),
          ]);

          if (isCurrentSession(session)) {
            setCompleted(true);
          }

          return;
        }

        previewAppearance(
          restoredProgress.data.theme,
          restoredProgress.data.appearanceMode,
          restoredProgress.data.midnightAccent
        );
      } catch (loadError) {
        if (isCurrentSession(session)) {
          setError(
            getAuthErrorMessage(loadError)
          );
        }
      } finally {
        if (isCurrentSession(session)) {
          setLoading(false);
        }
      }
    }

    void loadOnboarding();

    return () => {
      sessionRef.current += 1;
      cancelPreview();
    };
  }, [
    uid,
    retryCount,
    isCurrentSession,
    previewAppearance,
    cancelPreview,
    refreshProfile,
    refreshPreferences,
  ]);

  // ========================================
  // RETRY
  // ========================================

  const retry = useCallback(() => {
    if (activeOperation.current) {
      return;
    }

    setError(null);
    setLoading(true);

    setRetryCount(
      (current) => current + 1
    );
  }, []);

  // ========================================
  // UPDATE DRAFT DATA
  // ========================================

  const updateData = useCallback(
    (updates: Partial<OnboardingData>) => {
      if (activeOperation.current) {
        return;
      }

      setError(null);
      setHasSavedProgress(false);

      setProgress((current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,

          data: {
            ...current.data,
            ...updates,
          },

          updatedAt:
            new Date().toISOString(),
        };
      });
    },
    []
  );

  // ========================================
  // THEME SELECTION
  // ========================================

  const selectTheme = useCallback(
    (themeId: ThemeId) => {
      if (activeOperation.current) {
        return;
      }

      if (!progress) {
        return;
      }

      previewAppearance(
        themeId,
        progress.data.appearanceMode,
        progress.data.midnightAccent
      );

      updateData({
        theme: themeId,
      });
    },
    [previewAppearance, progress, updateData]
  );

  const selectAppearanceMode = useCallback(
    (mode: AppearanceMode) => {
      if (activeOperation.current || !progress) {
        return;
      }

      previewAppearance(
        progress.data.theme,
        mode,
        progress.data.midnightAccent
      );

      updateData({
        appearanceMode: mode,
      });
    },
    [previewAppearance, progress, updateData]
  );

  const selectMidnightAccent = useCallback(
    (color: HexColor | null) => {
      if (
        activeOperation.current ||
        !progress ||
        progress.data.theme !== "midnight"
      ) {
        return;
      }

      previewAppearance(
        progress.data.theme,
        progress.data.appearanceMode,
        color
      );

      updateData({
        midnightAccent: color,
      });
    },
    [previewAppearance, progress, updateData]
  );

  // ========================================
  // SAVE AND ADVANCE
  // ========================================

  const goNext = useCallback(async () => {
    if (
      !uid ||
      !progress ||
      activeOperation.current
    ) {
      return;
    }

    const expected = lastSavedProgress.current;
    if (!expected) return;

    const nextStep =
      getNextOnboardingStep(
        progress.currentStep
      );

    if (!nextStep) {
      return;
    }

    const session = sessionRef.current;

    if (!isCurrentSession(session)) return;
    activeOperation.current = session;

    setSaving(true);
    setError(null);

    try {
      const validatedData =
        onboardingDataSchema.parse(
          progress.data
        );

      const updatedProgress =
        markOnboardingStepCompleted(
          {
            ...progress,
            data: validatedData,
          },
          progress.currentStep
        );

      const nextProgress: OnboardingProgress = {
        ...updatedProgress,

        currentStep: nextStep,
      };

      await saveOnboardingProgress(
        uid,
        nextProgress,
        expected
      );

      if (!isCurrentSession(session)) {
        return;
      }

      lastSavedProgress.current =
        nextProgress;

      setDirection(1);
      setProgress(nextProgress);
      setHasSavedProgress(true);
    } catch (saveError) {
      if (isCurrentSession(session)) {
        setError(
          onboardingErrorMessage(saveError)
        );
      }
    } finally {
      if (activeOperation.current === session) activeOperation.current = null;

      if (isCurrentSession(session)) {
        setSaving(false);
      }
    }
  }, [
    uid,
    progress,
    isCurrentSession,
  ]);

  // ========================================
  // GO BACK
  // ========================================

  const goBack = useCallback(async () => {
    if (
      !uid ||
      !progress ||
      activeOperation.current
    ) {
      return;
    }

    const expected = lastSavedProgress.current;
    if (!expected) return;

    const previousStep =
      getPreviousOnboardingStep(
        progress.currentStep
      );

    if (!previousStep) {
      return;
    }

    const session = sessionRef.current;

    if (!isCurrentSession(session)) return;
    activeOperation.current = session;

    setSaving(true);
    setError(null);

    try {
      const validation =
        onboardingDataSchema.safeParse(
          progress.data
        );

      const validData = validation.success
        ? validation.data
        : lastSavedProgress.current?.data;

      if (!validData) {
        throw new Error(
          "Unable to restore your saved selections."
        );
      }

      const updatedProgress: OnboardingProgress = {
        ...progress,

        data: validData,

        currentStep: previousStep,

        updatedAt:
          new Date().toISOString(),
      };

      await saveOnboardingProgress(
        uid,
        updatedProgress,
        expected
      );

      if (!isCurrentSession(session)) {
        return;
      }

      lastSavedProgress.current =
        updatedProgress;

      previewAppearance(
        validData.theme,
        validData.appearanceMode,
        validData.midnightAccent
      );

      setDirection(-1);
      setProgress(updatedProgress);
      setHasSavedProgress(true);
    } catch (saveError) {
      if (isCurrentSession(session)) {
        setError(
          onboardingErrorMessage(saveError)
        );
      }
    } finally {
      if (activeOperation.current === session) activeOperation.current = null;

      if (isCurrentSession(session)) {
        setSaving(false);
      }
    }
  }, [
    uid,
    progress,
    previewAppearance,
    isCurrentSession,
  ]);

  // ========================================
  // SKIP OPTIONAL STEP
  // ========================================

  const skipStep = useCallback(async () => {
    if (!progress) {
      return;
    }

    const stepDefinition =
      onboardingSteps.find(
        (step) =>
          step.id === progress.currentStep
      );

    if (!stepDefinition?.optional) {
      return;
    }

    await goNext();
  }, [progress, goNext]);

  // ========================================
  // COMPLETE ONBOARDING
  // ========================================

  const complete = useCallback(async () => {
    if (
      !uid ||
      !progress ||
      activeOperation.current ||
      progress.currentStep !== "completion"
    ) {
      return;
    }

    const session = sessionRef.current;

    if (!isCurrentSession(session)) return;
    activeOperation.current = session;

    setSaving(true);
    setError(null);

    try {
      const expected = lastSavedProgress.current;
      if (!expected) return;

      await finishOnboarding(
        uid,
        progress,
        expected
      );

      if (!isCurrentSession(session)) {
        return;
      }

      // The profile controls the route. A transient preference read failure
      // does not undo completion; the committed listener can still reconcile it.

      await Promise.all([
        refreshProfile(),
        refreshPreferences().catch(() => undefined),
      ]);

      if (!isCurrentSession(session)) {
        return;
      }

      cancelPreview();

      setHasSavedProgress(true);
      setCompleted(true);
    } catch (completionError) {
      if (isCurrentSession(session)) {
        setError(
          onboardingErrorMessage(completionError)
        );
      }
    } finally {
      if (activeOperation.current === session) activeOperation.current = null;

      if (isCurrentSession(session)) {
        setSaving(false);
      }
    }
  }, [
    uid,
    progress,
    refreshProfile,
    refreshPreferences,
    cancelPreview,
    isCurrentSession,
  ]);

  // ========================================
  // SAVE AND EXIT
  // ========================================

  const exit = useCallback(async () => {
    if (activeOperation.current) {
      return;
    }

    const session = sessionRef.current;

    if (!isCurrentSession(session)) return;
    activeOperation.current = session;

    setExiting(true);
    setError(null);

    try {
      if (
        uid &&
        progress &&
        !progress.completedAt &&
        !completed &&
        !hasSavedProgress
      ) {
        const validation =
          onboardingDataSchema.safeParse(
            progress.data
          );

        if (!validation.success) {
          const discardInvalidDraft =
            await confirm({
              title: "Leave onboarding?",
              description:
                "Your current changes are incomplete. Your last saved progress will be kept.",
              confirmLabel: "Leave onboarding",
              cancelLabel: "Continue setup",
              tone: "danger",
            });

          if (!discardInvalidDraft) {
            return;
          }
        } else {
          const expected = lastSavedProgress.current;
          if (!expected) return;

          await saveOnboardingProgress(
            uid,
            {
              ...progress,
              data: validation.data,
            },
            expected
          );
        }
      }

      if (!isCurrentSession(session)) {
        return;
      }

      cancelPreview();

      await logout();
    } catch (exitError) {
      if (isCurrentSession(session)) {
        setError(
          onboardingErrorMessage(exitError)
        );
      }
    } finally {
      if (activeOperation.current === session) activeOperation.current = null;

      if (mountedRef.current) {
        setExiting(false);
      }
    }
  }, [
    uid,
    progress,
    completed,
    hasSavedProgress,
    cancelPreview,
    logout,
    isCurrentSession,
    confirm,
  ]);

  // ========================================
  // DERIVED STATE
  // ========================================

  const currentStep =
    progress?.currentStep ?? "welcome";

  const currentStepIndex =
    onboardingSteps.findIndex(
      (step) => step.id === currentStep
    );

  const currentStepDefinition =
    onboardingSteps[currentStepIndex];

  const isFirstStep =
    currentStepIndex === 0;

  const isLastStep =
    currentStep === "completion";

  return {
    progress,

    data: progress?.data ?? null,

    currentStep,

    currentStepIndex,

    currentStepDefinition,

    completedSteps:
      progress?.completedSteps ?? [],

    isFirstStep,

    isLastStep,

    canSkip:
      currentStepDefinition?.optional ?? false,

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
  };
}