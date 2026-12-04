import "server-only";

import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";

import { COLLECTIONS } from "@/config/database";

import {
  HABIT_DELETION_LIMITS,
} from "@/config/habitDeletion";

import {
  habitSchema,
  habitEntityIdSchema,
  habitRecordSchema,
  habitRevisionSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  habitDeletionLockSchema,
  habitDeletionBatchSizeSchema,
  resumeHabitDeletionSchema,
} from "@/lib/validation/habitDeletion";

import {
  HabitDeletionIntegrityError,
  assertHabitDeletionLockOwnership,
  assertHabitDeletionLockExpectation,
  applyHabitDeletionBatch,
  advanceHabitDeletionPhase,
  getHabitDeletionProgress,
} from "@/features/habits/utils/deletion";

import type {
  HabitDeletionProgress,
  ResumeHabitDeletionParameters,
} from "@/types/habitDeletion";

/* =========================================================
   Contracts
========================================================= */

export interface ProcessHabitDeletionBatchParameters
  extends ResumeHabitDeletionParameters {
  expectedVersion: number;
  batchSize?: number;
}

export interface HabitDeletionBatchResult {
  operation: "batch-deleted" | "phase-advanced" | "ready-to-finalize";
  deletedCount: number;
  lockVersion: number;
  progress: HabitDeletionProgress;
}

/* =========================================================
   Admin Timestamp Conversion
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
   Process One Cleanup Batch

   The caller must supply a UID obtained from a verified
   Firebase authentication token.

   This service must never be imported by client components.
========================================================= */

export async function processHabitDeletionBatch(
  uid: string,
  parameters: ProcessHabitDeletionBatchParameters
): Promise<HabitDeletionBatchResult> {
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

  const batchSize =
    habitDeletionBatchSizeSchema.parse(
      parameters.batchSize ??
        HABIT_DELETION_LIMITS.DEFAULT_BATCH_SIZE
    );

  const db = getFirebaseAdminFirestore();

  const userReference = db
    .collection(COLLECTIONS.USERS)
    .doc(userId);

  const habitReference = userReference
    .collection(COLLECTIONS.HABITS)
    .doc(habitId);

  const lockReference = userReference
    .collection(COLLECTIONS.HABIT_DELETION_LOCKS)
    .doc(habitId);

  return db.runTransaction<HabitDeletionBatchResult>(
    async (transaction) => {
      /* -------------------------------------------------
         Read Parent and Persistent Lock
      ------------------------------------------------- */

      const habitSnapshot =
        await transaction.get(habitReference);

      const lockSnapshot =
        await transaction.get(lockReference);

      if (!habitSnapshot.exists) {
        throw new HabitDeletionIntegrityError(
          "The habit being deleted does not exist."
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
          "Deletion documents contain missing data."
        );
      }

      /* -------------------------------------------------
         Deserialize and Validate Parent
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
          "The habit identity or ownership is invalid."
        );
      }

      /* -------------------------------------------------
         Deserialize and Validate Lock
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

      assertHabitDeletionLockOwnership(lock, habit);

      assertHabitDeletionLockExpectation(
        lock,
        operationId,
        expectedVersion
      );

      /* -------------------------------------------------
         Verify Native Timestamp Identity

         Preserve precision beyond ISO milliseconds.
      ------------------------------------------------- */

      const originalHabitCreatedAt = requireTimestamp(
        habitData.createdAt,
        "habit.createdAt"
      );

      const lockedHabitCreatedAt = requireTimestamp(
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
         Finalization Is a Separate Operation
      ------------------------------------------------- */

      if (lock.phase === "finalizing") {
        return {
          operation: "ready-to-finalize",
          deletedCount: 0,
          lockVersion: lock.version,
          progress: getHabitDeletionProgress(lock),
        };
      }

      /* -------------------------------------------------
         Query the Current Cleanup Phase

         The Admin SDK supports transactional queries.
      ------------------------------------------------- */

      const collectionName =
        lock.phase === "records"
          ? COLLECTIONS.HABIT_RECORDS
          : COLLECTIONS.HABIT_REVISIONS;

      const cleanupQuery = userReference
        .collection(collectionName)
        .where("habitId", "==", habitId)
        .limit(batchSize);

      const cleanupSnapshot =
        await transaction.get(cleanupQuery);

      const timestamp = new Date(
        Math.max(
          Date.now(),
          Date.parse(lock.updatedAt)
        )
      ).toISOString();

      /* -------------------------------------------------
         Advance an Empty Cleanup Phase
      ------------------------------------------------- */

      if (cleanupSnapshot.empty) {
        const nextLock = advanceHabitDeletionPhase({
          lock,
          expectedVersion,
          operationId,
          remainingDocuments: 0,
          timestamp,
        });

        transaction.update(lockReference, {
          phase: nextLock.phase,
          version: nextLock.version,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          operation: "phase-advanced",
          deletedCount: 0,
          lockVersion: nextLock.version,
          progress: getHabitDeletionProgress(nextLock),
        };
      }

      /* -------------------------------------------------
         Validate Every Cleanup Document

         No deletion is staged until all documents have
         passed validation.
      ------------------------------------------------- */

      for (const snapshot of cleanupSnapshot.docs) {
        const data = snapshot.data();

        if (lock.phase === "records") {
          const record = habitRecordSchema.parse({
            ...data,

            createdAt: timestampToISOString(
              data.createdAt,
              "record.createdAt"
            ),

            updatedAt: timestampToISOString(
              data.updatedAt,
              "record.updatedAt"
            ),
          });

          if (
            record.id !== snapshot.id ||
            record.userId !== userId ||
            record.habitId !== habitId ||
            record.id !== `${habitId}_${record.dateKey}`
          ) {
            throw new HabitDeletionIntegrityError(
              "A cleanup record has invalid ownership or identity."
            );
          }
        } else {
          const revision = habitRevisionSchema.parse({
            ...data,

            createdAt: timestampToISOString(
              data.createdAt,
              "revision.createdAt"
            ),
          });

          if (
            revision.id !== snapshot.id ||
            revision.userId !== userId ||
            revision.habitId !== habitId
          ) {
            throw new HabitDeletionIntegrityError(
              "A cleanup revision has invalid ownership or identity."
            );
          }
        }
      }

      /* -------------------------------------------------
         Calculate Updated Deletion Progress
      ------------------------------------------------- */

      const deletedCount = cleanupSnapshot.size;

      const nextLock = applyHabitDeletionBatch({
        lock,
        expectedVersion,
        operationId,
        deletedCount,
        timestamp,
      });

      /* -------------------------------------------------
         Atomically Delete Documents and Update Lock
      ------------------------------------------------- */

      for (const snapshot of cleanupSnapshot.docs) {
        transaction.delete(snapshot.ref);
      }

      transaction.update(lockReference, {
        deletedRecords: nextLock.deletedRecords,
        deletedRevisions: nextLock.deletedRevisions,
        version: nextLock.version,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        operation: "batch-deleted",
        deletedCount,
        lockVersion: nextLock.version,
        progress: getHabitDeletionProgress(nextLock),
      };
    }
  );
}