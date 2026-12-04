import {
  getDocFromServer,
  type Transaction,
} from "firebase/firestore";

import {
  habitDeletionLockDocument,
} from "./habitDeletionReferences";

import {
  deserializeHabitDeletionLock,
} from "./habitDeletionSerialization";

import {
  assertHabitNotBeingDeleted,
  assertHabitDeletionLockOwnership,
} from "@/features/habits/utils/deletion";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import type {
  Habit,
} from "@/types/habits";

import type {
  HabitDeletionLock,
} from "@/types/habitDeletion";

/* =========================================================
   SERVER READ
========================================================= */

export async function readHabitDeletionLock(
  uid: string,
  habitId: string,
): Promise<HabitDeletionLock | null> {
  const validUid = habitEntityIdSchema.parse(uid);
  const validHabitId = habitEntityIdSchema.parse(habitId);

  const reference = habitDeletionLockDocument(
    validUid,
    validHabitId,
  );

  const snapshot = await getDocFromServer(reference);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeHabitDeletionLock(
    snapshot,
    validUid,
  );
}

/* =========================================================
   TRANSACTIONAL READ
========================================================= */

export async function readHabitDeletionLockInTransaction(
  transaction: Transaction,
  uid: string,
  habitId: string,
): Promise<HabitDeletionLock | null> {
  const validUid = habitEntityIdSchema.parse(uid);
  const validHabitId = habitEntityIdSchema.parse(habitId);

  const reference = habitDeletionLockDocument(
    validUid,
    validHabitId,
  );

  const snapshot = await transaction.get(reference);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeHabitDeletionLock(
    snapshot,
    validUid,
  );
}

/* =========================================================
   SHARED MUTATION GUARD
========================================================= */

export function assertHabitMutationAllowed(
  habit: Habit,
  lock: HabitDeletionLock | null,
): void {
  if (lock !== null) {
    assertHabitDeletionLockOwnership(
      lock,
      habit,
    );
  }

  assertHabitNotBeingDeleted(lock);
}

/* =========================================================
   SERVER MUTATION GUARD
========================================================= */

export async function assertHabitMutationAllowedFromServer(
  habit: Habit,
): Promise<void> {
  const lock = await readHabitDeletionLock(
    habit.userId,
    habit.id,
  );

  assertHabitMutationAllowed(
    habit,
    lock,
  );
}

/* =========================================================
   TRANSACTIONAL MUTATION GUARD
========================================================= */

export async function assertHabitMutationAllowedInTransaction(
  transaction: Transaction,
  habit: Habit,
): Promise<void> {
  const lock = await readHabitDeletionLockInTransaction(
    transaction,
    habit.userId,
    habit.id,
  );

  assertHabitMutationAllowed(
    habit,
    lock,
  );
}