import { COLLECTIONS } from "@/config/database";

/* =========================================================
   Export Configuration
========================================================= */

export const DATA_EXPORT_SCHEMA_VERSION = 1;

export const DATA_EXPORT_LIMITS = {
  MAX_DOCUMENTS: 20000,
  MAX_BYTES: 20 * 1024 * 1024,
  PAGE_SIZE: 250,
} as const;

/* =========================================================
   Supported Categories
========================================================= */

export const DATA_EXPORT_CATEGORY_IDS = [
  "profile",
  "settings",
  "personalization",
  "schedule",
  "habits",
  "journal",
] as const;

export type DataExportCategoryId =
  (typeof DATA_EXPORT_CATEGORY_IDS)[number];

interface DataExportCategoryDefinition {
  name: string;
  description: string;
  includeProfile: boolean;
  collections: readonly string[];
}

export const DATA_EXPORT_CATEGORIES = {
  profile: {
    name: "Profile",
    description:
      "Your personal profile and account information.",
    includeProfile: true,
    collections: [],
  },

  settings: {
    name: "Settings",
    description:
      "Your appearance, regional and application preferences.",
    includeProfile: false,
    collections: [
      COLLECTIONS.PREFERENCES,
    ],
  },

  personalization: {
    name: "Personalization",
    description:
      "Your onboarding responses and personal intentions.",
    includeProfile: false,
    collections: [
      COLLECTIONS.ONBOARDING,
      COLLECTIONS.PERSONALIZATION,
    ],
  },

  schedule: {
    name: "Schedule",
    description:
      "Your schedules, templates, assignments and historical records.",
    includeProfile: false,
    collections: [
      COLLECTIONS.SCHEDULE_TEMPLATES,
      COLLECTIONS.SCHEDULE_ASSIGNMENTS,
      COLLECTIONS.SCHEDULE_OVERRIDES,
      COLLECTIONS.DAILY_RECORDS,
    ],
  },

  habits: {
    name: "Habits",
    description:
      "Your habits, historical revisions and completion records.",
    includeProfile: false,
    collections: [
      COLLECTIONS.HABITS,
      COLLECTIONS.HABIT_REVISIONS,
      COLLECTIONS.HABIT_RECORDS,
    ],
  },

  journal: {
    name: "Journal",
    description:
      "Your personal journal entries and reflections.",
    includeProfile: false,
    collections: [
      COLLECTIONS.JOURNAL_ENTRIES,
    ],
  },
} as const satisfies Record<
  DataExportCategoryId,
  DataExportCategoryDefinition
>;
