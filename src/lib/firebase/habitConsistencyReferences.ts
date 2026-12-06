import { doc } from "firebase/firestore";

import { db } from "./client";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import type {
  UserId,
} from "@/types/common";

/* =========================================================
   Habit Consistency Metadata Document

   Each account has one deterministic consistency document.

   The document contains persistent metadata used to detect
   permanent habit deletion transitions during retrieval.
========================================================= */

export function habitConsistencyDocument(
  uid: UserId,
) {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  return doc(
    db,
    COLLECTIONS.USERS,
    validatedUid,
    COLLECTIONS.HABIT_METADATA,
    DOCUMENTS.HABIT_CONSISTENCY,
  );
}