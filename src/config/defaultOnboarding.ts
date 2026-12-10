import {
  CURRENT_ONBOARDING_VERSION,
} from "@/config/onboarding";

import {
  createDefaultPreferences,
} from "@/config/defaultPreferences";

import type {
  UserProfile,
  UserPreferences,
} from "@/types/user";

import type {
  OnboardingProgress,
} from "@/types/onboarding";

export function createDefaultOnboarding(
  profile: UserProfile,
  preferences?: UserPreferences | null
): OnboardingProgress {
  const resolvedPreferences =
    preferences ?? createDefaultPreferences();

  const now = new Date().toISOString();

  return {
    version: CURRENT_ONBOARDING_VERSION,

    currentStep: "welcome",

    completedSteps: [],

    data: {
      displayName: profile.displayName,

      firstName: profile.firstName,

      theme: resolvedPreferences.appearance.theme,

      appearanceMode: resolvedPreferences.appearance.mode,
      midnightAccent: resolvedPreferences.appearance.midnightAccent ?? null,

      intentions: [],

      features: {
        ...resolvedPreferences.features,
      },

      regional: {
        ...resolvedPreferences.regional,
      },

      wellness: {
        ...resolvedPreferences.wellness,
      },

      scheduleStartingOption: "blank",
    },

    startedAt: now,

    updatedAt: now,
  };
}