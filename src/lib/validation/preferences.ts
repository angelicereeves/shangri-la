import { z } from "zod";

import {
  isHexColor,
  normalizeAccentColor,
} from "@/lib/appearance/accentColor";

import {
  isValidTheme,
  isLegacyTheme,
  normalizeTheme,
} from "@/config/themes";

import type { ThemeId } from "@/config/themes";

import { FEATURE_IDS } from "@/types/features";

import {
  normalizeFeaturePreferences,
} from "@/lib/preferences/normalizeFeaturePreferences";

/* =========================================================
   Shared validation schemas
========================================================= */

const dayOfWeekSchema = z.enum([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

const timezoneSchema = z
  .string()
  .min(1)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", {
        timeZone: value,
      });

      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone.");

/* =========================================================
   Theme validation
========================================================= */

export const themeIdSchema = z.custom<ThemeId>(
  isValidTheme,
  {
    message: "Invalid theme.",
  }
);

export const compatibleThemeIdSchema = z.preprocess(
  (value) => {
    if (isLegacyTheme(value)) {
      return normalizeTheme(value);
    }

    return value;
  },
  themeIdSchema
);

/* =========================================================
   Appearance preferences
========================================================= */

export const midnightAccentSchema = z
  .custom<import("@/lib/appearance/accentColor").HexColor>(
    isHexColor,
    { message: "Invalid hexadecimal accent color." }
  )
  .transform((value) => normalizeAccentColor(value)!)
  .nullable()
  .optional();

export const appearancePreferencesSchema = z.object({
  midnightAccent: midnightAccentSchema,
  theme: compatibleThemeIdSchema,

  mode: z.enum([
    "light",
    "dark",
    "system",
  ]),

  reducedMotion: z.boolean(),
});

/* =========================================================
   Regional preferences
========================================================= */

export const regionalPreferencesSchema = z.object({
  timezone: timezoneSchema,

  locale: z.string().min(1).max(35),

  timeFormat: z.enum([
    "12-hour",
    "24-hour",
  ]),

  measurementSystem: z.enum([
    "metric",
    "imperial",
  ]),

  weekStartsOn: dayOfWeekSchema,
});

/* =========================================================
   Wellness preferences
========================================================= */

export const wellnessPreferencesSchema = z.object({
  hydrationGoalMl: z.number().int().positive(),

  sleepGoalMinutes: z
    .number()
    .int()
    .min(0)
    .max(1440),
});

/* =========================================================
   Dashboard preferences
========================================================= */

const dashboardPreferenceFields = {
  showSchedule: z.boolean(),
  showHydration: z.boolean(),
  showMoodCheckIn: z.boolean(),
  showPriorities: z.boolean(),
  showHabits: z.boolean(),
  showGoals: z.boolean(),
  showDailyReflection: z.boolean(),
  showSanctuaryOverview: z.boolean(),
  showModuleDirectory: z.boolean(),
  showAppearanceShortcut: z.boolean(),
  showClosingMessage: z.boolean(),
};

export const dashboardPreferencesSchema = z.object({
  ...dashboardPreferenceFields,
  showSanctuaryOverview: z.boolean().default(true),
  showModuleDirectory: z.boolean().default(true),
  showAppearanceShortcut: z.boolean().default(true),
  showClosingMessage: z.boolean().default(true),
});

/* =========================================================
   Notification preferences
========================================================= */

export const notificationPreferencesSchema = z.object({
  enabled: z.boolean(),
  scheduleReminders: z.boolean(),
  habitReminders: z.boolean(),
  hydrationReminders: z.boolean(),
  journalReminders: z.boolean(),
  weeklyReviewReminders: z.boolean(),
  relationshipNotifications: z.boolean().default(true),
  sharingNotifications: z.boolean().default(true),
});

/* =========================================================
   Privacy preferences
========================================================= */

export const privacyPreferencesSchema = z.object({
  allowConnectionRequests: z.boolean(),
});

/* =========================================================
   Feature preferences
========================================================= */

/**
 * Normalize historical feature identifiers before
 * validating the complete canonical preference map.
 */
export const featurePreferencesSchema = z.preprocess(
  normalizeFeaturePreferences,
  z.record(
    z.enum(FEATURE_IDS),
    z.boolean()
  )
);

/* =========================================================
   Complete user preferences
========================================================= */

export const userPreferencesSchema = z.object({
  appearance: appearancePreferencesSchema,
  regional: regionalPreferencesSchema,
  wellness: wellnessPreferencesSchema,
  dashboard: dashboardPreferencesSchema,
  notifications: notificationPreferencesSchema,
  privacy: privacyPreferencesSchema,
  features: featurePreferencesSchema,

  updatedAt: z.string().datetime(),
});

/* =========================================================
   Targeted preference updates
========================================================= */

function validatePreferencePatch(
  value: object,
  context: z.RefinementCtx
): void {
  const entries = Object.entries(value);

  if (entries.length === 0) {
    context.addIssue({
      code: "custom",
      message: "At least one preference must be provided.",
    });
  }

  for (const [key, fieldValue] of entries) {
    if (fieldValue === undefined) {
      context.addIssue({
        code: "custom",
        path: [key],
        message: "Preference values cannot be undefined.",
      });
    }
  }
}

export const appearancePreferencePatchSchema =
  appearancePreferencesSchema
    .extend({
      theme: themeIdSchema,
    })
    .partial()
    .strict()
    .superRefine(validatePreferencePatch);

export const regionalPreferencePatchSchema =
  regionalPreferencesSchema
    .partial()
    .strict()
    .superRefine(validatePreferencePatch);

export const wellnessPreferencePatchSchema =
  wellnessPreferencesSchema
    .partial()
    .strict()
    .superRefine(validatePreferencePatch);

export const dashboardPreferencePatchSchema =
  z.object(dashboardPreferenceFields)
    .partial()
    .strict()
    .superRefine(validatePreferencePatch);

export const notificationPreferencePatchSchema =
  notificationPreferencesSchema
    .extend({
      relationshipNotifications: z.boolean(),
      sharingNotifications: z.boolean(),
    })
    .partial()
    .strict()
    .superRefine(validatePreferencePatch);

export const privacyPreferencePatchSchema =
  privacyPreferencesSchema
    .partial()
    .strict()
    .superRefine(validatePreferencePatch);

export const featurePreferencePatchSchema = z
  .partialRecord(
    z.enum(FEATURE_IDS),
    z.boolean()
  )
  .superRefine(validatePreferencePatch);
