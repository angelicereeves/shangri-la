import {
  createHabitSchema,
  updateHabitSchema,
  habitSchema,
  habitDateKeySchema,
  habitEntityIdSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  extractHabitConfiguration,
  getHabitConfigurationChanges,
  getLatestHabitRevision,
  getNextHabitRevisionNumber,
  getHabitStructuralRevisionDate,
  createHabitRevisionSnapshot,
  validateHabitRevisionHistory,
  type HabitConfigurationChanges,
} from "./revisions";

import {
  isWeeklyHabitRecurrence,
  getHabitRecurrenceWeekStart,
} from "./recurrence";

import {
  getHabitWeekEnd,
  shiftHabitDate,
} from "./calendar";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  Habit,
  HabitConfiguration,
  HabitRevision,
  UpdateHabitInput,
} from "@/types/habits";

/* =========================================================
   Configuration update errors
========================================================= */

export class HabitUpdateConflictError extends Error {
  constructor() {
    super(
      "This habit has changed since it was opened. " +
        "Refresh the habit before attempting another update."
    );

    this.name = "HabitUpdateConflictError";
  }
}

export class HabitPendingRevisionError extends Error {
  readonly effectiveFrom: DateKey;

  constructor(effectiveFrom: DateKey) {
    super(
      `This habit already has changes scheduled for ` +
        `${effectiveFrom}. Wait until those changes ` +
        "become effective before editing it again."
    );

    this.name = "HabitPendingRevisionError";
    this.effectiveFrom = effectiveFrom;
  }
}

export class HabitUnsupportedTransitionError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "HabitUnsupportedTransitionError";
  }
}

/* =========================================================
   Update planning contracts
========================================================= */

export interface PlanHabitUpdateInput {
  habit: Habit;

  revisions: readonly HabitRevision[];

  updates: UpdateHabitInput;

  expectedVersion: number;

  revisionId: EntityId;

  today: DateKey;

  timestamp: string;
}

export interface UnchangedHabitUpdate {
  changed: false;

  habit: Habit;

  revision: null;

  effectiveFrom: null;

  changes: HabitConfigurationChanges;
}

export interface ChangedHabitUpdate {
  changed: true;

  habit: Habit;

  revision: HabitRevision;

  effectiveFrom: DateKey;

  changes: HabitConfigurationChanges;
}

export type HabitUpdatePlan =
  | UnchangedHabitUpdate
  | ChangedHabitUpdate;

/* =========================================================
   Merge configuration updates

   Undefined optional values are ignored. Null values
   remain meaningful for nullable configuration fields.
========================================================= */

export function mergeHabitConfigurationUpdates(
  habit: HabitConfiguration,
  updates: UpdateHabitInput
): HabitConfiguration {
  const configuration =
    extractHabitConfiguration(habit);

  const validatedUpdates =
    updateHabitSchema.parse(updates);

  const definedUpdates = Object.fromEntries(
    Object.entries(validatedUpdates).filter(
      ([, value]) => value !== undefined
    )
  );

  return createHabitSchema.parse({
    ...configuration,
    ...definedUpdates,
  });
}

/* =========================================================
   Resolve pending configuration revision

   The initial revision of a future habit does not
   prevent editing that habit before its starting date.
========================================================= */

export function getPendingHabitRevision(
  revisions: readonly HabitRevision[],
  today: DateKey
): HabitRevision | null {
  const validatedToday =
    habitDateKeySchema.parse(today);

  const latest =
    getLatestHabitRevision(revisions);

  if (latest === null) {
    return null;
  }

  if (validatedToday < latest.startDate) {
    return null;
  }

  return latest.effectiveFrom > validatedToday
    ? latest
    : null;
}

/* =========================================================
   Validate supported configuration transitions
========================================================= */

export function assertSupportedHabitTransition(
  previous: HabitConfiguration,
  next: HabitConfiguration,
  today: DateKey
): void {
  const validatedToday =
    habitDateKeySchema.parse(today);

  if (previous.startDate !== next.startDate) {
    throw new HabitUnsupportedTransitionError(
      "The original habit starting date cannot be changed."
    );
  }

  // Before the habit begins, there are no historical
  // tracking periods that need to be preserved.
  if (validatedToday < previous.startDate) {
    return;
  }

  if (previous.timezone !== next.timezone) {
    throw new HabitUnsupportedTransitionError(
      "The timezone of an existing habit cannot " +
        "currently be changed. Create a new habit " +
        "to use a different timezone."
    );
  }

  const previousWeekly =
    isWeeklyHabitRecurrence(previous.recurrence);

  const nextWeekly =
    isWeeklyHabitRecurrence(next.recurrence);

  if (previousWeekly && nextWeekly) {
    const previousWeekStart =
      getHabitRecurrenceWeekStart(
        previous.recurrence
      );

    const nextWeekStart =
      getHabitRecurrenceWeekStart(
        next.recurrence
      );

    if (previousWeekStart !== nextWeekStart) {
      throw new HabitUnsupportedTransitionError(
        "The starting weekday of an existing weekly " +
          "habit cannot currently be changed."
      );
    }
  }
}

/* =========================================================
   Resolve configuration update effective date
========================================================= */

export function getHabitUpdateEffectiveDate(
  previous: HabitConfiguration,
  next: HabitConfiguration,
  changes: HabitConfigurationChanges,
  today: DateKey
): DateKey {
  const validatedToday =
    habitDateKeySchema.parse(today);

  assertSupportedHabitTransition(
    previous,
    next,
    validatedToday
  );

  if (validatedToday < previous.startDate) {
    return previous.startDate;
  }

  // Presentation-only changes can become effective
  // immediately without changing historical targets.
  if (!changes.structural) {
    return validatedToday;
  }

  const previousWeekly =
    isWeeklyHabitRecurrence(previous.recurrence);

  const nextWeekly =
    isWeeklyHabitRecurrence(next.recurrence);

  // A daily habit becoming weekly should begin at
  // the beginning of its new weekly tracking period.
  if (!previousWeekly && nextWeekly) {
    const weekStartsOn =
      getHabitRecurrenceWeekStart(
        next.recurrence
      );

    const weekEnd = getHabitWeekEnd(
      validatedToday,
      weekStartsOn
    );

    return shiftHabitDate(weekEnd, 1);
  }

  // Existing weekly habits finish their current
  // weekly period before structural changes begin.
  //
  // Existing daily habits begin structural changes
  // tomorrow.
  return getHabitStructuralRevisionDate(
    previous,
    validatedToday
  );
}

/* =========================================================
   Validate revision history for update planning
========================================================= */

function requireLatestHabitRevision(
  habit: Habit,
  revisions: readonly HabitRevision[]
): HabitRevision {
  const validatedRevisions =
    validateHabitRevisionHistory(
      habit,
      revisions
    );

  const numberedRevisions = [
    ...validatedRevisions,
  ].sort(
    (first, second) =>
      first.revisionNumber -
      second.revisionNumber
  );

  if (numberedRevisions.length === 0) {
    throw new Error(
      "The habit is missing its initial revision."
    );
  }

  if (
    numberedRevisions[0].effectiveFrom !==
    habit.startDate
  ) {
    throw new Error(
      "The initial revision has an invalid effective date."
    );
  }

  for (
    let index = 0;
    index < numberedRevisions.length;
    index += 1
  ) {
    const revision = numberedRevisions[index];

    if (revision.revisionNumber !== index + 1) {
      throw new Error(
        "The habit revision history is incomplete."
      );
    }

    if (revision.effectiveFrom < habit.startDate) {
      throw new Error(
        "A revision cannot precede the habit starting date."
      );
    }

    if (
      index > 0 &&
      revision.effectiveFrom <
        numberedRevisions[index - 1].effectiveFrom
    ) {
      throw new Error(
        "Habit revision effective dates are inconsistent."
      );
    }
  }

  const latest =
    getLatestHabitRevision(validatedRevisions);

  if (
    latest === null ||
    latest.id !== habit.currentRevisionId
  ) {
    throw new Error(
      "The habit does not reference its latest saved revision."
    );
  }

  const changes = getHabitConfigurationChanges(
    latest,
    habit,
    latest.status,
    habit.status
  );

  if (changes.any) {
    throw new Error(
      "The habit configuration does not match " +
        "its latest saved revision."
    );
  }

  return latest;
}

/* =========================================================
   Plan an immutable configuration update

   This function performs no Firestore operations.
========================================================= */

export function planHabitUpdate(
  input: PlanHabitUpdateInput
): HabitUpdatePlan {
  const habit = habitSchema.parse(input.habit);

  const today =
    habitDateKeySchema.parse(input.today);

  const expectedVersion =
    habitExpectedVersionSchema.parse(
      input.expectedVersion
    );

  const revisionId =
    habitEntityIdSchema.parse(input.revisionId);

  if (habit.version !== expectedVersion) {
    throw new HabitUpdateConflictError();
  }

  const latestRevision =
    requireLatestHabitRevision(
      habit,
      input.revisions
    );

  const configuration =
    mergeHabitConfigurationUpdates(
      habit,
      input.updates
    );

  const changes = getHabitConfigurationChanges(
    habit,
    configuration,
    habit.status,
    habit.status
  );

  // A no-op does not increment the version or
  // create an unnecessary historical revision.
  if (!changes.any) {
    return {
      changed: false,

      habit,

      revision: null,

      effectiveFrom: null,

      changes,
    };
  }

  if (habit.status === "archived") {
    throw new Error(
      "Restore this habit before editing its configuration."
    );
  }

  const pendingRevision =
    getPendingHabitRevision(
      input.revisions,
      today
    );

  if (pendingRevision !== null) {
    throw new HabitPendingRevisionError(
      pendingRevision.effectiveFrom
    );
  }

  assertSupportedHabitTransition(
    habit,
    configuration,
    today
  );

  const effectiveFrom =
    getHabitUpdateEffectiveDate(
      habit,
      configuration,
      changes,
      today
    );

  if (
    effectiveFrom <
    latestRevision.effectiveFrom
  ) {
    throw new Error(
      "A new revision cannot become effective " +
        "before the latest saved revision."
    );
  }

  if (
    input.revisions.some(
      (revision) => revision.id === revisionId
    )
  ) {
    throw new Error(
      "The new revision identifier already exists."
    );
  }

  const nextVersion = habit.version + 1;

  habitExpectedVersionSchema.parse(nextVersion);

  const revisionNumber =
    getNextHabitRevisionNumber(
      input.revisions
    );

  const revision = createHabitRevisionSnapshot({
    id: revisionId,

    habit,

    configuration,

    status: habit.status,

    effectiveFrom,

    revisionNumber,

    createdAt: input.timestamp,
  });

  const updatedHabit = habitSchema.parse({
    ...habit,

    ...configuration,

    currentRevisionId: revision.id,

    version: nextVersion,

    updatedAt: input.timestamp,
  });

  requireLatestHabitRevision(
    updatedHabit,
    [...input.revisions, revision]
  );

  return {
    changed: true,

    habit: updatedHabit,

    revision,

    effectiveFrom,

    changes,
  };
}