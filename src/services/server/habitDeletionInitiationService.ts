import "server-only";

import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import { COLLECTIONS, DOCUMENTS } from "@/config/database";

import {
  advanceHabitConsistencyMetadata,
  resolveHabitConsistencyMetadata,
} from "@/lib/utils/habitConsistency";

import {
  habitEntityIdSchema,
  habitSchema,
} from "@/lib/validation/habits";

import {
  beginHabitDeletionSchema,
} from "@/lib/validation/habitDeletion";

import {
  HabitDeletionConflictError,
  HabitDeletionIntegrityError,
  createHabitDeletionLock,
} from "@/features/habits/utils/deletion";

import type {
  BeginHabitDeletionParameters,
  HabitDeletionProgress,
} from "@/types/habitDeletion";

import {
  getHabitDeletionProgress,
} from "@/features/habits/utils/deletion";

/* =========================================================
   Contracts
========================================================= */

export interface HabitDeletionInitiationResult {
  status: "in-progress";
  habitId: string;
  lockVersion: number;
  progress: HabitDeletionProgress;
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

/* =========================================================
   Begin Permanent Habit Deletion
========================================================= */

export async function beginServerHabitDeletion(
  uid: string,
  parameters: BeginHabitDeletionParameters
): Promise<HabitDeletionInitiationResult> {
  const userId = habitEntityIdSchema.parse(uid);

  const {
    habitId,
    expectation,
  } = beginHabitDeletionSchema.parse(parameters);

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

  const locksCollection = userReference
    .collection(COLLECTIONS.HABIT_DELETION_LOCKS);

  const lockReference =
    locksCollection.doc(habitId);

  /*
   * Generate the operation ID outside the transaction
   * so automatic retries preserve operation identity.
   */

  const operationId = locksCollection.doc().id;

  return db.runTransaction<HabitDeletionInitiationResult>(
    async (transaction) => {
      const habitSnapshot =
        await transaction.get(habitReference);

      const lockSnapshot =
        await transaction.get(lockReference);

      if (lockSnapshot.exists) {
        throw new HabitDeletionConflictError(
          "A permanent deletion operation already exists. Reload its current status."
        );
      }

      if (!habitSnapshot.exists) {
        throw new HabitDeletionConflictError(
          "The requested habit no longer exists."
        );
      }

      const data = habitSnapshot.data();

      if (!data) {
        throw new HabitDeletionIntegrityError(
          "The habit contains missing data."
        );
      }

      const originalCreatedAt = requireTimestamp(
        data.createdAt,
        "createdAt"
      );

      const originalUpdatedAt = requireTimestamp(
        data.updatedAt,
        "updatedAt"
      );

      const habit = habitSchema.parse({
        ...data,

        createdAt:
          originalCreatedAt.toDate().toISOString(),

        updatedAt:
          originalUpdatedAt.toDate().toISOString(),
      });

      if (
        habit.id !== habitId ||
        habit.userId !== userId
      ) {
        throw new HabitDeletionIntegrityError(
          "The habit ownership or identity is invalid."
        );
      }

      const lock = createHabitDeletionLock({
        habit,

        expectation,

        operationId,

        timestamp: new Date().toISOString(),
      });

      /*
       * Preserve the exact native creation timestamp.
       * Server timestamps establish the persisted
       * creation and update times of the lock.
       */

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

      transaction.create(lockReference, {
        ...lock,

        habitCreatedAt: originalCreatedAt,

        createdAt: FieldValue.serverTimestamp(),

        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        status: "in-progress",

        habitId,

        lockVersion: lock.version,

        progress: getHabitDeletionProgress(lock),
      };
    }
  );
}