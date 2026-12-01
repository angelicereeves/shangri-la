import type {
  EntityId,
} from "@/types/common";

import type {
  DailyActivityRecord,
  DailyScheduleRecord,
  ResolvedScheduleActivity,
  ResolvedDailySchedule,
} from "@/types/schedule";

import type {
  RemovedDailyActivityRecord,
} from "@/types/scheduleReconciliation";

import {
  ScheduleReconciliationError,
} from "./reconciliationErrors";

/* =========================================================
   Activity matching types
========================================================= */

export type ActivityMatchSource =
  | "active"
  | "removed"
  | "new";

export interface ScheduleActivityMatch {
  occurrenceId: EntityId;

  source: ActivityMatchSource;

  previous?: DailyActivityRecord;

  removedRecord?: RemovedDailyActivityRecord;

  next: ResolvedScheduleActivity;

  changed: boolean;
}

export interface ScheduleActivityMatchingResult {
  matches: ScheduleActivityMatch[];

  unmatchedActive: DailyActivityRecord[];

  unmatchedRemoved: RemovedDailyActivityRecord[];
}

/* =========================================================
   Normalize values for deterministic comparison
========================================================= */

function normalizeComparableValue(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeComparableValue);
  }

  if (
    value !== null &&
    typeof value === "object"
  ) {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([first], [second]) =>
        first.localeCompare(second)
      )
      .map(([key, item]) => [
        key,
        normalizeComparableValue(item),
      ]);

    return Object.fromEntries(entries);
  }

  return value;
}

/* =========================================================
   Compare schedule activities
========================================================= */

export function areScheduleActivitiesEqual(
  first: ResolvedScheduleActivity,
  second: ResolvedScheduleActivity
): boolean {
  // Timestamp-only differences do not represent
  // meaningful changes to the scheduled activity.

  const comparableFirst = {
    ...first,

    createdAt: undefined,

    updatedAt: undefined,
  };

  const comparableSecond = {
    ...second,

    createdAt: undefined,

    updatedAt: undefined,
  };

  return (
    JSON.stringify(
      normalizeComparableValue(comparableFirst)
    ) ===
    JSON.stringify(
      normalizeComparableValue(comparableSecond)
    )
  );
}

/* =========================================================
   Create an occurrence index
========================================================= */

function createOccurrenceIndex<T>(
  items: readonly T[],
  getOccurrenceId: (item: T) => EntityId
): Map<EntityId, T> {
  const index = new Map<EntityId, T>();

  for (const item of items) {
    const occurrenceId = getOccurrenceId(item);

    if (index.has(occurrenceId)) {
      throw new ScheduleReconciliationError(
        "duplicate-occurrence",

        `Duplicate activity occurrence: ${occurrenceId}`
      );
    }

    index.set(occurrenceId, item);
  }

  return index;
}

/* =========================================================
   Index active activity records
========================================================= */

export function indexActiveActivityRecords(
  record: DailyScheduleRecord
): Map<EntityId, DailyActivityRecord> {
  return createOccurrenceIndex(
    record.activities,

    (item) => item.activity.occurrenceId
  );
}

/* =========================================================
   Index removed activity records
========================================================= */

export function indexRemovedActivityRecords(
  record: DailyScheduleRecord
): Map<EntityId, RemovedDailyActivityRecord> {
  return createOccurrenceIndex(
    record.removedActivities ?? [],

    (item) => item.record.activity.occurrenceId
  );
}

/* =========================================================
   Index proposed schedule activities
========================================================= */

export function indexResolvedActivities(
  schedule: ResolvedDailySchedule
): Map<EntityId, ResolvedScheduleActivity> {
  return createOccurrenceIndex(
    schedule.activities,

    (activity) => activity.occurrenceId
  );
}

/* =========================================================
   Validate matching inputs
========================================================= */

function validateMatchingInputs(
  record: DailyScheduleRecord,
  schedule: ResolvedDailySchedule
): void {
  if (record.dateKey !== schedule.dateKey) {
    throw new ScheduleReconciliationError(
      "date-mismatch",

      "The proposed schedule does not match the daily record date."
    );
  }

  if (record.timezone !== schedule.timezone) {
    throw new ScheduleReconciliationError(
      "timezone-mismatch",

      "The proposed schedule does not match the daily record timezone."
    );
  }
}

/* =========================================================
   Match proposed activities against existing records
========================================================= */

export function matchScheduleActivities(
  record: DailyScheduleRecord,
  schedule: ResolvedDailySchedule
): ScheduleActivityMatchingResult {
  validateMatchingInputs(record, schedule);

  const activeIndex =
    indexActiveActivityRecords(record);

  const removedIndex =
    indexRemovedActivityRecords(record);

  const proposedIndex =
    indexResolvedActivities(schedule);

  /* -------------------------------------------------------
     Protect against ambiguous historical identities
  ------------------------------------------------------- */

  for (const occurrenceId of activeIndex.keys()) {
    if (removedIndex.has(occurrenceId)) {
      throw new ScheduleReconciliationError(
        "duplicate-occurrence",

        "An activity cannot exist in both the active schedule and removed activity history."
      );
    }
  }

  const matches: ScheduleActivityMatch[] = [];

  /* -------------------------------------------------------
     Match activities in proposed schedule order
  ------------------------------------------------------- */

  for (const next of schedule.activities) {
    const occurrenceId = next.occurrenceId;

    const active = activeIndex.get(
      occurrenceId
    );

    if (active) {
      matches.push({
        occurrenceId,

        source: "active",

        previous: active,

        next,

        changed: !areScheduleActivitiesEqual(
          active.activity,
          next
        ),
      });

      continue;
    }

    const removed = removedIndex.get(
      occurrenceId
    );

    if (removed) {
      matches.push({
        occurrenceId,

        source: "removed",

        previous: removed.record,

        removedRecord: removed,

        next,

        changed: true,
      });

      continue;
    }

    matches.push({
      occurrenceId,

      source: "new",

      next,

      changed: true,
    });
  }

  /* -------------------------------------------------------
     Identify active activities absent from the proposal
  ------------------------------------------------------- */

  const unmatchedActive =
    record.activities.filter(
      (item) =>
        !proposedIndex.has(
          item.activity.occurrenceId
        )
    );

  /* -------------------------------------------------------
     Identify historical activities that remain removed
  ------------------------------------------------------- */

  const unmatchedRemoved = (
    record.removedActivities ?? []
  ).filter(
    (item) =>
      !proposedIndex.has(
        item.record.activity.occurrenceId
      )
  );

  return {
    matches,

    unmatchedActive,

    unmatchedRemoved,
  };
}