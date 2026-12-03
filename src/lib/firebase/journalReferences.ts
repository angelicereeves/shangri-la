import {
  collection,
  doc,
} from "firebase/firestore";

import { db } from "./client";

import { COLLECTIONS } from "@/config/database";

import {
  journalEntityIdSchema,
} from "@/lib/validation/journal";

import type {
  EntityId,
  UserId,
} from "@/types/common";

/* =========================================================
   Journal collection
========================================================= */

export function journalEntriesCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    journalEntityIdSchema.parse(uid),
    COLLECTIONS.JOURNAL_ENTRIES
  );
}

/* =========================================================
   Individual journal entry
========================================================= */

export function journalEntryDocument(
  uid: UserId,
  entryId: EntityId
) {
  return doc(
    journalEntriesCollection(uid),
    journalEntityIdSchema.parse(entryId)
  );
}

/* =========================================================
   Generate a new journal document reference
========================================================= */

export function newJournalEntryDocument(
  uid: UserId
) {
  return doc(
    journalEntriesCollection(uid)
  );
}