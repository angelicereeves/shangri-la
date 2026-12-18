import {
  collection,
  doc,
} from "firebase/firestore";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCollectionName,
  GrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import {
  growthReadableCollectionPath,
  growthReadableDocumentPath,
} from "./growthPaths";

import { db } from "./client";

/* =========================================================
   Client-readable Growth collection references
========================================================= */

export function growthCollection(
  userId: string,
  collectionName: GrowthOwnerReadableCollection,
) {
  const [root, uid, name] =
    growthReadableCollectionPath(
      userId,
      collectionName,
    );

  return collection(
    db,
    root,
    uid,
    name,
  );
}

/* =========================================================
   Client-readable Growth document references
========================================================= */

export function growthDocument(
  userId: string,
  collectionName: GrowthCollectionName,
  documentId: string,
) {
  const [root, uid, name, id] =
    growthReadableDocumentPath(
      userId,
      collectionName,
      documentId,
    );

  return doc(
    db,
    root,
    uid,
    name,
    id,
  );
}

/* =========================================================
   Explicit singleton references
========================================================= */

export function growthConfigurationDocument(
  userId: string,
) {
  return growthDocument(
    userId,
    COLLECTIONS.GROWTH_METADATA,
    "configuration",
  );
}

export function growthCurrentTimerDocument(
  userId: string,
) {
  return growthDocument(
    userId,
    COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    "current",
  );
}
