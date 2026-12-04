import "server-only";

import { Timestamp } from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import { COLLECTIONS } from "@/config/database";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import {
  habitDeletionLockSchema,
} from "@/lib/validation/habitDeletion";

import {
  HabitDeletionIntegrityError,
  getHabitDeletionProgress,
} from "@/features/habits/utils/deletion";

import type {
  HabitDeletionProgress,
} from "@/types/habitDeletion";

/* =========================================================
   Contracts
========================================================= */

export type HabitDeletionStatusResult =
  | {
      status: "not-started";
      habitId: string;
    }
  | {
      status: "in-progress";
      habitId: string;
      lockVersion: number;
      progress: HabitDeletionProgress;
    }
  | {
      status: "not-found";
      habitId: string;
    };

/* =========================================================
   Timestamp Conversion
========================================================= */

function timestampToISOString(
  value: unknown,
  field: string
): string {
  if (!(value instanceof Timestamp)) {
    throw new HabitDeletionIntegrityError(
      `Invalid Firestore timestamp: ${field}.`
    );
  }

  return value.toDate().toISOString();
}

/* =========================================================
   Retrieve Current Deletion Status
========================================================= */

export async function getServerHabitDeletionStatus(
  uid: string,
  habitId: string
): Promise<HabitDeletionStatusResult> {
  const userId =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const db = getFirebaseAdminFirestore();

  const userReference = db
    .collection(COLLECTIONS.USERS)
    .doc(userId);

  const habitReference = userReference
    .collection(COLLECTIONS.HABITS)
    .doc(validatedHabitId);

  const lockReference = userReference
    .collection(COLLECTIONS.HABIT_DELETION_LOCKS)
    .doc(validatedHabitId);

  return db.runTransaction<HabitDeletionStatusResult>(
    async (transaction) => {
      const habitSnapshot =
        await transaction.get(habitReference);

      const lockSnapshot =
        await transaction.get(lockReference);

      if (!habitSnapshot.exists) {
        if (lockSnapshot.exists) {
          throw new HabitDeletionIntegrityError(
            "A deletion lock exists without its parent habit."
          );
        }

        return {
          status: "not-found",
          habitId: validatedHabitId,
        };
      }

      const habitData = habitSnapshot.data();

      if (
        !habitData ||
        habitData.id !== validatedHabitId ||
        habitData.userId !== userId
      ) {
        throw new HabitDeletionIntegrityError(
          "The habit ownership or identity is invalid."
        );
      }

      if (!lockSnapshot.exists) {
        return {
          status: "not-started",
          habitId: validatedHabitId,
        };
      }

      const data = lockSnapshot.data();

      if (!data) {
        throw new HabitDeletionIntegrityError(
          "The deletion lock contains missing data."
        );
      }

      const lock = habitDeletionLockSchema.parse({
        ...data,

        habitCreatedAt: timestampToISOString(
          data.habitCreatedAt,
          "habitCreatedAt"
        ),

        createdAt: timestampToISOString(
          data.createdAt,
          "createdAt"
        ),

        updatedAt: timestampToISOString(
          data.updatedAt,
          "updatedAt"
        ),
      });

      if (
        lock.id !== validatedHabitId ||
        lock.habitId !== validatedHabitId ||
        lock.userId !== userId
      ) {
        throw new HabitDeletionIntegrityError(
          "The deletion lock identity is invalid."
        );
      }

      if (
        lock.habitVersion !== habitData.version ||
        !(data.habitCreatedAt instanceof Timestamp) ||
        !(habitData.createdAt instanceof Timestamp) ||
        !data.habitCreatedAt.isEqual(
          habitData.createdAt
        )
      ) {
        throw new HabitDeletionIntegrityError(
          "The deletion lock no longer matches its parent habit."
        );
      }

      return {
        status: "in-progress",
        habitId: validatedHabitId,
        lockVersion: lock.version,
        progress: getHabitDeletionProgress(lock),
      };
    }
  );
}