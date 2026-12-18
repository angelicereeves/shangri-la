import {
  growthEntitySchema,
} from "@/lib/validation/growth/common";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  isCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Stored entity identity
========================================================= */

export interface GrowthStoredEntityExpectation {
  readonly documentId: string;
  readonly userId: string;
}

/* =========================================================
   Integrity errors
========================================================= */

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Stored entity metadata validation
========================================================= */

export function assertGrowthStoredEntityIntegrity(
  value: unknown,
  expectation: GrowthStoredEntityExpectation,
): void {
  if (
    !growthEntityIdSchema.safeParse(
      expectation.documentId,
    ).success ||
    !growthUserIdSchema.safeParse(
      expectation.userId,
    ).success
  ) {
    return integrityError(
      "Invalid stored Growth entity expectation.",
    );
  }

  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return integrityError(
      "Stored Growth entity must be an object.",
    );
  }

  const entity = value as Record<string, unknown>;

  const metadata = growthEntitySchema.safeParse({
    id: entity.id,
    userId: entity.userId,
    schemaVersion: entity.schemaVersion,
    version: entity.version,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  });

  if (!metadata.success) {
    return integrityError(
      "Stored Growth entity metadata is invalid.",
    );
  }

  if (metadata.data.id !== expectation.documentId) {
    return integrityError(
      "Stored Growth entity identifier mismatch.",
    );
  }

  if (metadata.data.userId !== expectation.userId) {
    return integrityError(
      "Stored Growth entity ownership mismatch.",
    );
  }

  if (entity.archivedAt !== undefined) {
    if (
      !isCanonicalGrowthTimestamp(entity.archivedAt)
    ) {
      return integrityError(
        "Stored Growth archive timestamp is invalid.",
      );
    }

    if (
      entity.archivedAt < metadata.data.createdAt
    ) {
      return integrityError(
        "Growth archive time precedes creation.",
      );
    }

    if (
      entity.archivedAt > metadata.data.updatedAt
    ) {
      return integrityError(
        "Growth archive time follows the last update.",
      );
    }
  }
}
