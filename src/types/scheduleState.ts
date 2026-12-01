import type {
  DateKey,
  EntityId,
  UserId,
  ISODateTime,
  ActivityStatus,
} from "@/types/common";

import type {
  ScheduleTemplate,
  ScheduleAssignment,
  ScheduleOverride,
  DailyScheduleRecord,
  ResolvedDailySchedule,
  DailyScheduleStatistics,
  WeeklySchedule,
  ScheduleViewId,
  UpdateScheduleActivityProgressInput,
} from "@/types/schedule";

import type {
  ExecuteScheduleMutation,
} from "@/types/scheduleMutation";

/* =========================================================
   Feature availability
========================================================= */

export type ScheduleAvailability =
  | "initializing"
  | "enabled"
  | "disabled";

/* =========================================================
   Request status
========================================================= */

export type ScheduleRequestStatus =
  | "idle"
  | "loading"
  | "success"
  | "error";

/* =========================================================
   Error information
========================================================= */

export interface ScheduleError {
  code: string;
  message: string;
  recoverable: boolean;
  occurredAt: ISODateTime;
}

/* =========================================================
   Generic resource state
========================================================= */

export interface ScheduleResourceState<T> {
  data: T;
  status: ScheduleRequestStatus;
  error: ScheduleError | null;
  fetchedAt: number | null;
  invalidated: boolean;
}

/* =========================================================
   Schedule cache
========================================================= */

export type ScheduleDateCache<T> = Partial<
  Record<DateKey, ScheduleResourceState<T>>
>;

export interface ScheduleCache {
  templates: ScheduleResourceState<
    ScheduleTemplate[]
  >;

  assignments: ScheduleResourceState<
    ScheduleAssignment[]
  >;

  overrides: ScheduleDateCache<
    ScheduleOverride | null
  >;

  dailyRecords: ScheduleDateCache<
    DailyScheduleRecord | null
  >;
}

/* =========================================================
   Schedule mutation types
========================================================= */

export const SCHEDULE_MUTATION_TYPES = [
  "create-template",
  "update-template",
  "duplicate-template",
  "archive-template",
  "restore-template",

  "add-template-activity",
  "update-template-activity",
  "remove-template-activity",
  "duplicate-template-activity",
  "reorder-template-activities",

  "create-assignment",
  "update-assignment",
  "disable-assignment",
  "enable-assignment",
  "end-assignment",
  "split-assignment",

  "save-override",
  "delete-override",
  "add-day-activity",
  "update-day-activity",
  "remove-day-activity",
  "restore-day-activity",

  "initialize-daily-record",
  "update-activity-progress",
  "reset-activity-progress",
  "update-daily-notes",
  "finalize-daily-record",

  "apply-date-specific-edit",
  "apply-recurring-edit",
] as const;

export type ScheduleMutationType =
  (typeof SCHEDULE_MUTATION_TYPES)[number];

/* =========================================================
   Mutation state
========================================================= */

export interface ScheduleMutation {
  id: string;
  type: ScheduleMutationType;
  status: "pending" | "success" | "error";

  entityId?: EntityId;
  dateKey?: DateKey;
  occurrenceId?: EntityId;

  startedAt: ISODateTime;
  finishedAt?: ISODateTime;
  error?: ScheduleError;
}

export type ScheduleMutationMap = Record<
  string,
  ScheduleMutation
>;

/* =========================================================
   Calendar selection
========================================================= */

export interface ScheduleSelection {
  activeView: ScheduleViewId;
  selectedDate: DateKey | null;
  selectedTemplateId: EntityId | null;
}

/* =========================================================
   Main schedule state
========================================================= */

export interface ScheduleState {
  userId: UserId | null;
  cache: ScheduleCache;
  selection: ScheduleSelection;
  mutations: ScheduleMutationMap;
  initialized: boolean;
  initializing: boolean;
  error: ScheduleError | null;
}

/* =========================================================
   Resource loading options
========================================================= */

export interface ScheduleLoadOptions {
  force?: boolean;
}

/* =========================================================
   Date range
========================================================= */

export interface ScheduleDateRange {
  startDate: DateKey;
  endDate: DateKey;
}

/* =========================================================
   Cache invalidation
========================================================= */

export type ScheduleCacheTarget =
  | {
      type: "templates";
    }
  | {
      type: "assignments";
    }
  | {
      type: "overrides";
      dateKey?: DateKey;
    }
  | {
      type: "daily-records";
      dateKey?: DateKey;
    }
  | {
      type: "all";
    };

/* =========================================================
   Daily schedule hook result
========================================================= */

export interface DailyScheduleState {
  dateKey: DateKey;
  schedule: ResolvedDailySchedule | null;
  record: DailyScheduleRecord | null;
  override: ScheduleOverride | null;
  statistics: DailyScheduleStatistics | null;

  loading: boolean;
  refreshing: boolean;
  saving: boolean;
  ready: boolean;
  hasRecord: boolean;
  isEmpty: boolean;
  isFinalized: boolean;

  error: ScheduleError | null;
}

/* =========================================================
   Weekly schedule hook result
========================================================= */

export interface WeeklyScheduleState {
  startDate: DateKey;
  endDate: DateKey;
  schedule: WeeklySchedule | null;

  loading: boolean;
  refreshing: boolean;
  ready: boolean;

  error: ScheduleError | null;
}

/* =========================================================
   Activity progress actions
========================================================= */

export interface ScheduleProgressActions {
  updateProgress: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    changes: UpdateScheduleActivityProgressInput
  ) => Promise<DailyScheduleRecord>;

  setStatus: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    status: ActivityStatus
  ) => Promise<DailyScheduleRecord>;

  start: (
    dateKey: DateKey,
    occurrenceId: EntityId
  ) => Promise<DailyScheduleRecord>;

  complete: (
    dateKey: DateKey,
    occurrenceId: EntityId
  ) => Promise<DailyScheduleRecord>;

  partiallyComplete: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    percentage: number
  ) => Promise<DailyScheduleRecord>;

  skip: (
    dateKey: DateKey,
    occurrenceId: EntityId
  ) => Promise<DailyScheduleRecord>;

  cancel: (
    dateKey: DateKey,
    occurrenceId: EntityId
  ) => Promise<DailyScheduleRecord>;

  reset: (
    dateKey: DateKey,
    occurrenceId: EntityId
  ) => Promise<DailyScheduleRecord>;

  updateNotes: (
    dateKey: DateKey,
    notes: string
  ) => Promise<DailyScheduleRecord>;
}

/* =========================================================
   Schedule context contract
========================================================= */

export interface ScheduleContextValue {
  state: ScheduleState;

  enabled: boolean;
  availability: ScheduleAvailability;

  templates: ScheduleTemplate[];
  assignments: ScheduleAssignment[];

  loading: boolean;
  saving: boolean;
  ready: boolean;
  error: ScheduleError | null;

  executeMutation: ExecuteScheduleMutation;

  loadTemplates: (
    options?: ScheduleLoadOptions
  ) => Promise<ScheduleTemplate[]>;

  loadAssignments: (
    options?: ScheduleLoadOptions
  ) => Promise<ScheduleAssignment[]>;

  loadOverride: (
    dateKey: DateKey,
    options?: ScheduleLoadOptions
  ) => Promise<ScheduleOverride | null>;

  loadDailyRecord: (
    dateKey: DateKey,
    options?: ScheduleLoadOptions
  ) => Promise<DailyScheduleRecord | null>;

  loadDateRange: (
    range: ScheduleDateRange,
    options?: ScheduleLoadOptions
  ) => Promise<void>;

  loadDailyRecordRange: (
    range: ScheduleDateRange,
    options?: ScheduleLoadOptions
  ) => Promise<void>;

  refresh: () => Promise<void>;

  invalidateCache: (
    target: ScheduleCacheTarget
  ) => void;

  setActiveView: (
    view: ScheduleViewId
  ) => void;

  setSelectedDate: (
    dateKey: DateKey
  ) => void;

  setSelectedTemplate: (
    templateId: EntityId | null
  ) => void;

  clearError: () => void;
}