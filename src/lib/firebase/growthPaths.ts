import { COLLECTIONS } from "@/config/database";

import {
  isGrowthCollectionName,
  canReadGrowthDocument,
  canListGrowthCollection,
} from "@/config/growthPersistence";

import type {
  GrowthCollectionName,
  GrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import {
  growthUserIdSchema,
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

/* =========================================================
   Validated Growth paths
========================================================= */

export type GrowthCollectionPath = readonly [
  typeof COLLECTIONS.USERS,
  string,
  GrowthCollectionName,
];

export type GrowthDocumentPath = readonly [
  ...GrowthCollectionPath,
  string,
];

export function growthCollectionPath(
  userId: string,
  collection: GrowthCollectionName,
): GrowthCollectionPath {
  const validatedUserId = growthUserIdSchema.parse(userId);

  if (!isGrowthCollectionName(collection)) {
    throw new Error("Unknown Growth collection.");
  }

  return [
    COLLECTIONS.USERS,
    validatedUserId,
    collection,
  ];
}

export function growthDocumentPath(
  userId: string,
  collection: GrowthCollectionName,
  documentId: string,
): GrowthDocumentPath {
  const parent = growthCollectionPath(
    userId,
    collection,
  );

  const validatedDocumentId =
    growthEntityIdSchema.parse(documentId);

  return [
    ...parent,
    validatedDocumentId,
  ];
}

/* =========================================================
   Client-readable paths

   These restrictions supplement Firestore security rules.
========================================================= */

export function growthReadableCollectionPath(
  userId: string,
  collection: GrowthOwnerReadableCollection,
): GrowthCollectionPath {
  const path = growthCollectionPath(
    userId,
    collection,
  );

  if (!canListGrowthCollection(collection)) {
    throw new Error(
      "This Growth collection cannot be listed by clients.",
    );
  }

  return path;
}

export function growthReadableDocumentPath(
  userId: string,
  collection: GrowthCollectionName,
  documentId: string,
): GrowthDocumentPath {
  const path = growthDocumentPath(
    userId,
    collection,
    documentId,
  );

  if (!canReadGrowthDocument(collection, documentId)) {
    throw new Error(
      "This Growth document cannot be read by clients.",
    );
  }

  return path;
}

/* =========================================================
   String paths for Firebase Admin
========================================================= */

export function growthCollectionPathString(
  userId: string,
  collection: GrowthCollectionName,
): string {
  return growthCollectionPath(
    userId,
    collection,
  ).join("/");
}

export function growthDocumentPathString(
  userId: string,
  collection: GrowthCollectionName,
  documentId: string,
): string {
  return growthDocumentPath(
    userId,
    collection,
    documentId,
  ).join("/");
}
