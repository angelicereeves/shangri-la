import {
  habitSchema,
  habitRevisionSchema,
  habitRecordSchema,
  habitDateKeySchema,
  habitExpectedVersionSchema,
  saveHabitRecordSchema,
  validateHabitRecordValue,
} from "@/lib/validation/habits";

import {
  getHabitRevisionForDate,
  getHabitRevisionById,
  validateHabitRevisionHistory,
  hasHabitTrackingChanged,
  hasHabitRecurrenceChanged,
} from "./revisions";

import { getHabitRevisionEligibility } from "./recurrence";

import { HabitRecordIntegrityError } from "@/lib/errors/habitRecordErrors";
import { parseHabitRecord } from "@/lib/validation/parseHabitRecord";
import { createHabitRecordId } from "@/lib/utils/habitIdentifiers";

import type { DateKey, EntityId } from "@/types/common";

import type {
  Habit,
  HabitRevision,
  HabitRecord,
  SaveHabitRecordInput,
} from "@/types/habits";

/* =========================================================
   Errors
========================================================= */

export class HabitRecordEligibilityError extends Error {
  readonly dateKey: DateKey;
  readonly reason: string;

  constructor(dateKey: DateKey, reason: string) {
    super(
      `A habit record cannot be saved for ${dateKey}: ${reason}.`
    );

    this.name = "HabitRecordEligibilityError";
    this.dateKey = dateKey;
    this.reason = reason;
  }
}

export { HabitRecordIntegrityError } from "@/lib/errors/habitRecordErrors";

export class HabitRecordConflictError extends Error {
  constructor(
    message = "This habit record has changed. Refresh before trying again."
  ) {
    super(message);

    this.name = "HabitRecordConflictError";
  }
}

/* =========================================================
   Types
========================================================= */

export interface ResolveHabitRecordRevisionInput {
  habit: Habit;
  revisions: readonly HabitRevision[];
  dateKey: DateKey;
  today: DateKey;
}

export interface BuildHabitRecordInput {
  habit: Habit;
  revisions: readonly HabitRevision[];
  input: SaveHabitRecordInput;
  today: DateKey;
  timestamp: string;
}

export interface PlanHabitRecordSaveInput
  extends BuildHabitRecordInput {
  existingRecord: HabitRecord | null;
  expectedVersion: number | null;
}

export interface CreatedHabitRecordPlan {
  changed: true;
  operation: "create";
  record: HabitRecord;
  revision: HabitRevision;
}

export interface UpdatedHabitRecordPlan {
  changed: true;
  operation: "update";
  record: HabitRecord;
  revision: HabitRevision;
}

export interface UnchangedHabitRecordPlan {
  changed: false;
  operation: "unchanged";
  record: HabitRecord;
  revision: HabitRevision;
}

export type HabitRecordSavePlan =
  | CreatedHabitRecordPlan
  | UpdatedHabitRecordPlan
  | UnchangedHabitRecordPlan;

/* =========================================================
   Record Identity
========================================================= */

export function buildHabitRecordId(
  habitId: EntityId,
  dateKey: DateKey
): EntityId {
  return createHabitRecordId(habitId, dateKey);
}

/* =========================================================
   Historical Revision Resolution
========================================================= */

export function resolveHabitRecordRevision(
  parameters: ResolveHabitRecordRevisionInput
): HabitRevision {
  const habit = habitSchema.parse(parameters.habit);

  const dateKey = habitDateKeySchema.parse(
    parameters.dateKey
  );

  const today = habitDateKeySchema.parse(
    parameters.today
  );

  if (dateKey > today) {
    throw new HabitRecordEligibilityError(
      dateKey,
      "future"
    );
  }

  const revisions = validateHabitRevisionHistory(
    habit,
    parameters.revisions
  );

  const revision = getHabitRevisionForDate(
    revisions,
    dateKey
  );

  if (!revision) {
    throw new HabitRecordEligibilityError(
      dateKey,
      "before-revision"
    );
  }

  const eligibility = getHabitRevisionEligibility(
    revision,
    dateKey,
    today
  );

  if (!eligibility.eligible) {
    throw new HabitRecordEligibilityError(
      dateKey,
      eligibility.reason
    );
  }

  return revision;
}

/* =========================================================
   Record Identity Validation
========================================================= */

export function assertHabitRecordOwnership(
  record: HabitRecord,
  habit: Habit,
  dateKey: DateKey
): void {
  const validatedRecord =
    parseHabitRecord(record);

  const validatedHabit = habitSchema.parse(habit);

  const validatedDateKey =
    habitDateKeySchema.parse(dateKey);

  const expectedId = buildHabitRecordId(
    validatedHabit.id,
    validatedDateKey
  );

  if (validatedRecord.id !== expectedId) {
    throw new HabitRecordIntegrityError(
      "The habit record identifier is invalid."
    );
  }

  if (
    validatedRecord.userId !== validatedHabit.userId
  ) {
    throw new HabitRecordIntegrityError(
      "The habit record belongs to another user."
    );
  }

  if (
    validatedRecord.habitId !== validatedHabit.id
  ) {
    throw new HabitRecordIntegrityError(
      "The habit record belongs to another habit."
    );
  }

  if (
    validatedRecord.dateKey !== validatedDateKey
  ) {
    throw new HabitRecordIntegrityError(
      "The habit record belongs to another date."
    );
  }
}

/* =========================================================
   Historical Record Compatibility
========================================================= */

export function assertExistingHabitRecordCompatibility(
  record: HabitRecord,
  habit: Habit,
  revisions: readonly HabitRevision[],
  effectiveRevision: HabitRevision,
  dateKey: DateKey
): void {
  assertHabitRecordOwnership(
    record,
    habit,
    dateKey
  );

  const validatedRevision =
    habitRevisionSchema.parse(effectiveRevision);

  if (
    validatedRevision.habitId !== habit.id ||
    validatedRevision.userId !== habit.userId
  ) {
    throw new HabitRecordIntegrityError(
      "The effective revision belongs to another habit."
    );
  }

  if (validatedRevision.effectiveFrom > dateKey) {
    throw new HabitRecordIntegrityError(
      "The effective revision begins after the record date."
    );
  }

  const originalRevisionCandidate = getHabitRevisionById(
    revisions,
    record.habitRevisionId
  );

  if (!originalRevisionCandidate) {
    throw new HabitRecordIntegrityError(
      "The original habit record revision is missing."
    );
  }

  const originalRevision =
    habitRevisionSchema.parse(originalRevisionCandidate);

  if (
    originalRevision.habitId !== habit.id ||
    originalRevision.userId !== habit.userId
  ) {
    throw new HabitRecordIntegrityError(
      "The original revision belongs to another habit."
    );
  }

  if (originalRevision.effectiveFrom > dateKey) {
    throw new HabitRecordIntegrityError(
      "The original revision begins after the record date."
    );
  }

  if (
    record.timezone !== originalRevision.timezone
  ) {
    throw new HabitRecordIntegrityError(
      "The habit record timezone does not match its original revision."
    );
  }

  if (
    originalRevision.timezone !==
    validatedRevision.timezone
  ) {
    throw new HabitRecordIntegrityError(
      "The historical habit record timezone is incompatible."
    );
  }

  if (
    hasHabitTrackingChanged(
      originalRevision,
      validatedRevision
    )
  ) {
    throw new HabitRecordIntegrityError(
      "The historical habit record tracking configuration is incompatible."
    );
  }

  if (
    hasHabitRecurrenceChanged(
      originalRevision,
      validatedRevision
    )
  ) {
    throw new HabitRecordIntegrityError(
      "The historical habit record recurrence is incompatible."
    );
  }

  const applicableRevision = getHabitRevisionForDate(
    revisions,
    dateKey
  );

  if (!applicableRevision || applicableRevision.id !== validatedRevision.id) {
    throw new HabitRecordIntegrityError(
      "The effective revision does not match the revision history for the record date."
    );
  }

  const historicalRevision = habitRevisionSchema.parse(applicableRevision);

  if (JSON.stringify(historicalRevision) !== JSON.stringify(validatedRevision)) {
    throw new HabitRecordIntegrityError(
      "The effective revision snapshot does not match the revision history."
    );
  }

  validateHabitRecordValue(
    record.value,
    originalRevision.tracking
  );
}

/* =========================================================
   Optimistic Concurrency
========================================================= */

export function assertHabitRecordExpectedVersion(
  existingRecord: HabitRecord | null,
  expectedVersion: number | null
): void {
  if (expectedVersion !== null) {
    habitExpectedVersionSchema.parse(
      expectedVersion
    );
  }

  if (!existingRecord) {
    if (expectedVersion !== null) {
      throw new HabitRecordConflictError(
        "The habit record no longer exists."
      );
    }

    return;
  }

  const record = habitRecordSchema.parse(
    existingRecord
  );

  if (expectedVersion === null) {
    throw new HabitRecordConflictError(
      "A habit record already exists for this date."
    );
  }

  if (record.version !== expectedVersion) {
    throw new HabitRecordConflictError();
  }
}

/* =========================================================
   Record Change Detection
========================================================= */

export function hasHabitRecordChanged(
  existingRecord: HabitRecord,
  input: SaveHabitRecordInput
): boolean {
  const record = habitRecordSchema.parse(
    existingRecord
  );

  const validatedInput =
    saveHabitRecordSchema.parse(input);

  if (
    record.habitId !== validatedInput.habitId ||
    record.dateKey !== validatedInput.dateKey
  ) {
    throw new HabitRecordIntegrityError(
      "The record and save input refer to different check-ins."
    );
  }

  return (
    record.value !== validatedInput.value ||
    record.notes !== validatedInput.notes ||
    record.source !== validatedInput.source
  );
}

/* =========================================================
   New Record Construction
========================================================= */

export function buildNewHabitRecord(
  parameters: BuildHabitRecordInput
): HabitRecord {
  const habit = habitSchema.parse(
    parameters.habit
  );

  const input = saveHabitRecordSchema.parse(
    parameters.input
  );

  if (input.habitId !== habit.id) {
    throw new HabitRecordIntegrityError(
      "The save input belongs to another habit."
    );
  }

  const revision = resolveHabitRecordRevision({
    habit,
    revisions: parameters.revisions,
    dateKey: input.dateKey,
    today: parameters.today,
  });

  const value = validateHabitRecordValue(
    input.value,
    revision.tracking
  );

  return habitRecordSchema.parse({
    id: buildHabitRecordId(
      habit.id,
      input.dateKey
    ),

    userId: habit.userId,

    habitId: habit.id,

    habitRevisionId: revision.id,

    dateKey: input.dateKey,

    timezone: revision.timezone,

    value,

    notes: input.notes,

    source: input.source,

    version: 1,

    createdAt: parameters.timestamp,

    updatedAt: parameters.timestamp,
  });
}

/* =========================================================
   Record Save Planning
========================================================= */

export function planHabitRecordSave(
  parameters: PlanHabitRecordSaveInput
): HabitRecordSavePlan {
  const habit = habitSchema.parse(
    parameters.habit
  );

  const input = saveHabitRecordSchema.parse(
    parameters.input
  );

  const today = habitDateKeySchema.parse(
    parameters.today
  );

  if (input.habitId !== habit.id) {
    throw new HabitRecordIntegrityError(
      "The save input belongs to another habit."
    );
  }

  const existingRecord = parameters.existingRecord
    ? habitRecordSchema.parse(
        parameters.existingRecord
      )
    : null;

  assertHabitRecordExpectedVersion(
    existingRecord,
    parameters.expectedVersion
  );

  const revisions = validateHabitRevisionHistory(
    habit,
    parameters.revisions
  );

  const revision = resolveHabitRecordRevision({
    habit,
    revisions,
    dateKey: input.dateKey,
    today,
  });

  const value = validateHabitRecordValue(
    input.value,
    revision.tracking
  );

  /* -------------------------------------------------------
     Create
  ------------------------------------------------------- */

  if (!existingRecord) {
    const record = buildNewHabitRecord({
      habit,
      revisions,
      input,
      today,
      timestamp: parameters.timestamp,
    });

    return {
      changed: true,
      operation: "create",
      record,
      revision,
    };
  }

  /* -------------------------------------------------------
     Validate Existing Record
  ------------------------------------------------------- */

  assertExistingHabitRecordCompatibility(
    existingRecord,
    habit,
    revisions,
    revision,
    input.dateKey
  );

  /* -------------------------------------------------------
     Unchanged Record
  ------------------------------------------------------- */

  if (
    !hasHabitRecordChanged(
      existingRecord,
      input
    )
  ) {
    return {
      changed: false,
      operation: "unchanged",
      record: existingRecord,
      revision,
    };
  }

  /* -------------------------------------------------------
     Update
  ------------------------------------------------------- */

  if (
    existingRecord.version >=
    Number.MAX_SAFE_INTEGER
  ) {
    throw new HabitRecordIntegrityError(
      "The habit record version cannot be incremented."
    );
  }

  const updatedRecord = habitRecordSchema.parse({
    ...existingRecord,

    value,

    notes: input.notes,

    source: input.source,

    version: existingRecord.version + 1,

    updatedAt: parameters.timestamp,
  });

  return {
    changed: true,
    operation: "update",
    record: updatedRecord,
    revision,
  };
}