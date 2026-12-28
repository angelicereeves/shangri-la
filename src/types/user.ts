import type { ThemeId } from "@/config/themes";

import type {
  UserId,
  ISODateTime,
  MeasurementSystem,
  TimeFormat,
  DayOfWeek,
} from "./common";

import type {
  FeaturePreferences,
} from "./features";

export type AppearanceMode =
  | "light"
  | "dark"
  | "system";

export type UserRole =
  | "user"
  | "admin";

export type OnboardingStatus =
  | "not-started"
  | "in-progress"
  | "completed";

export interface UserProfile {
  uid: UserId;

  email: string;

  displayName: string;

  firstName: string;

  photoURL?: string;

  role: UserRole;

  onboardingStatus: OnboardingStatus;

  onboardingVersion?: number;

  createdAt: ISODateTime;

  updatedAt: ISODateTime;

  lastLoginAt?: ISODateTime;
}

export interface AppearancePreferences {
  midnightAccent?: import("@/lib/appearance/accentColor").HexColor | null;
  theme: ThemeId;
  mode: AppearanceMode;
  reducedMotion: boolean;
}

export interface RegionalPreferences {
  timezone: string;
  locale: string;
  timeFormat: TimeFormat;
  measurementSystem: MeasurementSystem;
  weekStartsOn: DayOfWeek;
}

export interface WellnessPreferences {
  hydrationGoalMl: number;
  sleepGoalMinutes: number;
}

export interface DashboardPreferences {
  showSchedule: boolean;
  showHydration: boolean;
  showMoodCheckIn: boolean;
  showPriorities: boolean;
  showHabits: boolean;
  showGoals: boolean;
  showDailyReflection: boolean;
  showSanctuaryOverview: boolean;
  showModuleDirectory: boolean;
  showAppearanceShortcut: boolean;
  showClosingMessage: boolean;
}

export interface NotificationPreferences {
  enabled: boolean;
  scheduleReminders: boolean;
  habitReminders: boolean;
  hydrationReminders: boolean;
  journalReminders: boolean;
  weeklyReviewReminders: boolean;
  relationshipNotifications: boolean;
  sharingNotifications: boolean;
}

export interface PrivacyPreferences {
  allowConnectionRequests: boolean;
}

export interface UserPreferences {
  appearance: AppearancePreferences;

  regional: RegionalPreferences;

  wellness: WellnessPreferences;

  dashboard: DashboardPreferences;

  notifications: NotificationPreferences;

  privacy: PrivacyPreferences;

  features: FeaturePreferences;

  updatedAt: ISODateTime;
}