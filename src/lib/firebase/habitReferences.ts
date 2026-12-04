import {
  collection,
  doc,
} from "firebase/firestore";

import { db } from "./client";

import { COLLECTIONS } from "@/config/database";

import {
  habitEntityIdSchema,
  habitDateKeySchema,
} from "@/lib/validation/habits";

import type {
  DateKey,
  EntityId,
  UserId,
} from "@/types/common";

/* =========================================================
   Habit collection
========================================================= */

export function habitsCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    habitEntityIdSchema.parse(uid),
    COLLECTIONS.HABITS
  );
}

/* =========================================================
   Individual habit document
========================================================= */

export function habitDocument(
  uid: UserId,
  habitId: EntityId
) {
  return doc(
    habitsCollection(uid),
    habitEntityIdSchema.parse(habitId)
  );
}

/* =========================================================
   Generate a new habit document reference
========================================================= */

export function newHabitDocument(
  uid: UserId
) {
  return doc(
    habitsCollection(uid)
  );
}

/* =========================================================
   Habit revision collection
========================================================= */

export function habitRevisionsCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    habitEntityIdSchema.parse(uid),
    COLLECTIONS.HABIT_REVISIONS
  );
}

/* =========================================================
   Individual habit revision document
========================================================= */

export function habitRevisionDocument(
  uid: UserId,
  revisionId: EntityId
) {
  return doc(
    habitRevisionsCollection(uid),
    habitEntityIdSchema.parse(revisionId)
  );
}

/* =========================================================
   Generate a new habit revision document reference
========================================================= */

export function newHabitRevisionDocument(
  uid: UserId
) {
  return doc(
    habitRevisionsCollection(uid)
  );
}

/* =========================================================
   Habit records collection
========================================================= */

export function habitRecordsCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    habitEntityIdSchema.parse(uid),
    COLLECTIONS.HABIT_RECORDS
  );
}

/* =========================================================
   Deterministic habit record identifier

   Each habit may have exactly one record per calendar
   date.

   The date is always stored as YYYY-MM-DD.
========================================================= */

export function getHabitRecordId(
  habitId: EntityId,
  dateKey: DateKey
): EntityId {
  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const validatedDateKey =
    habitDateKeySchema.parse(dateKey);

  return habitEntityIdSchema.parse(
    `${validatedHabitId}_${validatedDateKey}`
  );
}

/* =========================================================
   Individual habit record by document identifier
========================================================= */

export function habitRecordDocument(
  uid: UserId,
  recordId: EntityId
) {
  return doc(
    habitRecordsCollection(uid),
    habitEntityIdSchema.parse(recordId)
  );
}

/* =========================================================
   Individual habit record by habit and calendar date

   All daily record mutations should use this reference
   to prevent duplicate records.
========================================================= */

export function habitRecordForDateDocument(
  uid: UserId,
  habitId: EntityId,
  dateKey: DateKey
) {
  return habitRecordDocument(
    uid,
    getHabitRecordId(
      habitId,
      dateKey
    )
  );
}