import {
  getDocFromServer,
  runTransaction,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  assertHabitMutationAllowedFromServer,
  assertHabitMutationAllowedInTransaction,
} from "@/lib/firebase/habitDeletionProtection";

import {
  habitDocument,
  habitRecordForDateDocument,
} from "@/lib/firebase/habitReferences";

import {
  deserializeHabit,
  deserializeHabitRecord,
  serializeNewHabitRecord,
  serializeUpdatedHabitRecord,
} from "@/lib/firebase/habitSerialization";

import {
  habitEntityIdSchema,
  habitDateKeySchema,
  saveHabitRecordSchema,
} from "@/lib/validation/habits";

import { getDateKey } from "@/lib/utils/datetime";

import {
  planHabitRecordSave,
  assertHabitRecordOwnership,
  HabitRecordIntegrityError,
  type HabitRecordSavePlan,
} from "@/features/habits/utils/records";

import {
  habitRecordIdentitySchema,
  habitRecordExpectationSchema,
  assertHabitRecordExpectation,
  assertHabitRecordDeletionExpectation,
  type HabitRecordIdentity,
  type HabitRecordExpectation,
} from "@/features/habits/utils/recordConcurrency";

import {
  requireHabit,
  assertHabitUnchanged,
  HabitNotFoundError,
} from "./habitService";

import {
  getValidatedHabitRevisionHistory,
  assertCompleteHabitRevisionHistory,
} from "./habitRevisionService";

import type {
  HabitRecord,
  SaveHabitRecordInput,
} from "@/types/habits";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

/* =========================================================
   Errors
========================================================= */

export class HabitRecordSaveVerificationError extends Error {
  readonly habitId: string;
  readonly recordId: string;

  constructor(habitId: string, recordId: string) {
    super(
      "The habit record was saved, but its committed state could not be verified. Refresh before trying again."
    );

    this.name = "HabitRecordSaveVerificationError";
    this.habitId = habitId;
    this.recordId = recordId;
  }
}

export class HabitRecordDeletionVerificationError extends Error {
  readonly habitId: string;
  readonly recordId: string;

  constructor(habitId: string, recordId: string) {
    super(
      "The habit record was deleted, but its committed state could not be verified. Refresh before trying again."
    );

    this.name = "HabitRecordDeletionVerificationError";
    this.habitId = habitId;
    this.recordId = recordId;
  }
}

/* =========================================================
   Types
========================================================= */

export interface SaveHabitRecordParameters {
  input: SaveHabitRecordInput;
  expectation: HabitRecordExpectation;
}

export type HabitRecordSaveResult = HabitRecordSavePlan;

export interface DeleteHabitRecordParameters {
  habitId: EntityId;
  dateKey: DateKey;
  expectation: HabitRecordIdentity;
}

export interface HabitRecordDeletionResult {
  changed: true;
  operation: "delete";
  habitId: EntityId;
  recordId: EntityId;
  dateKey: DateKey;
  deletedRecord: HabitRecord;
}

/* =========================================================
   Save Verification
========================================================= */

export function assertSavedHabitRecordMatches(
  expected: HabitRecord,
  actual: HabitRecord,
  operation: "create" | "update"
): void {
  if (
    actual.id !== expected.id ||
    actual.userId !== expected.userId ||
    actual.habitId !== expected.habitId ||
    actual.habitRevisionId !== expected.habitRevisionId ||
    actual.dateKey !== expected.dateKey ||
    actual.timezone !== expected.timezone ||
    actual.value !== expected.value ||
    actual.notes !== expected.notes ||
    actual.source !== expected.source ||
    actual.version !== expected.version
  ) {
    throw new HabitRecordIntegrityError(
      "The committed habit record does not match the planned record."
    );
  }

  if (
    operation === "update" &&
    actual.createdAt !== expected.createdAt
  ) {
    throw new HabitRecordIntegrityError(
      "The original record creation timestamp was not preserved."
    );
  }

  if (
    operation === "create" &&
    actual.createdAt !== actual.updatedAt
  ) {
    throw new HabitRecordIntegrityError(
      "The initial record timestamps do not match."
    );
  }

  if (
    Date.parse(actual.updatedAt) <
    Date.parse(actual.createdAt)
  ) {
    throw new HabitRecordIntegrityError(
      "The record update timestamp precedes its creation timestamp."
    );
  }
}

/* =========================================================
   Transactional Record Saving
========================================================= */

export async function saveHabitRecord(
  uid: string,
  parameters: SaveHabitRecordParameters
): Promise<HabitRecordSaveResult> {
  const userId = habitEntityIdSchema.parse(uid);

  const input = saveHabitRecordSchema.parse(
    parameters.input
  );

  const expectation =
    habitRecordExpectationSchema.parse(
      parameters.expectation
    );

  /* -------------------------------------------------------
     Load Habit and Historical Revisions
  ------------------------------------------------------- */

  const initialHabit = await requireHabit(
    userId,
    input.habitId
  );

  await assertHabitMutationAllowedFromServer(
    initialHabit
  );

  const revisions =
    await getValidatedHabitRevisionHistory(
      userId,
      input.habitId
    );

  assertCompleteHabitRevisionHistory(
    initialHabit,
    revisions
  );

  /* -------------------------------------------------------
     Document References
  ------------------------------------------------------- */

  const habitReference = habitDocument(
    userId,
    input.habitId
  );

  const recordReference =
    habitRecordForDateDocument(
      userId,
      input.habitId,
      input.dateKey
    );

  /* -------------------------------------------------------
     Atomic Transaction
  ------------------------------------------------------- */

  const result = await runTransaction(
    db,
    async (transaction) => {
      const habitSnapshot = await transaction.get(
        habitReference
      );

      if (!habitSnapshot.exists()) {
        throw new HabitNotFoundError();
      }

      const currentHabit = deserializeHabit(
        habitSnapshot,
        userId
      );

      assertHabitUnchanged(
        initialHabit,
        currentHabit
      );

      await assertHabitMutationAllowedInTransaction(
        transaction,
        currentHabit
      );

      const validatedRevisions =
        assertCompleteHabitRevisionHistory(
          currentHabit,
          revisions
        );

      const recordSnapshot = await transaction.get(
        recordReference
      );

      const existingRecord =
        recordSnapshot.exists()
          ? deserializeHabitRecord(
              recordSnapshot,
              userId
            )
          : null;

      /* ---------------------------------------------------
         Validate Existing Record Ownership
      --------------------------------------------------- */

      if (existingRecord !== null) {
        assertHabitRecordOwnership(
          existingRecord,
          currentHabit,
          input.dateKey
        );
      }

      /* ---------------------------------------------------
         Validate Concurrency Identity

         This must execute inside the transaction so that
         Firestore retries also repeat the identity check.
      --------------------------------------------------- */

      assertHabitRecordExpectation(
        existingRecord,
        expectation
      );

      /* ---------------------------------------------------
         Resolve the Current Regional Date
      --------------------------------------------------- */

      const now = new Date();

      const today = getDateKey(
        now,
        currentHabit.timezone
      );

      /* ---------------------------------------------------
         Plan the Mutation
      --------------------------------------------------- */

      const plan = planHabitRecordSave({
        habit: currentHabit,
        revisions: validatedRevisions,
        input,
        existingRecord,
        expectedVersion:
          expectation === null
            ? null
            : expectation.version,
        today,
        timestamp: now.toISOString(),
      });

      if (plan.record.id !== recordReference.id) {
        throw new HabitRecordIntegrityError(
          "The planned record does not match its document reference."
        );
      }

      /* ---------------------------------------------------
         Unchanged Record
      --------------------------------------------------- */

      if (plan.operation === "unchanged") {
        return plan;
      }

      /* ---------------------------------------------------
         Create Record
      --------------------------------------------------- */

      if (plan.operation === "create") {
        transaction.set(
          recordReference,
          serializeNewHabitRecord(plan.record)
        );

        return plan;
      }

      /* ---------------------------------------------------
         Update Record
      --------------------------------------------------- */

      if (!existingRecord || !recordSnapshot.exists()) {
        throw new HabitRecordIntegrityError(
          "An existing record is required for an update."
        );
      }

      const originalCreatedAt =
        recordSnapshot.data().createdAt;

      transaction.set(
        recordReference,
        serializeUpdatedHabitRecord(
          plan.record,
          originalCreatedAt
        )
      );

      return plan;
    }
  );

  /* -------------------------------------------------------
     No-op Result
  ------------------------------------------------------- */

  if (result.operation === "unchanged") {
    return result;
  }

  /* -------------------------------------------------------
     Verify the Committed Record
  ------------------------------------------------------- */

  try {
    const committedSnapshot =
      await getDocFromServer(recordReference);

    if (!committedSnapshot.exists()) {
      throw new HabitRecordIntegrityError(
        "The committed habit record could not be found."
      );
    }

    const committedRecord = deserializeHabitRecord(
      committedSnapshot,
      userId
    );

    assertSavedHabitRecordMatches(
      result.record,
      committedRecord,
      result.operation
    );

    return {
      ...result,
      record: committedRecord,
    };
  } catch {
    throw new HabitRecordSaveVerificationError(
      input.habitId,
      recordReference.id
    );
  }
}

/* =========================================================
   Transactional Record Deletion
========================================================= */

/**
 * Permanently removes an individual habit record.
 *
 * Deleting a record returns its date to an unrecorded state.
 * It does not modify the parent habit, its configuration,
 * its lifecycle status, or any historical revisions.
 *
 * Historical records may be deleted regardless of the
 * current lifecycle status of the parent habit.
 */
export async function deleteHabitRecord(
  uid: string,
  parameters: DeleteHabitRecordParameters
): Promise<HabitRecordDeletionResult> {
  const userId = habitEntityIdSchema.parse(uid);

  const habitId = habitEntityIdSchema.parse(
    parameters.habitId
  );

  const dateKey = habitDateKeySchema.parse(
    parameters.dateKey
  );

  const expectation =
    habitRecordIdentitySchema.parse(
      parameters.expectation
    );

  /* -------------------------------------------------------
     Document References
  ------------------------------------------------------- */

  const habitReference = habitDocument(
    userId,
    habitId
  );

  const recordReference =
    habitRecordForDateDocument(
      userId,
      habitId,
      dateKey
    );

  /* -------------------------------------------------------
     Atomic Transaction
  ------------------------------------------------------- */

  const result =
    await runTransaction<HabitRecordDeletionResult>(
      db,
      async (transaction) => {
        /* -------------------------------------------------
           Verify Parent Habit
        ------------------------------------------------- */

        const habitSnapshot = await transaction.get(
          habitReference
        );

        if (!habitSnapshot.exists()) {
          throw new HabitNotFoundError();
        }

        const habit = deserializeHabit(
          habitSnapshot,
          userId
        );

        if (habit.id !== habitId) {
          throw new HabitRecordIntegrityError(
            "The parent habit does not match its document reference."
          );
        }

        await assertHabitMutationAllowedInTransaction(
          transaction,
          habit
        );

        /* -------------------------------------------------
           Load Existing Record
        ------------------------------------------------- */

        const recordSnapshot = await transaction.get(
          recordReference
        );

        const existingRecord =
          recordSnapshot.exists()
            ? deserializeHabitRecord(
                recordSnapshot,
                userId
              )
            : null;

        /* -------------------------------------------------
           Validate Ownership
        ------------------------------------------------- */

        if (existingRecord !== null) {
          assertHabitRecordOwnership(
            existingRecord,
            habit,
            dateKey
          );
        }

        /* -------------------------------------------------
           Validate Concurrency Identity

           A missing, modified, or recreated record must
           never be silently deleted.
        ------------------------------------------------- */

        const record =
          assertHabitRecordDeletionExpectation(
            existingRecord,
            expectation
          );

        if (record.id !== recordReference.id) {
          throw new HabitRecordIntegrityError(
            "The record does not match its document reference."
          );
        }

        /* -------------------------------------------------
           Permanently Delete Record
        ------------------------------------------------- */

        transaction.delete(recordReference);

        return {
          changed: true,
          operation: "delete",
          habitId,
          recordId: record.id,
          dateKey,
          deletedRecord: record,
        };
      }
    );

  /* -------------------------------------------------------
     Verify Committed Deletion
  ------------------------------------------------------- */

  try {
    const committedSnapshot =
      await getDocFromServer(recordReference);

    if (committedSnapshot.exists()) {
      throw new HabitRecordIntegrityError(
        "The habit record still exists after deletion or has been recreated."
      );
    }

    return result;
  } catch {
    throw new HabitRecordDeletionVerificationError(
      habitId,
      recordReference.id
    );
  }
}