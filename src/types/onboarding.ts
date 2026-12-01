import type { ThemeId } from "@/config/themes";

import type {
  ISODateTime,
  MeasurementSystem,
  TimeFormat,
  DayOfWeek,
} from "./common";

import type { FeaturePreferences } from "./features";

export const ONBOARDING_STEP_IDS = [
  "welcome",
  "theme",
  "intentions",
  "features",
  "preferences",
  "schedule",
  "completion",
] as const;

export type OnboardingStepId =
  (typeof ONBOARDING_STEP_IDS)[number];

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

export const SCHEDULE_STARTING_OPTIONS = [
  "suggested",
  "custom",
  "blank",
] as const;

export type ScheduleStartingOption =
  (typeof SCHEDULE_STARTING_OPTIONS)[number];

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

export interface ScheduleStartingDefinition {
  id: ScheduleStartingOption;
  title: string;
  description: string;
}

export interface OnboardingRegionalPreferences {
  timezone: string;
  locale: string;
  timeFormat: TimeFormat;
  measurementSystem: MeasurementSystem;
  weekStartsOn: DayOfWeek;
}

export interface OnboardingWellnessPreferences {
  hydrationGoalMl: number;
  sleepGoalMinutes: number;
}

export interface OnboardingData {
  displayName: string;
  firstName: string;

  theme: ThemeId;

  intentions: IntentionId[];

  features: FeaturePreferences;

  regional: OnboardingRegionalPreferences;

  wellness: OnboardingWellnessPreferences;

  scheduleStartingOption: ScheduleStartingOption;
}

export interface OnboardingProgress {
  version: number;

  currentStep: OnboardingStepId;

  completedSteps: OnboardingStepId[];

  data: OnboardingData;

  startedAt: ISODateTime;

  updatedAt: ISODateTime;

  completedAt?: ISODateTime;
}