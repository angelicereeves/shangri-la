import { DEFAULT_THEME } from "@/config/themes";

import {
  createDefaultFeaturePreferences,
} from "@/config/features";

import type {
  UserPreferences,
} from "@/types/user";

export function createDefaultPreferences():
  UserPreferences {
  const timezone =
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    "UTC";

  const locale =
    typeof navigator !== "undefined"
      ? navigator.language
      : "en-US";

  return {
    appearance: {
      theme: DEFAULT_THEME,
      midnightAccent: null,
      mode: "light",
      reducedMotion: false,
    },

    regional: {
      timezone,
      locale,
      timeFormat: "24-hour",
      measurementSystem: "metric",
      weekStartsOn: "monday",
    },

    wellness: {
      hydrationGoalMl: 2000,
      sleepGoalMinutes: 480,
    },

    dashboard: {
      showSchedule: true,
      showHydration: true,
      showMoodCheckIn: true,
      showPriorities: true,
      showHabits: true,
      showGoals: true,
      showDailyReflection: true,
      showSanctuaryOverview: true,
      showModuleDirectory: true,
      showAppearanceShortcut: true,
      showClosingMessage: true,
    },

    notifications: {
      enabled: false,
      scheduleReminders: false,
      habitReminders: false,
      hydrationReminders: false,
      journalReminders: false,
      weeklyReviewReminders: false,
      relationshipNotifications: true,
      sharingNotifications: true,
    },

    privacy: {
      allowConnectionRequests: false,
    },

    features: createDefaultFeaturePreferences(),

    updatedAt: new Date().toISOString(),
  };
}