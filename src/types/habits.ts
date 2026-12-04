import type {
  DateKey,
  DayOfWeek,
  EntityId,
  ISODateTime,
  UserId,
} from "@/types/common";

import type {
  ScheduleColorId,
  ScheduleIconId,
} from "@/types/schedule";

import type {
  HABIT_CATEGORIES,
  HABIT_TRACKING_TYPES,
  HABIT_RECURRENCE_TYPES,
  HABIT_STATUSES,
  HABIT_RECORD_SOURCES,
  HABIT_PROGRESS_STATUSES,
} from "@/config/habits";

/* =========================================================
   Shared habit types
========================================================= */

export type HabitCategory =
  (typeof HABIT_CATEGORIES)[number];

export type HabitTrackingType =
  (typeof HABIT_TRACKING_TYPES)[number];

export type HabitRecurrenceType =
  (typeof HABIT_RECURRENCE_TYPES)[number];

export type HabitStatus =
  (typeof HABIT_STATUSES)[number];

export type HabitRecordSource =
  (typeof HABIT_RECORD_SOURCES)[number];

export type HabitProgressStatus =
  (typeof HABIT_PROGRESS_STATUSES)[number];

/* =========================================================
   Tracking configurations
========================================================= */

export interface BooleanHabitTracking {
  type: "boolean";
}

export interface QuantityHabitTracking {
  type: "quantity";
  target: number;
  unit: string;
}

export interface DurationHabitTracking {
  type: "duration";

  // All duration values are stored in minutes.
  target: number;
}

export interface LimitHabitTracking {
  type: "limit";
  target: number;
  unit: string;
}

export type HabitTracking =
  | BooleanHabitTracking
  | QuantityHabitTracking
  | DurationHabitTracking
  | LimitHabitTracking;

/* =========================================================
   Recurrence configurations
========================================================= */

export interface DailyHabitRecurrence {
  type: "daily";
}

export interface SelectedDaysHabitRecurrence {
  type: "selected-days";
  days: DayOfWeek[];
}

export interface WeeklyFrequencyHabitRecurrence {
  type: "weekly-frequency";
  targetDays: number;
  weekStartsOn: DayOfWeek;
}

export interface WeeklyTotalHabitRecurrence {
  type: "weekly-total";
  weekStartsOn: DayOfWeek;
}

export type HabitRecurrence =
  | DailyHabitRecurrence
  | SelectedDaysHabitRecurrence
  | WeeklyFrequencyHabitRecurrence
  | WeeklyTotalHabitRecurrence;

/* =========================================================
   Habit configuration
========================================================= */

export interface HabitConfiguration {
  name: string;
  description: string;

  category: HabitCategory;
  customCategory: string | null;

  color: ScheduleColorId;
  icon: ScheduleIconId;

  tracking: HabitTracking;
  recurrence: HabitRecurrence;

  startDate: DateKey;
  endDate: DateKey | null;

  timezone: string;
}

/* =========================================================
   Habit definition
========================================================= */

export interface Habit extends HabitConfiguration {
  id: EntityId;
  userId: UserId;

  status: HabitStatus;

  currentRevisionId: EntityId;

  version: number;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/* =========================================================
   Historical habit revision
========================================================= */

export interface HabitRevision extends HabitConfiguration {
  id: EntityId;
  userId: UserId;
  habitId: EntityId;

  status: HabitStatus;

  effectiveFrom: DateKey;

  revisionNumber: number;

  createdAt: ISODateTime;
}

/* =========================================================
   Daily habit record
========================================================= */

export interface HabitRecord {
  id: EntityId;
  userId: UserId;

  habitId: EntityId;
  habitRevisionId: EntityId;

  dateKey: DateKey;
  timezone: string;

  /*
   * Boolean:
   * 0 = not completed
   * 1 = completed
   *
   * Quantity:
   * Recorded numerical amount
   *
   * Duration:
   * Recorded minutes
   *
   * Limit:
   * Actual amount consumed or performed
   */

  value: number;

  notes: string;

  source: HabitRecordSource;

  version: number;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/* =========================================================
   Habit mutation inputs
========================================================= */

export type CreateHabitInput =
  HabitConfiguration;

export type UpdateHabitInput = Partial<
  Omit<HabitConfiguration, "startDate">
>;

export interface SaveHabitRecordInput {
  habitId: EntityId;

  dateKey: DateKey;

  value: number;

  notes: string;

  source: HabitRecordSource;
}

/* =========================================================
   Daily habit progress
========================================================= */

export interface HabitDailyProgress {
  habitId: EntityId;
  habitRevisionId: EntityId | null;

  dateKey: DateKey;

  eligible: boolean;

  status: HabitProgressStatus;

  value: number | null;
  target: number | null;

  progressPercentage: number | null;

  record: HabitRecord | null;
}

/* =========================================================
   Weekly habit progress
========================================================= */

export interface HabitWeeklyProgress {
  habitId: EntityId;

  weekStart: DateKey;
  weekEnd: DateKey;

  eligibleDays: number;
  recordedDays: number;
  completedDays: number;

  totalValue: number;

  target: number;

  progressPercentage: number | null;

  completed: boolean;
  finalized: boolean;
}

/* =========================================================
   Habit streaks
========================================================= */

export type HabitStreakUnit =
  | "days"
  | "weeks";

export interface HabitStreaks {
  unit: HabitStreakUnit;

  current: number;
  longest: number;

  lastCompletedDate: DateKey | null;
}

/* =========================================================
   Individual habit statistics
========================================================= */

export interface HabitStatistics {
  habitId: EntityId;

  eligiblePeriods: number;
  completedPeriods: number;
  missedPeriods: number;

  completionRate: number | null;

  totalRecords: number;
  totalValue: number;

  averageValue: number | null;
  personalBest: number | null;

  streaks: HabitStreaks;
}

/* =========================================================
   Daily overview
========================================================= */

export interface HabitDailyOverview {
  dateKey: DateKey;

  totalHabits: number;

  completedHabits: number;
  inProgressHabits: number;
  pendingHabits: number;
  missedHabits: number;

  completionRate: number | null;

  progress: HabitDailyProgress[];
}

/* =========================================================
   Module overview
========================================================= */

export interface HabitModuleStatistics {
  totalHabits: number;

  activeHabits: number;
  pausedHabits: number;
  archivedHabits: number;

  totalRecords: number;
  totalCompletions: number;

  averageCompletionRate: number | null;
}