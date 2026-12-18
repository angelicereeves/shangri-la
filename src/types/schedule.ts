import type {
  EntityId,
  UserId,
  DateKey,
  TimeString,
  ISODateTime,
  DayOfWeek,
  ActivityStatus,
  Priority,
  BaseEntity,
} from "./common";

import {
  SCHEDULE_LINKED_FEATURE_IDS,
  type FeatureId,
} from "./features";

import type {
  RemovedDailyActivityRecord,
  ScheduleReconciliationMetadata,
} from "./scheduleReconciliation";

/* =========================================================
   Activity categories
========================================================= */

export const SCHEDULE_CATEGORY_IDS = [
  "routine",
  "physical",
  "mental",
  "career",
  "business",
  "learning",
  "creativity",
  "reading",
  "personal",
  "relationship",
  "journal",
  "hydration",
  "nutrition",
  "household",
  "social",
  "errands",
  "rest",
  "other",
] as const;

export type ScheduleCategoryId =
  (typeof SCHEDULE_CATEGORY_IDS)[number];

/* =========================================================
   Activity colors
========================================================= */

export const SCHEDULE_COLOR_IDS = [
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
  "red",
  "amber",
  "yellow",
  "lime",
  "green",
  "slate",
] as const;

export type SchedulePresetColorId =
  (typeof SCHEDULE_COLOR_IDS)[number];

export type ScheduleColorId =
  | SchedulePresetColorId
  | `#${string}`;

/* =========================================================
   Activity icons
========================================================= */

export const SCHEDULE_ICON_IDS = [
  "activity",
  "alarm-clock",
  "apple",
  "bed",
  "book",
  "brain",
  "briefcase",
  "calendar",
  "check-circle",
  "coffee",
  "computer",
  "dumbbell",
  "droplets",
  "footprints",
  "graduation-cap",
  "guitar",
  "heart",
  "home",
  "leaf",
  "moon",
  "music",
  "notebook",
  "palette",
  "pen",
  "shopping-bag",
  "sparkles",
  "sun",
  "target",
  "timer",
  "users",
  "utensils",
  "wallet",
] as const;

export type ScheduleIconId =
  (typeof SCHEDULE_ICON_IDS)[number];

/* =========================================================
   Schedule category definition
========================================================= */

export interface ScheduleCategoryDefinition {
  id: ScheduleCategoryId;

  name: string;

  description: string;

  defaultColor: ScheduleColorId;

  defaultIcon: ScheduleIconId;

  linkedFeature?: FeatureId;
}

/* =========================================================
   Activity timing
========================================================= */

export type ScheduleTimingMode =
  | "fixed"
  | "flexible"
  | "all-day";

export interface ScheduleActivityTiming {
  mode: ScheduleTimingMode;

  startTime?: TimeString;

  endTime?: TimeString;

  durationMinutes?: number;

  endsNextDay?: boolean;
}

/* =========================================================
   Linked module integration
========================================================= */

/**
 * Retired feature identifiers remain supported in stored
 * schedule links for historical compatibility.
 */
export type ScheduleLinkedFeatureId =
  (typeof SCHEDULE_LINKED_FEATURE_IDS)[number];

export interface ScheduleActivityLink {
  feature: ScheduleLinkedFeatureId;

  entityType?: string;

  entityId?: EntityId;

  autoComplete: boolean;
}

/* =========================================================
   Activity reminders
========================================================= */

export interface ScheduleActivityReminder {
  enabled: boolean;

  minutesBefore: number;
}

/* =========================================================
   Schedule activity
========================================================= */

export interface ScheduleActivity extends BaseEntity {
  title: string;

  description?: string;

  category: ScheduleCategoryId;

  color: ScheduleColorId;

  icon: ScheduleIconId;

  timing: ScheduleActivityTiming;

  priority: Priority;

  optional: boolean;

  notes?: string;

  sortOrder: number;

  link?: ScheduleActivityLink;

  reminder?: ScheduleActivityReminder;
}

/* =========================================================
   Schedule templates
========================================================= */

export const SCHEDULE_TEMPLATE_TYPES = [
  "standard",
  "weekday",
  "weekend",
  "minimum-day",
  "recovery",
  "workday",
  "rest-day",
  "vacation",
  "custom",
] as const;

export type ScheduleTemplateType =
  (typeof SCHEDULE_TEMPLATE_TYPES)[number];

export interface ScheduleTemplate extends BaseEntity {
  userId: UserId;

  name: string;

  description?: string;

  type: ScheduleTemplateType;

  color: ScheduleColorId;

  icon: ScheduleIconId;

  activities: ScheduleActivity[];

  archived: boolean;

  version: number;

  sourceTemplateId?: EntityId;
}

/* =========================================================
   Recurring schedule assignments
========================================================= */

export type ScheduleRecurrenceType =
  | "daily"
  | "weekly"
  | "date-range";

export interface ScheduleRecurrence {
  type: ScheduleRecurrenceType;

  daysOfWeek?: DayOfWeek[];

  startDate: DateKey;

  endDate?: DateKey;
}

export interface ScheduleAssignment extends BaseEntity {
  userId: UserId;

  templateId: EntityId;

  recurrence: ScheduleRecurrence;

  enabled: boolean;

  priority: number;

  label?: string;
}

/* =========================================================
   Individual activity overrides
========================================================= */

export type ScheduleActivityOverrideAction =
  | "update"
  | "remove";

export type ScheduleActivityChanges = Partial<
  Omit<
    ScheduleActivity,
    "id" | "createdAt" | "updatedAt"
  >
>;

export interface ScheduleActivityOverride {
  activityId: EntityId;

  action: ScheduleActivityOverrideAction;

  changes?: ScheduleActivityChanges;
}

/* =========================================================
   Date-specific schedule overrides
========================================================= */

export type ScheduleOverrideMode =
  | "modify"
  | "replace-template"
  | "custom"
  | "clear";

export interface ScheduleOverride extends BaseEntity {
  userId: UserId;

  dateKey: DateKey;

  mode: ScheduleOverrideMode;

  replacementTemplateId?: EntityId;

  activityOverrides: ScheduleActivityOverride[];

  addedActivities: ScheduleActivity[];

  customActivities?: ScheduleActivity[];

  reason?: string;
}

/* =========================================================
   Resolved schedule
========================================================= */

export type ScheduleSource =
  | "template"
  | "override"
  | "custom"
  | "empty";

export interface ResolvedScheduleActivity
  extends ScheduleActivity {
  occurrenceId: EntityId;

  sourceActivityId?: EntityId;

  sourceTemplateId?: EntityId;

  isOverride: boolean;
}

export interface ResolvedDailySchedule {
  dateKey: DateKey;

  dayOfWeek: DayOfWeek;

  timezone: string;

  source: ScheduleSource;

  templateId?: EntityId;

  templateName?: string;

  templateVersion?: number;

  assignmentId?: EntityId;

  overrideId?: EntityId;

  activities: ResolvedScheduleActivity[];
}

/* =========================================================
   Activity completion tracking
========================================================= */

export interface ScheduleActivityProgress {
  occurrenceId: EntityId;

  status: ActivityStatus;

  startedAt?: ISODateTime;

  completedAt?: ISODateTime;

  statusUpdatedAt?: ISODateTime;

  actualDurationMinutes?: number;

  completionPercentage?: number;

  notes?: string;

  linkedRecordId?: EntityId;
}

/* =========================================================
   Historical activity snapshot
========================================================= */

export interface DailyActivityRecord {
  activity: ResolvedScheduleActivity;

  progress: ScheduleActivityProgress;
}

/* =========================================================
   Daily schedule records
========================================================= */

export interface DailyScheduleRecord extends BaseEntity {
  userId: UserId;

  dateKey: DateKey;

  dayOfWeek: DayOfWeek;

  timezone: string;

  source: ScheduleSource;

  templateId?: EntityId;

  templateName?: string;

  templateVersion?: number;

  assignmentId?: EntityId;

  overrideId?: EntityId;

  activities: DailyActivityRecord[];

  removedActivities?: RemovedDailyActivityRecord[];

  reconciliation?: ScheduleReconciliationMetadata;

  notes?: string;

  finalizedAt?: ISODateTime;
}

/* =========================================================
   Schedule statistics
========================================================= */

export interface DailyScheduleStatistics {
  totalActivities: number;

  requiredActivities: number;

  optionalActivities: number;

  pendingActivities: number;

  inProgressActivities: number;

  completedActivities: number;

  partiallyCompletedActivities: number;

  skippedActivities: number;

  cancelledActivities: number;

  plannedMinutes: number;

  completedMinutes: number;

  recordedActualMinutes: number;

  completionPercentage: number;
}

/* =========================================================
   Weekly schedule
========================================================= */

export interface WeeklyScheduleDay {
  dateKey: DateKey;

  dayOfWeek: DayOfWeek;

  schedule: ResolvedDailySchedule;

  record?: DailyScheduleRecord;

  statistics?: DailyScheduleStatistics;
}

export interface WeeklySchedule {
  startDate: DateKey;

  endDate: DateKey;

  timezone: string;

  days: WeeklyScheduleDay[];
}

/* =========================================================
   Schedule interface state
========================================================= */

export const SCHEDULE_VIEW_IDS = [
  "today",
  "weekly",
  "templates",
  "history",
] as const;

export type ScheduleViewId =
  (typeof SCHEDULE_VIEW_IDS)[number];

/* =========================================================
   Activity editing scope
========================================================= */

export type ScheduleEditScope =
  | "this-day"
  | "this-and-future"
  | "template";

/* =========================================================
   Creation and update inputs
========================================================= */

export type CreateScheduleActivityInput = Omit<
  ScheduleActivity,
  "id" | "createdAt" | "updatedAt"
>;

export type UpdateScheduleActivityInput =
  ScheduleActivityChanges;

export type CreateScheduleTemplateInput = Omit<
  ScheduleTemplate,
  | "id"
  | "userId"
  | "createdAt"
  | "updatedAt"
  | "version"
>;

export type UpdateScheduleTemplateInput = Partial<
  Omit<
    ScheduleTemplate,
    | "id"
    | "userId"
    | "createdAt"
    | "updatedAt"
    | "version"
  >
>;

export type CreateScheduleAssignmentInput = Omit<
  ScheduleAssignment,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export type UpdateScheduleAssignmentInput = Partial<
  CreateScheduleAssignmentInput
>;

export type CreateScheduleOverrideInput = Omit<
  ScheduleOverride,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export type UpdateScheduleOverrideInput = Partial<
  Omit<CreateScheduleOverrideInput, "dateKey">
>;

export type UpdateScheduleActivityProgressInput = Partial<
  Omit<ScheduleActivityProgress, "occurrenceId">
>;
