import "server-only";

import { createHash } from "node:crypto";

import {
  isGrowthCollectionName,
  type GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthEntityIdSchema,
  growthOperationIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  createCollaborativeReceiptId,
} from "../mutationIdentity";

const OPERATION_NAMESPACE =
  "growth-collaborative-operation-v1";

const DOCUMENT_NAMESPACE =
  "growth-collaborative-document-v1";

const SHA256_IDENTIFIER_PATTERN =
  /^[a-f0-9]{64}$/;

const ALLOCATION_PURPOSE_PATTERN =
  /^[a-z][a-z0-9-]{0,63}$/;

/* =========================================================
   Identity contracts
========================================================= */

export interface GrowthCollaborativeMutationIdentityInput {
  readonly actorUserId: string;
  readonly ownerUserId: string;
  readonly mutationId: string;
}

export interface GrowthCollaborativeDocumentAllocation {
  readonly collection: GrowthCollectionName;
  readonly purpose: string;
  readonly index: number;
}

export interface GrowthCollaborativeMutationIdentity {
  readonly relationshipReceiptId: string;
  readonly operationId: string;

  allocateDocumentId(
    allocation: GrowthCollaborativeDocumentAllocation,
  ): string;
}

/* =========================================================
   Validation
========================================================= */

function identityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Invalid collaborative Growth mutation identity.",
  );
}

function hashIdentity(
  components: readonly (string | number)[],
): string {
  return createHash("sha256")
    .update(JSON.stringify(components), "utf8")
    .digest("hex");
}

function assertGeneratedIdentifier(
  identifier: string,
): void {
  if (
    !SHA256_IDENTIFIER_PATTERN.test(identifier) ||
    !growthEntityIdSchema.safeParse(identifier).success ||
    !growthOperationIdSchema.safeParse(identifier).success ||
    !relationshipIdentifierSchema.safeParse(identifier).success
  ) {
    identityFailure();
  }
}

/* =========================================================
   Deterministic mutation identity
========================================================= */

export function createGrowthCollaborativeMutationIdentity(
  input: GrowthCollaborativeMutationIdentityInput,
): GrowthCollaborativeMutationIdentity {
  const {
    actorUserId,
    ownerUserId,
    mutationId,
  } = input;

  if (
    !relationshipIdentifierSchema.safeParse(actorUserId).success ||
    !relationshipIdentifierSchema.safeParse(ownerUserId).success ||
    !relationshipIdentifierSchema.safeParse(mutationId).success ||
    !growthUserIdSchema.safeParse(ownerUserId).success ||
    actorUserId === ownerUserId
  ) {
    identityFailure();
  }

  const relationshipReceiptId =
    createCollaborativeReceiptId(
      actorUserId,
      mutationId,
    );

  assertGeneratedIdentifier(
    relationshipReceiptId,
  );

  const operationId = hashIdentity([
    OPERATION_NAMESPACE,
    ownerUserId,
    relationshipReceiptId,
  ]);

  assertGeneratedIdentifier(operationId);

  function allocateDocumentId(
    allocation: GrowthCollaborativeDocumentAllocation,
  ): string {
    const {
      collection,
      purpose,
      index,
    } = allocation;

    if (
      !isGrowthCollectionName(collection) ||
      typeof purpose !== "string" ||
      !ALLOCATION_PURPOSE_PATTERN.test(purpose) ||
      !Number.isSafeInteger(index) ||
      index < 0 ||
      Object.is(index, -0)
    ) {
      identityFailure();
    }

    const documentId = hashIdentity([
      DOCUMENT_NAMESPACE,
      operationId,
      collection,
      purpose,
      index,
    ]);

    assertGeneratedIdentifier(documentId);

    return documentId;
  }

  return Object.freeze({
    relationshipReceiptId,
    operationId,
    allocateDocumentId,
  });
}
