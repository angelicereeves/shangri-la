import "server-only";

import type {
  Firestore,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  growthCollectionPathString,
  growthDocumentPathString,
} from "./growthPaths";

/* =========================================================
   Server Growth collection references
========================================================= */

export function growthAdminCollection(
  firestore: Firestore,
  userId: string,
  collectionName: GrowthCollectionName,
) {
  return firestore.collection(
    growthCollectionPathString(
      userId,
      collectionName,
    ),
  );
}

/* =========================================================
   Server Growth document references
========================================================= */

export function growthAdminDocument(
  firestore: Firestore,
  userId: string,
  collectionName: GrowthCollectionName,
  documentId: string,
) {
  return firestore.doc(
    growthDocumentPathString(
      userId,
      collectionName,
      documentId,
    ),
  );
}

/* =========================================================
   Server-generated document references
========================================================= */

export function newGrowthAdminDocument(
  firestore: Firestore,
  userId: string,
  collectionName: GrowthCollectionName,
) {
  return growthAdminCollection(
    firestore,
    userId,
    collectionName,
  ).doc();
}

/* =========================================================
   Singleton references
========================================================= */

export function growthAdminConfigurationDocument(
  firestore: Firestore,
  userId: string,
) {
  return growthAdminDocument(
    firestore,
    userId,
    COLLECTIONS.GROWTH_METADATA,
    "configuration",
  );
}

export function growthAdminSkillGraphDocument(
  firestore: Firestore,
  userId: string,
) {
  return growthAdminDocument(
    firestore,
    userId,
    COLLECTIONS.GROWTH_METADATA,
    "skillGraph",
  );
}

export function growthAdminCurrentTimerDocument(
  firestore: Firestore,
  userId: string,
) {
  return growthAdminDocument(
    firestore,
    userId,
    COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    "current",
  );
}

/* =========================================================
   Internal persistence references
========================================================= */

export function growthAdminOperationReceiptDocument(
  firestore: Firestore,
  userId: string,
  operationId: string,
) {
  return growthAdminDocument(
    firestore,
    userId,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    operationId,
  );
}

export function growthAdminUniqueKeyDocument(
  firestore: Firestore,
  userId: string,
  keyId: string,
) {
  return growthAdminDocument(
    firestore,
    userId,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    keyId,
  );
}
