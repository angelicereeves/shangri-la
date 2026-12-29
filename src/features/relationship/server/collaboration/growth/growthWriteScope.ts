import "server-only";

import {
  DocumentReference,
  type Firestore,
} from "firebase-admin/firestore";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthStagedWrite,
  GrowthStagedWriteKind,
  GrowthWriteAuthorization,
} from "./growthWriteBuffer";

export interface GrowthDocumentWritePermission {
  readonly collection: GrowthCollectionName;
  readonly documentId: string;
  readonly kind: GrowthStagedWriteKind;
}

export interface GrowthWriteScope {
  readonly ownerUserId: string;
  readonly documents:
    readonly GrowthDocumentWritePermission[];
}

function denyWrite(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Growth write is outside the authorized collaboration scope.",
  );
}

export function createGrowthWriteAuthorization(
  database: Firestore,
  scope: GrowthWriteScope,
): GrowthWriteAuthorization {
  const ownerUserId = scope.ownerUserId;

  const allowedDocuments = scope.documents.map(
    (permission) => {
      if (
        permission.kind !== "create" &&
        permission.kind !== "set"
      ) {
        return denyWrite();
      }

      return {
        kind: permission.kind,
        reference: growthAdminDocument(
          database,
          ownerUserId,
          permission.collection,
          permission.documentId,
        ),
      };
    },
  );

  return function authorizeWrite(
    write: GrowthStagedWrite,
  ): void {
    if (
      !(write.reference instanceof DocumentReference) ||
      write.reference.firestore !== database
    ) {
      denyWrite();
    }

    if (
      write.kind !== "create" &&
      write.kind !== "set"
    ) {
      denyWrite();
    }

    const authorized = allowedDocuments.some(
      (permission) =>
        permission.kind === write.kind &&
        permission.reference.isEqual(write.reference),
    );

    if (!authorized) {
      denyWrite();
    }
  };
}
