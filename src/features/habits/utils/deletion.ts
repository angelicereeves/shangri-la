import {
  HABIT_DELETION_LIMITS,
} from "@/config/habitDeletion";

import {
  habitSchema,
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import {
  habitDeletionLockSchema,
  habitDeletionExpectationSchema,
  habitDeletionCounterSchema,
  habitDeletionBatchSizeSchema,
} from "@/lib/validation/habitDeletion";

import type { Habit } from "@/types/habits";

import type {
  HabitDeletionLock,
  HabitDeletionPhase,
  HabitDeletionExpectation,
  HabitDeletionProgress,
  HabitPermanentDeletionResult,
} from "@/types/habitDeletion";

/* =========================================================
   Errors
========================================================= */

export class HabitDeletionConflictError extends Error {
  constructor(
    message = "The habit has changed. Refresh before attempting permanent deletion."
  ) {
    super(message);

    this.name = "HabitDeletionConflictError";
  }
}

export class HabitDeletionIntegrityError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "HabitDeletionIntegrityError";
  }
}

export class HabitDeletionInProgressError extends Error {
  readonly habitId: string;

  constructor(habitId: string) {
    super(
      "This habit is currently being permanently deleted."
    );

    this.name = "HabitDeletionInProgressError";
    this.habitId = habitId;
  }
}

export class HabitDeletionPhaseError extends Error {
  readonly phase: HabitDeletionPhase;

  constructor(
    phase: HabitDeletionPhase,
    message: string
  ) {
    super(message);

    this.name = "HabitDeletionPhaseError";
    this.phase = phase;
  }
}

/* =========================================================
   Contracts
========================================================= */

export interface CreateHabitDeletionLockInput {
  habit: Habit;

  expectation: HabitDeletionExpectation;

  operationId: string;

  timestamp: string;
}

export interface HabitDeletionBatchInput {
  lock: HabitDeletionLock;

  expectedVersion: number;

  operationId: string;

  deletedCount: number;

  timestamp: string;
}

export interface AdvanceHabitDeletionPhaseInput {
  lock: HabitDeletionLock;

  expectedVersion: number;

  operationId: string;

  remainingDocuments: number;

  timestamp: string;
}

export interface FinalizeHabitDeletionInput {
  habit: Habit;

  lock: HabitDeletionLock;

  expectedVersion: number;

  operationId: string;

  remainingRecords: number;

  remainingRevisions: number;
}

/* =========================================================
   Habit Identity
========================================================= */

export function getHabitDeletionExpectation(
  habit: Habit
): HabitDeletionExpectation {
  const validatedHabit = habitSchema.parse(habit);

  return habitDeletionExpectationSchema.parse({
    version: validatedHabit.version,

    createdAt: validatedHabit.createdAt,
  });
}

export function assertHabitDeletionExpectation(
  habit: Habit,
  expectation: HabitDeletionExpectation
): void {
  const actual = getHabitDeletionExpectation(habit);

  const expected =
    habitDeletionExpectationSchema.parse(expectation);

  if (actual.createdAt !== expected.createdAt) {
    throw new HabitDeletionConflictError(
      "This habit has been replaced since it was loaded."
    );
  }

  if (actual.version !== expected.version) {
    throw new HabitDeletionConflictError();
  }
}

/* =========================================================
   Lock Ownership and Identity
========================================================= */

export function assertHabitDeletionLockOwnership(
  lock: HabitDeletionLock,
  habit: Habit
): void {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  const validatedHabit = habitSchema.parse(habit);

  if (
    validatedLock.id !== validatedHabit.id ||
    validatedLock.habitId !== validatedHabit.id
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion lock belongs to a different habit."
    );
  }

  if (
    validatedLock.userId !== validatedHabit.userId
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion lock belongs to a different user."
    );
  }

  assertHabitDeletionExpectation(validatedHabit, {
    version: validatedLock.habitVersion,

    createdAt: validatedLock.habitCreatedAt,
  });
}

/* =========================================================
   Lock Concurrency
========================================================= */

export function assertHabitDeletionOperation(
  lock: HabitDeletionLock,
  operationId: string
): void {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  const validatedOperationId =
    habitEntityIdSchema.parse(operationId);

  if (
    validatedLock.operationId !== validatedOperationId
  ) {
    throw new HabitDeletionConflictError(
      "This deletion operation is no longer current."
    );
  }
}

export function assertHabitDeletionLockVersion(
  lock: HabitDeletionLock,
  expectedVersion: number
): void {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    throw new HabitDeletionIntegrityError(
      "The expected deletion lock version is invalid."
    );
  }

  if (validatedLock.version !== expectedVersion) {
    throw new HabitDeletionConflictError(
      "Deletion progress has changed. Reload the current deletion lock."
    );
  }
}

export function assertHabitDeletionLockExpectation(
  lock: HabitDeletionLock,
  operationId: string,
  expectedVersion: number
): void {
  assertHabitDeletionOperation(
    lock,
    operationId
  );

  assertHabitDeletionLockVersion(
    lock,
    expectedVersion
  );
}

/* =========================================================
   Ordinary Mutation Protection
========================================================= */

export function assertHabitNotBeingDeleted(
  lock: HabitDeletionLock | null
): void {
  if (lock === null) {
    return;
  }

  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  throw new HabitDeletionInProgressError(
    validatedLock.habitId
  );
}

/* =========================================================
   Safe Counter and Version Arithmetic
========================================================= */

function incrementDeletionCounter(
  current: number,
  increment: number
): number {
  const validatedCurrent =
    habitDeletionCounterSchema.parse(current);

  const validatedIncrement =
    habitDeletionCounterSchema.parse(increment);

  const next =
    validatedCurrent + validatedIncrement;

  if (
    !Number.isSafeInteger(next) ||
    next > HABIT_DELETION_LIMITS.MAX_COUNTER
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion counter exceeds the supported limit."
    );
  }

  return next;
}

function incrementDeletionVersion(
  version: number
): number {
  if (
    !Number.isSafeInteger(version) ||
    version < 1 ||
    version >= Number.MAX_SAFE_INTEGER
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion lock version cannot be incremented."
    );
  }

  return version + 1;
}

/* =========================================================
   Create Initial Deletion Lock
========================================================= */

export function createHabitDeletionLock(
  input: CreateHabitDeletionLockInput
): HabitDeletionLock {
  const habit = habitSchema.parse(input.habit);

  const operationId =
    habitEntityIdSchema.parse(input.operationId);

  assertHabitDeletionExpectation(
    habit,
    input.expectation
  );

  return habitDeletionLockSchema.parse({
    id: habit.id,

    userId: habit.userId,

    habitId: habit.id,

    operationId,

    habitVersion: habit.version,

    habitCreatedAt: habit.createdAt,

    phase: "records",

    deletedRecords: 0,

    deletedRevisions: 0,

    version: 1,

    createdAt: input.timestamp,

    updatedAt: input.timestamp,
  });
}

/* =========================================================
   Phase Helpers
========================================================= */

export function getNextHabitDeletionPhase(
  phase: HabitDeletionPhase
): HabitDeletionPhase | null {
  switch (phase) {
    case "records":
      return "revisions";

    case "revisions":
      return "finalizing";

    case "finalizing":
      return null;

    default:
      throw new HabitDeletionIntegrityError(
        "The deletion phase is invalid."
      );
  }
}

export function isHabitDeletionCleanupPhase(
  phase: HabitDeletionPhase
): boolean {
  return (
    phase === "records" ||
    phase === "revisions"
  );
}

export function isHabitDeletionReadyToFinalize(
  lock: HabitDeletionLock
): boolean {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  return validatedLock.phase === "finalizing";
}

/* =========================================================
   Record Completed Cleanup Batch

   The deletion service must update the lock in the same
   transaction as the corresponding document deletions.
========================================================= */

export function applyHabitDeletionBatch(
  input: HabitDeletionBatchInput
): HabitDeletionLock {
  const lock =
    habitDeletionLockSchema.parse(input.lock);

  assertHabitDeletionLockExpectation(
    lock,
    input.operationId,
    input.expectedVersion
  );

  if (!isHabitDeletionCleanupPhase(lock.phase)) {
    throw new HabitDeletionPhaseError(
      lock.phase,
      "Cleanup batches cannot be applied during finalization."
    );
  }

  const deletedCount =
    habitDeletionBatchSizeSchema.parse(
      input.deletedCount
    );

  const deletedRecords =
    lock.phase === "records"
      ? incrementDeletionCounter(
          lock.deletedRecords,
          deletedCount
        )
      : lock.deletedRecords;

  const deletedRevisions =
    lock.phase === "revisions"
      ? incrementDeletionCounter(
          lock.deletedRevisions,
          deletedCount
        )
      : lock.deletedRevisions;

  if (
    Date.parse(input.timestamp) <
    Date.parse(lock.updatedAt)
  ) {
    throw new HabitDeletionIntegrityError(
      "Deletion progress cannot move backward in time."
    );
  }

  return habitDeletionLockSchema.parse({
    ...lock,

    deletedRecords,

    deletedRevisions,

    version: incrementDeletionVersion(
      lock.version
    ),

    updatedAt: input.timestamp,
  });
}

/* =========================================================
   Advance Cleanup Phase

   The remaining document count must originate from
   the persistence layer, not from user-supplied input.
========================================================= */

export function advanceHabitDeletionPhase(
  input: AdvanceHabitDeletionPhaseInput
): HabitDeletionLock {
  const lock =
    habitDeletionLockSchema.parse(input.lock);

  assertHabitDeletionLockExpectation(
    lock,
    input.operationId,
    input.expectedVersion
  );

  const remainingDocuments =
    habitDeletionCounterSchema.parse(
      input.remainingDocuments
    );

  const nextPhase =
    getNextHabitDeletionPhase(lock.phase);

  if (nextPhase === null) {
    throw new HabitDeletionPhaseError(
      lock.phase,
      "The deletion lock is already in its final phase."
    );
  }

  if (remainingDocuments !== 0) {
    throw new HabitDeletionPhaseError(
      lock.phase,
      "The current cleanup phase still contains documents."
    );
  }

  if (
    Date.parse(input.timestamp) <
    Date.parse(lock.updatedAt)
  ) {
    throw new HabitDeletionIntegrityError(
      "Deletion progress cannot move backward in time."
    );
  }

  return habitDeletionLockSchema.parse({
    ...lock,

    phase: nextPhase,

    version: incrementDeletionVersion(
      lock.version
    ),

    updatedAt: input.timestamp,
  });
}

/* =========================================================
   Progress
========================================================= */

export function getHabitDeletionProgress(
  lock: HabitDeletionLock
): HabitDeletionProgress {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  return {
    habitId: validatedLock.habitId,

    operationId: validatedLock.operationId,

    phase: validatedLock.phase,

    deletedRecords:
      validatedLock.deletedRecords,

    deletedRevisions:
      validatedLock.deletedRevisions,

    totalDeletedDocuments:
      validatedLock.deletedRecords +
      validatedLock.deletedRevisions,
  };
}

/* =========================================================
   Finalization Preconditions
========================================================= */

export function assertHabitDeletionCanFinalize(
  input: FinalizeHabitDeletionInput
): void {
  const habit = habitSchema.parse(input.habit);

  const lock =
    habitDeletionLockSchema.parse(input.lock);

  assertHabitDeletionLockOwnership(
    lock,
    habit
  );

  assertHabitDeletionLockExpectation(
    lock,
    input.operationId,
    input.expectedVersion
  );

  if (!isHabitDeletionReadyToFinalize(lock)) {
    throw new HabitDeletionPhaseError(
      lock.phase,
      "The habit cannot be deleted before cleanup is complete."
    );
  }

  const remainingRecords =
    habitDeletionCounterSchema.parse(
      input.remainingRecords
    );

  const remainingRevisions =
    habitDeletionCounterSchema.parse(
      input.remainingRevisions
    );

  if (
    remainingRecords !== 0 ||
    remainingRevisions !== 0
  ) {
    throw new HabitDeletionIntegrityError(
      "Associated records or revisions remain."
    );
  }
}

/* =========================================================
   Plan Permanent Deletion Result

   This describes the expected result. It does not prove
   that the final database transaction has committed.
========================================================= */

export function buildHabitPermanentDeletionResult(
  input: FinalizeHabitDeletionInput
): HabitPermanentDeletionResult {
  assertHabitDeletionCanFinalize(input);

  const lock =
    habitDeletionLockSchema.parse(input.lock);

  return {
    changed: true,

    operation: "permanent-delete",

    habitId: lock.habitId,

    operationId: lock.operationId,

    deletedRecords: lock.deletedRecords,

    deletedRevisions: lock.deletedRevisions,

    totalDeletedDocuments:
      lock.deletedRecords +
      lock.deletedRevisions +
      1,
  };
}