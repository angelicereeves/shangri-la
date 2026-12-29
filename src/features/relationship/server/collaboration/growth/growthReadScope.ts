import "server-only";

import {
  DocumentReference,
  Query,
  type Firestore,
} from "firebase-admin/firestore";

import {
  type GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export interface GrowthDocumentReadPermission {
  readonly collection: GrowthCollectionName;
  readonly documentId: string;
}

export type GrowthQueryReadPermission =
  | {
      readonly collection: GrowthCollectionName;
      readonly kind: "collection";
    }
  | {
      readonly collection: GrowthCollectionName;
      readonly kind: "equality";
      readonly field: string;
      readonly value: string;
    };

export interface GrowthReadScope {
  readonly ownerUserId: string;

  readonly documents: readonly GrowthDocumentReadPermission[];

  readonly queries: readonly GrowthQueryReadPermission[];
}

function denyRead(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Growth read is outside the authorized collaboration scope.",
  );
}

export function createGrowthReadAuthorization(
  database: Firestore,
  scope: GrowthReadScope,
) {
  const ownerUserId = scope.ownerUserId;

  const allowedDocuments = scope.documents.map(
    (permission) =>
      growthAdminDocument(
        database,
        ownerUserId,
        permission.collection,
        permission.documentId,
      ),
  );

  const allowedQueries: Query[] = scope.queries.map(
    (permission) => {
      const collection = growthAdminCollection(
        database,
        ownerUserId,
        permission.collection,
      );

      switch (permission.kind) {
        case "collection":
          return collection;

        case "equality":
          return collection.where(
            permission.field,
            "==",
            permission.value,
          );

        default:
          return denyRead();
      }
    },
  );

  function assertDocumentRead(
    reference: DocumentReference,
  ): void {
    if (
      !(reference instanceof DocumentReference) ||
      reference.firestore !== database
    ) {
      denyRead();
    }

    if (
      !allowedDocuments.some(
        (allowed) => allowed.isEqual(reference),
      )
    ) {
      denyRead();
    }
  }

  function assertQueryRead(
    query: Query,
  ): void {
    if (
      !(query instanceof Query) ||
      query.firestore !== database
    ) {
      denyRead();
    }

    if (
      !allowedQueries.some(
        (allowed) => allowed.isEqual(query),
      )
    ) {
      denyRead();
    }
  }

  return Object.freeze({
    assertDocumentRead,
    assertQueryRead,
  });
}
