import type { DateKey } from "@/types/common";

import type {
  HabitDailyProgress,
  HabitProgressStatus,
  HabitRecord,
  HabitRevision,
  HabitTracking,
  HabitWeeklyProgress,
} from "@/types/habits";

import {
  habitDateKeySchema,
  validateHabitRecordValue,
} from "@/lib/validation/habits";

import {
  getHabitWeekRange,
  enumerateHabitDates,
} from "./calendar";

import {
  getHabitRecurrenceWeekStart,
  isWeeklyHabitRecurrence,
} from "./recurrence";

import {
  getHistoricalHabitEligibility,
  getHabitRevisionForDate,
  hasHabitTrackingChanged,
  hasHabitRecurrenceChanged,
} from "./revisions";

/* =========================================================
   Tracking targets
========================================================= */

export function getHabitTrackingTarget(
  tracking: HabitTracking
): number {
  switch (tracking.type) {
    case "boolean":
      return 1;

    case "quantity":
    case "duration":
    case "limit":
      return tracking.target;
  }
}

/* =========================================================
   Percentage normalization
========================================================= */

export function normalizeHabitPercentage(
  percentage: number
): number {
  if (!Number.isFinite(percentage)) {
    return 0;
  }

  return Math.round(
    Math.min(
      100,
      Math.max(0, percentage)
    ) * 100
  ) / 100;
}

/* =========================================================
   Tracking completion
========================================================= */

export function isHabitTrackingCompleted(
  tracking: HabitTracking,
  value: number | null
): boolean {
  if (value === null) {
    return false;
  }

  const validatedValue =
    validateHabitRecordValue(
      value,
      tracking
    );

  switch (tracking.type) {
    case "boolean":
      return validatedValue === 1;

    case "quantity":
    case "duration":
      return validatedValue >= tracking.target;

    case "limit":
      return validatedValue <= tracking.target;
  }
}

/* =========================================================
   Tracking percentage

   Limit habits use binary progress because staying
   within a limit represents success rather than
   accumulation toward a target.
========================================================= */

export function getHabitTrackingPercentage(
  tracking: HabitTracking,
  value: number | null
): number | null {
  if (value === null) {
    return null;
  }

  const validatedValue =
    validateHabitRecordValue(
      value,
      tracking
    );

  switch (tracking.type) {
    case "boolean":
      return validatedValue === 1
        ? 100
        : 0;

    case "quantity":
    case "duration":
      return normalizeHabitPercentage(
        (validatedValue / tracking.target) * 100
      );

    case "limit":
      return validatedValue <= tracking.target
        ? 100
        : 0;
  }
}

/* =========================================================
   Find a daily record
========================================================= */

export function getHabitRecordForDate(
  records: readonly HabitRecord[],
  habitId: string,
  dateKey: DateKey
): HabitRecord | null {
  habitDateKeySchema.parse(dateKey);

  const matchingRecords = records.filter(
    (record) =>
      record.habitId === habitId &&
      record.dateKey === dateKey
  );

  if (matchingRecords.length > 1) {
    throw new Error(
      "Multiple habit records exist for the same date."
    );
  }

  return matchingRecords[0] ?? null;
}

/* =========================================================
   Validate historical record compatibility
========================================================= */

export function assertHabitRecordCompatibility(
  record: HabitRecord,
  revision: HabitRevision,
  dateKey: DateKey
): void {
  if (
    record.habitId !== revision.habitId ||
    record.userId !== revision.userId ||
    record.dateKey !== dateKey
  ) {
    throw new Error(
      "Habit record identity is inconsistent."
    );
  }

  if (
    record.timezone !== revision.timezone
  ) {
    throw new Error(
      "Habit record timezone is inconsistent."
    );
  }

  validateHabitRecordValue(
    record.value,
    revision.tracking
  );
}

/* =========================================================
   Resolve a record's historical revision

   Presentation-only revisions may supersede the
   original revision without invalidating a record.
========================================================= */

function resolveRecordRevision(
  record: HabitRecord,
  effectiveRevision: HabitRevision,
  revisions: readonly HabitRevision[]
): HabitRevision {
  const originalRevision = revisions.find(
    (revision) =>
      revision.id === record.habitRevisionId
  );

  if (!originalRevision) {
    throw new Error(
      "The habit record's historical revision is missing."
    );
  }

  assertHabitRecordCompatibility(
    record,
    originalRevision,
    record.dateKey
  );

  if (
    originalRevision.effectiveFrom >
    record.dateKey
  ) {
    throw new Error(
      "The habit record references a future revision."
    );
  }

  if (
    hasHabitTrackingChanged(
      originalRevision,
      effectiveRevision
    ) ||
    hasHabitRecurrenceChanged(
      originalRevision,
      effectiveRevision
    ) ||
    originalRevision.timezone !==
      effectiveRevision.timezone
  ) {
    throw new Error(
      "The habit record references an incompatible revision."
    );
  }

  return originalRevision;
}

/* =========================================================
   Daily progress status
========================================================= */

export function getHabitDailyProgressStatus(
  tracking: HabitTracking,
  value: number | null,
  dateKey: DateKey,
  today: DateKey
): HabitProgressStatus {
  habitDateKeySchema.parse(dateKey);
  habitDateKeySchema.parse(today);

  if (dateKey > today) {
    return "not-scheduled";
  }

  if (
    isHabitTrackingCompleted(
      tracking,
      value
    )
  ) {
    return "completed";
  }

  if (dateKey < today) {
    return "missed";
  }

  if (value === null) {
    return "pending";
  }

  return "in-progress";
}

/* =========================================================
   Daily progress parameters
========================================================= */

export interface CalculateHabitDailyProgressInput {
  habitId: string;

  revisions: readonly HabitRevision[];

  records: readonly HabitRecord[];

  dateKey: DateKey;

  today: DateKey;
}

/* =========================================================
   Calculate daily habit progress
========================================================= */

export function calculateHabitDailyProgress(
  input: CalculateHabitDailyProgressInput
): HabitDailyProgress {
  const {
    habitId,
    revisions,
    records,
    dateKey,
    today,
  } = input;

  const habitRevisions = revisions.filter(
    (revision) =>
      revision.habitId === habitId
  );

  const eligibility =
    getHistoricalHabitEligibility(
      habitRevisions,
      dateKey,
      today
    );

  const revision = eligibility.revision;

  const record = getHabitRecordForDate(
    records,
    habitId,
    dateKey
  );

  if (record && revision) {
    resolveRecordRevision(
      record,
      revision,
      habitRevisions
    );
  }

  if (!eligibility.eligible || !revision) {
    let status: HabitProgressStatus =
      "not-scheduled";

    if (eligibility.reason === "paused") {
      status = "paused";
    }

    if (eligibility.reason === "archived") {
      status = "archived";
    }

    return {
      habitId,

      habitRevisionId:
        revision?.id ?? null,

      dateKey,

      eligible: false,

      status,

      value: record?.value ?? null,

      target: null,

      progressPercentage: null,

      record,
    };
  }

  const value = record?.value ?? null;

  const tracking = revision.tracking;

  /*
   * Weekly-total habits accumulate contributions
   * throughout the week. Individual days are not
   * evaluated against the entire weekly target.
   */

  if (
    revision.recurrence.type === "weekly-total"
  ) {
    return {
      habitId,

      habitRevisionId: revision.id,

      dateKey,

      eligible: true,

      status:
        record !== null
          ? "in-progress"
          : "pending",

      value,

      target: null,

      progressPercentage: null,

      record,
    };
  }

  /*
   * Weekly-frequency habits count successful days,
   * but an unsuccessful individual day does not
   * automatically constitute a failed week.
   */

  const status =
    revision.recurrence.type === "weekly-frequency"
      ? isHabitTrackingCompleted(tracking, value)
        ? "completed"
        : value !== null
          ? "in-progress"
          : "pending"
      : getHabitDailyProgressStatus(
          tracking,
          value,
          dateKey,
          today
        );

  return {
    habitId,

    habitRevisionId: revision.id,

    dateKey,

    eligible: true,

    status,

    value,

    target: getHabitTrackingTarget(
      tracking
    ),

    progressPercentage:
      getHabitTrackingPercentage(
        tracking,
        value
      ),

    record,
  };
}

/* =========================================================
   Calculate progress across a date range
========================================================= */

export interface CalculateHabitProgressRangeInput {
  habitId: string;

  revisions: readonly HabitRevision[];

  records: readonly HabitRecord[];

  startDate: DateKey;

  endDate: DateKey;

  today: DateKey;
}

export function calculateHabitProgressRange(
  input: CalculateHabitProgressRangeInput
): HabitDailyProgress[] {
  return enumerateHabitDates(
    input.startDate,
    input.endDate
  ).map((dateKey) =>
    calculateHabitDailyProgress({
      habitId: input.habitId,

      revisions: input.revisions,

      records: input.records,

      dateKey,

      today: input.today,
    })
  );
}

/* =========================================================
   Weekly progress parameters
========================================================= */

export interface CalculateHabitWeeklyProgressInput {
  habitId: string;

  revisions: readonly HabitRevision[];

  records: readonly HabitRecord[];

  dateKey: DateKey;

  today: DateKey;
}

/* =========================================================
   Calculate weekly habit progress

   Weekly frequency:
   Count successful eligible days.

   Weekly total:
   Sum recorded values across eligible days.
========================================================= */

export function calculateHabitWeeklyProgress(
  input: CalculateHabitWeeklyProgressInput
): HabitWeeklyProgress | null {
  const {
    habitId,
    revisions,
    records,
    dateKey,
    today,
  } = input;

  habitDateKeySchema.parse(dateKey);
  habitDateKeySchema.parse(today);

  const habitRevisions = revisions.filter(
    (revision) =>
      revision.habitId === habitId
  );

  const referenceRevision =
    getHabitRevisionForDate(
      habitRevisions,
      dateKey
    );

  if (
    !referenceRevision ||
    !isWeeklyHabitRecurrence(
      referenceRevision.recurrence
    )
  ) {
    return null;
  }

  const recurrence =
    referenceRevision.recurrence;

  const tracking =
    referenceRevision.tracking;

  const weekStartsOn =
    getHabitRecurrenceWeekStart(
      recurrence
    );

  const range = getHabitWeekRange(
    dateKey,
    weekStartsOn
  );

  const dates = enumerateHabitDates(
    range.startDate,
    range.endDate
  );

  let eligibleDays = 0;

  let recordedDays = 0;

  let completedDays = 0;

  let totalValue = 0;

  for (const day of dates) {
    const eligibility =
      getHistoricalHabitEligibility(
        habitRevisions,
        day
      );

    const revision =
      eligibility.revision;

    if (
      !eligibility.eligible ||
      !revision
    ) {
      continue;
    }

    if (
      hasHabitTrackingChanged(
        referenceRevision,
        revision
      ) ||
      hasHabitRecurrenceChanged(
        referenceRevision,
        revision
      ) ||
      referenceRevision.timezone !==
        revision.timezone
    ) {
      continue;
    }

    eligibleDays += 1;

    if (day > today) {
      continue;
    }

    const record = getHabitRecordForDate(
      records,
      habitId,
      day
    );

    if (!record) {
      continue;
    }

    resolveRecordRevision(
      record,
      revision,
      habitRevisions
    );

    recordedDays += 1;

    totalValue += record.value;

    if (
      recurrence.type === "weekly-frequency" &&
      isHabitTrackingCompleted(
        revision.tracking,
        record.value
      )
    ) {
      completedDays += 1;
    }
  }

  const finalized =
    today > range.endDate;

  let target = 0;

  let completed = false;

  let progressPercentage:
    number | null = null;

  if (
    recurrence.type === "weekly-frequency"
  ) {
    target = recurrence.targetDays;

    if (eligibleDays > 0) {
      completed =
        completedDays >= target;

      progressPercentage =
        normalizeHabitPercentage(
          (completedDays / target) * 100
        );
    }
  }

  if (
    recurrence.type === "weekly-total"
  ) {
    target = getHabitTrackingTarget(
      tracking
    );

    if (eligibleDays > 0) {
      if (tracking.type === "limit") {
        /*
         * Weekly limit success requires explicit
         * records for every eligible day.
         */

        const exceededLimit =
          totalValue > target;

        completed =
          finalized &&
          recordedDays === eligibleDays &&
          !exceededLimit;

        progressPercentage =
          exceededLimit
            ? 0
            : completed
              ? 100
              : null;
      } else {
        completed =
          recordedDays > 0 &&
          totalValue >= target;

        progressPercentage =
          normalizeHabitPercentage(
            (totalValue / target) * 100
          );
      }
    }
  }

  return {
    habitId,

    weekStart: range.startDate,

    weekEnd: range.endDate,

    eligibleDays,

    recordedDays,

    completedDays,

    totalValue,

    target,

    progressPercentage,

    completed,

    finalized,
  };
}