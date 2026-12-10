import {
  getDoc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  userDocument,
  userPreferencesDocument,
  userOnboardingDocument,
  userPersonalizationDocument,
} from "@/lib/firebase/references";

import {
  toISOString,
  toOptionalISOString,
} from "@/lib/firebase/timestamps";

import {
  createDefaultOnboarding,
} from "@/config/defaultOnboarding";

import {
  CURRENT_ONBOARDING_VERSION,
} from "@/config/onboarding";

import {
  ONBOARDING_STEP_IDS,
} from "@/types/onboarding";

import {
  onboardingProgressSchema,
  onboardingCompletionSchema,
} from "@/lib/validation/onboarding";

import type {
  UserProfile,
  UserPreferences,
} from "@/types/user";

import type {
  OnboardingProgress,
  OnboardingStepId,
} from "@/types/onboarding";

// ========================================
// DESERIALIZE FIRESTORE DATA
// ========================================

function deserializeOnboarding(
  data: Record<string, unknown>
): OnboardingProgress {
  return onboardingProgressSchema.parse({
    ...data,

    startedAt: toISOString(data.startedAt),

    updatedAt: toISOString(data.updatedAt),

    completedAt: toOptionalISOString(
      data.completedAt
    ),
  });
}

// ========================================
// RETRIEVE ONBOARDING PROGRESS
// ========================================

export async function getOnboardingProgress(
  uid: string
): Promise<OnboardingProgress | null> {
  const snapshot = await getDoc(
    userOnboardingDocument(uid)
  );

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeOnboarding(
    snapshot.data()
  );
}

// ========================================
// INITIALIZE OR RESTORE ONBOARDING
// ========================================

export async function initializeOnboarding(
  profile: UserProfile,
  preferences?: UserPreferences | null
): Promise<OnboardingProgress> {
  const onboardingRef =
    userOnboardingDocument(profile.uid);

  const profileRef =
    userDocument(profile.uid);

  const defaults = createDefaultOnboarding(
    profile,
    preferences
  );

  await runTransaction(
    db,
    async (transaction) => {
      const onboardingSnapshot =
        await transaction.get(onboardingRef);

      const profileSnapshot =
        await transaction.get(profileRef);

      if (!profileSnapshot.exists()) {
        throw new Error(
          "User profile does not exist."
        );
      }

      if (onboardingSnapshot.exists()) {
        const existingProgress =
          deserializeOnboarding(
            onboardingSnapshot.data()
          );

        if (
          existingProgress.version ===
          CURRENT_ONBOARDING_VERSION
        ) {
          return;
        }

        if (
          existingProgress.version >
          CURRENT_ONBOARDING_VERSION
        ) {
          throw new Error(
            "Please update Shangri-La before continuing."
          );
        }
      }

      transaction.set(onboardingRef, {
        version: defaults.version,

        currentStep: defaults.currentStep,

        completedSteps: defaults.completedSteps,

        data: defaults.data,

        startedAt: serverTimestamp(),

        updatedAt: serverTimestamp(),
      });

      transaction.update(profileRef, {
        onboardingStatus: "in-progress",

        updatedAt: serverTimestamp(),
      });
    }
  );

  const progress =
    await getOnboardingProgress(profile.uid);

  if (!progress) {
    throw new Error(
      "Unable to initialize onboarding."
    );
  }

  return progress;
}

export class OnboardingConflictError extends Error {
  constructor() {
    super("Onboarding changed in another tab. Reload your saved progress before continuing.");
    this.name = "OnboardingConflictError";
  }
}

export function assertOnboardingUnchanged(
  stored: OnboardingProgress,
  expected: OnboardingProgress
): void {
  // Compare validated content, independent of server timestamp resolution.
  const comparable = (progress: OnboardingProgress) => {
    const { version, startedAt, currentStep, completedSteps, data } =
      onboardingProgressSchema.parse(progress);
    return JSON.stringify([version, startedAt, currentStep, completedSteps, data]);
  };

  if (stored.completedAt || comparable(stored) !== comparable(expected)) {
    throw new OnboardingConflictError();
  }
}

// ========================================
// SAVE ONBOARDING PROGRESS
// ========================================

export async function saveOnboardingProgress(
  uid: string,
  progress: OnboardingProgress,
  expected: OnboardingProgress
): Promise<void> {
  const validated =
    onboardingProgressSchema.parse(progress);

  if (
    validated.version !==
    CURRENT_ONBOARDING_VERSION
  ) {
    throw new Error(
      "Invalid onboarding version."
    );
  }

  const onboardingRef =
    userOnboardingDocument(uid);

  await runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(onboardingRef);

      if (!snapshot.exists()) {
        throw new Error(
          "Onboarding has not been initialized."
        );
      }

      const existing = snapshot.data();

      assertOnboardingUnchanged(deserializeOnboarding(existing), expected);

      transaction.update(onboardingRef, {
        currentStep: validated.currentStep,

        completedSteps: validated.completedSteps,

        data: validated.data,

        updatedAt: serverTimestamp(),
      });
    }
  );
}

// ========================================
// MARK A STEP AS REVIEWED
// ========================================

export function markOnboardingStepCompleted(
  progress: OnboardingProgress,
  step: OnboardingStepId
): OnboardingProgress {
  return {
    ...progress,

    completedSteps: Array.from(
      new Set([
        ...progress.completedSteps,
        step,
      ])
    ),

    updatedAt: new Date().toISOString(),
  };
}

// ========================================
// GET THE NEXT STEP
// ========================================

export function getNextOnboardingStep(
  currentStep: OnboardingStepId
): OnboardingStepId | null {
  const currentIndex =
    ONBOARDING_STEP_IDS.indexOf(currentStep);

  return (
    ONBOARDING_STEP_IDS[currentIndex + 1] ??
    null
  );
}

// ========================================
// GET THE PREVIOUS STEP
// ========================================

export function getPreviousOnboardingStep(
  currentStep: OnboardingStepId
): OnboardingStepId | null {
  const currentIndex =
    ONBOARDING_STEP_IDS.indexOf(currentStep);

  return (
    ONBOARDING_STEP_IDS[currentIndex - 1] ??
    null
  );
}

// ========================================
// COMPLETE ONBOARDING
// ========================================

export async function finishOnboarding(
  uid: string,
  progress: OnboardingProgress,
  expected: OnboardingProgress
): Promise<void> {
  const validated =
    onboardingCompletionSchema.parse(progress);

  const profileRef =
    userDocument(uid);

  const preferencesRef =
    userPreferencesDocument(uid);

  const onboardingRef =
    userOnboardingDocument(uid);

  const personalizationRef =
    userPersonalizationDocument(uid);

  const data = validated.data;

  await runTransaction(
    db,
    async (transaction) => {
      const profileSnapshot =
        await transaction.get(profileRef);

      const preferencesSnapshot =
        await transaction.get(preferencesRef);

      const onboardingSnapshot =
        await transaction.get(onboardingRef);

      if (
        !profileSnapshot.exists() ||
        !preferencesSnapshot.exists() ||
        !onboardingSnapshot.exists()
      ) {
        throw new Error(
          "Required account information is missing."
        );
      }

      const existing =
        onboardingSnapshot.data();

      if (
        existing.version !==
        CURRENT_ONBOARDING_VERSION
      ) {
        throw new Error(
          "Invalid onboarding version."
        );
      }

      // Allow safe retries after successful completion.
      if (existing.completedAt) {
        return;
      }

      assertOnboardingUnchanged(deserializeOnboarding(existing), expected);

      const completedSteps = Array.from(
        new Set([
          ...validated.completedSteps,
          "completion" as const,
        ])
      );

      // Update the user's permanent profile.
      transaction.update(profileRef, {
        displayName: data.displayName,

        firstName: data.firstName,

        onboardingStatus: "completed",

        onboardingVersion:
          CURRENT_ONBOARDING_VERSION,

        updatedAt: serverTimestamp(),
      });

      // Preserve preferences that onboarding
      // does not modify.
      transaction.update(preferencesRef, {
        "appearance.theme": data.theme,

        ...(data.midnightAccent !== undefined
          ? { "appearance.midnightAccent": data.midnightAccent }
          : {}),

        ...(data.appearanceMode !== undefined
          ? { "appearance.mode": data.appearanceMode }
          : {}),

        features: data.features,

        regional: data.regional,

        wellness: data.wellness,

        updatedAt: serverTimestamp(),
      });

      // Save permanent personalization.
      transaction.set(
        personalizationRef,
        {
          intentions: data.intentions,

          scheduleStartingOption:
            data.scheduleStartingOption,

          updatedAt: serverTimestamp(),
        },
        {
          merge: true,
        }
      );

      // Complete the onboarding record.
      transaction.update(onboardingRef, {
        currentStep: "completion",

        completedSteps,

        data,

        completedAt: serverTimestamp(),

        updatedAt: serverTimestamp(),
      });
    }
  ).catch(async (error: unknown) => {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "permission-denied") {
      throw error;
    }

    // Rules can reject the losing concurrent transaction before the SDK retries it.
    const completedByAnotherRequest = await Promise.all([
      getDocFromServer(profileRef),
      getDocFromServer(onboardingRef),
    ]).then(([profile, onboarding]) => (
      profile.data()?.onboardingStatus === "completed" &&
      profile.data()?.onboardingVersion === CURRENT_ONBOARDING_VERSION &&
      onboarding.data()?.version === CURRENT_ONBOARDING_VERSION &&
      Boolean(onboarding.data()?.completedAt)
    ), () => false);

    if (!completedByAnotherRequest) throw error;
  });
}
