import "server-only";

import { Timestamp } from "firebase-admin/firestore";

import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";

import { COLLECTIONS, DOCUMENTS } from "@/config/database";

import {
  advanceHabitConsistencyMetadata,
  resolveHabitConsistencyMetadata,
} from "@/lib/utils/habitConsistency";

import {
  habitSchema,
  habitEntityIdSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  habitDeletionLockSchema,
  resumeHabitDeletionSchema,
} from "@/lib/validation/habitDeletion";

import {
  HabitDeletionIntegrityError,
  assertHabitDeletionCanFinalize,
  buildHabitPermanentDeletionResult,
} from "@/features/habits/utils/deletion";

import type {
  HabitPermanentDeletionResult,
  ResumeHabitDeletionParameters,
} from "@/types/habitDeletion";

/* =========================================================
   Contracts
========================================================= */

export interface FinalizeHabitDeletionParameters
  extends ResumeHabitDeletionParameters {
  expectedVersion: number;
}

/* =========================================================
   Timestamp Validation
========================================================= */

function requireTimestamp(
  value: unknown,
  field: string
): Timestamp {
  if (!(value instanceof Timestamp)) {
    throw new HabitDeletionIntegrityError(
      `Invalid Firestore timestamp: ${field}.`
    );
  }

  return value;
}

function timestampToISOString(
  value: unknown,
  field: string
): string {
  return requireTimestamp(value, field)
    .toDate()
    .toISOString();
}

/* =========================================================
   Finalize Permanent Habit Deletion

   The UID must originate from a verified Firebase
   authentication token.

   All finalization checks and document deletions occur
   inside the same server-side transaction.
========================================================= */

export async function finalizeHabitDeletion(
  uid: string,
  parameters: FinalizeHabitDeletionParameters
): Promise<HabitPermanentDeletionResult> {
  const userId = habitEntityIdSchema.parse(uid);

  const { habitId, operationId } =
    resumeHabitDeletionSchema.parse({
      habitId: parameters.habitId,
      operationId: parameters.operationId,
    });

  const expectedVersion =
    habitExpectedVersionSchema.parse(
      parameters.expectedVersion
    );

  const db = getFirebaseAdminFirestore();

  const userReference = db
    .collection(COLLECTIONS.USERS)
    .doc(userId);

  const consistencyReference = userReference
    .collection(COLLECTIONS.HABIT_METADATA)
    .doc(DOCUMENTS.HABIT_CONSISTENCY);

  const habitReference = userReference
    .collection(COLLECTIONS.HABITS)
    .doc(habitId);

  const lockReference = userReference
    .collection(COLLECTIONS.HABIT_DELETION_LOCKS)
    .doc(habitId);

  const recordsQuery = userReference
    .collection(COLLECTIONS.HABIT_RECORDS)
    .where("habitId", "==", habitId)
    .limit(1);

  const revisionsQuery = userReference
    .collection(COLLECTIONS.HABIT_REVISIONS)
    .where("habitId", "==", habitId)
    .limit(1);

  return db.runTransaction<HabitPermanentDeletionResult>(
    async (transaction) => {
      /* -------------------------------------------------
         Read Parent and Deletion Lock
      ------------------------------------------------- */

      const habitSnapshot =
        await transaction.get(habitReference);

      const lockSnapshot =
        await transaction.get(lockReference);

      if (!habitSnapshot.exists) {
        throw new HabitDeletionIntegrityError(
          "The habit being finalized does not exist."
        );
      }

      if (!lockSnapshot.exists) {
        throw new HabitDeletionIntegrityError(
          "The deletion lock does not exist."
        );
      }

      const habitData = habitSnapshot.data();
      const lockData = lockSnapshot.data();

      if (!habitData || !lockData) {
        throw new HabitDeletionIntegrityError(
          "Finalization documents contain missing data."
        );
      }

      /* -------------------------------------------------
         Deserialize Habit
      ------------------------------------------------- */

      const habit = habitSchema.parse({
        ...habitData,

        createdAt: timestampToISOString(
          habitData.createdAt,
          "habit.createdAt"
        ),

        updatedAt: timestampToISOString(
          habitData.updatedAt,
          "habit.updatedAt"
        ),
      });

      if (
        habit.id !== habitId ||
        habit.id !== habitSnapshot.id ||
        habit.userId !== userId
      ) {
        throw new HabitDeletionIntegrityError(
          "The habit ownership or identity is invalid."
        );
      }

      /* -------------------------------------------------
         Deserialize Deletion Lock
      ------------------------------------------------- */

      const lock = habitDeletionLockSchema.parse({
        ...lockData,

        habitCreatedAt: timestampToISOString(
          lockData.habitCreatedAt,
          "lock.habitCreatedAt"
        ),

        createdAt: timestampToISOString(
          lockData.createdAt,
          "lock.createdAt"
        ),

        updatedAt: timestampToISOString(
          lockData.updatedAt,
          "lock.updatedAt"
        ),
      });

      if (
        lock.id !== lockSnapshot.id ||
        lock.habitId !== habitId ||
        lock.userId !== userId
      ) {
        throw new HabitDeletionIntegrityError(
          "The deletion lock identity is invalid."
        );
      }

      /* -------------------------------------------------
         Verify Original Habit Timestamp
      ------------------------------------------------- */

      const originalHabitCreatedAt =
        requireTimestamp(
          habitData.createdAt,
          "habit.createdAt"
        );

      const lockedHabitCreatedAt =
        requireTimestamp(
          lockData.habitCreatedAt,
          "lock.habitCreatedAt"
        );

      if (
        !originalHabitCreatedAt.isEqual(
          lockedHabitCreatedAt
        )
      ) {
        throw new HabitDeletionIntegrityError(
          "The original habit identity has changed."
        );
      }

      /* -------------------------------------------------
         Independently Verify Cleanup Completion

         Never trust the deletion phase or counters
         alone as proof that cleanup is complete.
      ------------------------------------------------- */

      const remainingRecords =
        await transaction.get(recordsQuery);

      const remainingRevisions =
        await transaction.get(revisionsQuery);

      /* -------------------------------------------------
         Validate Finalization Preconditions
      ------------------------------------------------- */

      const finalizationInput = {
        habit,
        lock,
        expectedVersion,
        operationId,

        remainingRecords: remainingRecords.size,

        remainingRevisions: remainingRevisions.size,
      };

      assertHabitDeletionCanFinalize(
        finalizationInput
      );

      const result =
        buildHabitPermanentDeletionResult(
          finalizationInput
        );

      /* -------------------------------------------------
         Atomically Remove Parent and Lock

         No associated documents may remain when
         these writes are staged.
      ------------------------------------------------- */

      const consistencySnapshot =
        await transaction.get(consistencyReference);

      const consistencyMetadata = resolveHabitConsistencyMetadata(
        consistencySnapshot.exists,
        consistencySnapshot.data()
      );

      transaction.set(
        consistencyReference,
        advanceHabitConsistencyMetadata(consistencyMetadata)
      );

      transaction.delete(habitReference);

      transaction.delete(lockReference);

      return result;
    }
  );
}