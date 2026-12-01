import {
  doc,
} from "firebase/firestore";

import { db } from "./client";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  SCHEDULE_REVISION_COLLECTION,
  SCHEDULE_REVISION_DOCUMENT,
} from "@/config/scheduleRevision";

import {
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import type {
  UserId,
} from "@/types/common";

/* =========================================================
   Schedule revision document reference
========================================================= */

export function scheduleRevisionDocument(
  uid: UserId
) {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  return doc(
    db,
    COLLECTIONS.USERS,
    validatedUid,
    SCHEDULE_REVISION_COLLECTION,
    SCHEDULE_REVISION_DOCUMENT
  );
}