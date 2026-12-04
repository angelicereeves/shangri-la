import {
  collection,
  doc,
} from "firebase/firestore";

import { db } from "./client";

import { COLLECTIONS } from "@/config/database";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import type {
  EntityId,
  UserId,
} from "@/types/common";

/* =========================================================
   Habit Deletion Locks Collection
========================================================= */

export function habitDeletionLocksCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    habitEntityIdSchema.parse(uid),
    COLLECTIONS.HABIT_DELETION_LOCKS
  );
}

/* =========================================================
   Deterministic Habit Deletion Lock

   Each habit can have only one deletion lock.
   The lock document ID must match the habit ID.
========================================================= */

export function habitDeletionLockDocument(
  uid: UserId,
  habitId: EntityId
) {
  return doc(
    habitDeletionLocksCollection(uid),
    habitEntityIdSchema.parse(habitId)
  );
}

/* =========================================================
   Generate Unique Deletion Operation Identifier

   This generates an identifier without creating a
   Firestore document.
========================================================= */

export function newHabitDeletionOperationId(
  uid: UserId
): EntityId {
  return habitEntityIdSchema.parse(
    doc(
      habitDeletionLocksCollection(uid)
    ).id
  );
}