import type { ThemeId } from "@/config/themes";
import type { AppearanceMode } from "./user";

import type {
  ISODateTime,
  MeasurementSystem,
  TimeFormat,
  DayOfWeek,
} from "./common";

import type { FeaturePreferences } from "./features";

/* =========================================================
   Active onboarding steps
========================================================= */

export const ONBOARDING_STEP_IDS = [
  "welcome",
  "theme",
  "intentions",
  "features",
  "preferences",
  "completion",
] as const;

export type OnboardingStepId =
  (typeof ONBOARDING_STEP_IDS)[number];

/* =========================================================
   Legacy onboarding compatibility

   Previous onboarding records may contain the removed
   schedule step. These identifiers are accepted when
   reading stored records, but are not used for navigation.
========================================================= */

export const LEGACY_ONBOARDING_STEP_IDS = [
  "welcome",
  "theme",
  "intentions",
  "features",
  "preferences",
  "schedule",
  "completion",
] as const;

export type LegacyOnboardingStepId =
  (typeof LEGACY_ONBOARDING_STEP_IDS)[number];

/* =========================================================
   Personal intentions
========================================================= */

export const INTENTION_IDS = [
  "physical-health",
  "mental-wellness",
  "emotional-regulation",
  "self-confidence",
  "self-discovery",
  "daily-structure",
  "healthy-habits",
  "professional-growth",
  "financial-stability",
  "knowledge-learning",
  "creativity",
  "relationships",
  "independence",
  "enjoyment",
  "balance",
] as const;

export type IntentionId =
  (typeof INTENTION_IDS)[number];

/* =========================================================
   Legacy schedule personalization

   Retained for compatibility with existing user data.
   New accounts default to "blank".
========================================================= */

export const SCHEDULE_STARTING_OPTIONS = [
  "suggested",
  "custom",
  "blank",
] as const;

export type ScheduleStartingOption =
  (typeof SCHEDULE_STARTING_OPTIONS)[number];

/* =========================================================
   Onboarding definitions
========================================================= */

export interface OnboardingStepDefinition {
  id: OnboardingStepId;
  title: string;
  description: string;
  optional: boolean;
}

export interface IntentionDefinition {
  id: IntentionId;
  title: string;
  description: string;
}

/* =========================================================
   Regional preferences
========================================================= */

export interface OnboardingRegionalPreferences {
  timezone: string;
  locale: string;
  timeFormat: TimeFormat;
  measurementSystem: MeasurementSystem;
  weekStartsOn: DayOfWeek;
}

/* =========================================================
   Wellness preferences
========================================================= */

export interface OnboardingWellnessPreferences {
  hydrationGoalMl: number;
  sleepGoalMinutes: number;
}

/* =========================================================
   Onboarding data
========================================================= */

export interface OnboardingData {
  displayName: string;
  firstName: string;

  theme: ThemeId;

  appearanceMode?: AppearanceMode;
  midnightAccent?: import("@/lib/appearance/accentColor").HexColor | null;

  intentions: IntentionId[];

  features: FeaturePreferences;

  regional: OnboardingRegionalPreferences;

  wellness: OnboardingWellnessPreferences;

  /**
   * Legacy personalization field.
   * No longer exposed during onboarding.
   */
  scheduleStartingOption: ScheduleStartingOption;
}

/* =========================================================
   Onboarding progress
========================================================= */

export interface OnboardingProgress {
  version: number;

  currentStep: OnboardingStepId;

  completedSteps: OnboardingStepId[];

  data: OnboardingData;

  startedAt: ISODateTime;

  updatedAt: ISODateTime;

  completedAt?: ISODateTime;
}