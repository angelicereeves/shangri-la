import "server-only";

import {
  assertGrowthPathCandidateStructure,
  assertGrowthPathStoredStructure,
} from "./pathMutationStructure";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Controlled mutation metadata
========================================================= */

function assertControlledMutationMetadata(
  stored: GrowthPath | GrowthPathStep,
  candidate: GrowthPath | GrowthPathStep,
  documentId: string,
  userId: string,
): void {
  /*
   * Stored documents must already represent authoritative
   * persistence state.
   *
   * Intermediate candidates may contain lifecycle timestamps
   * belonging to the pending mutation. Their complete schema
   * validation occurs after trusted metadata resolution.
   */

  assertGrowthPathStoredStructure(stored);

  assertGrowthPathCandidateStructure(candidate);

  assertGrowthStoredEntityIntegrity(
    stored,
    {
      documentId,
      userId,
    },
  );

  const controlledFields = [
    "id",
    "userId",
    "schemaVersion",
    "createdAt",
    "version",
    "updatedAt",
  ] as const;

  for (const field of controlledFields) {
    if (candidate[field] !== stored[field]) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        `Development path mutation changed controlled metadata: ${field}.`,
      );
    }
  }
}

/* =========================================================
   Development path mutation integrity
========================================================= */

export function assertGrowthPathMutationIntegrity(
  stored: GrowthPath,
  candidate: GrowthPath,
  documentId: string,
  userId: string,
): void {
  assertControlledMutationMetadata(
    stored,
    candidate,
    documentId,
    userId,
  );
}

/* =========================================================
   Development path step mutation integrity
========================================================= */

export function assertGrowthPathStepMutationIntegrity(
  stored: GrowthPathStep,
  candidate: GrowthPathStep,
  documentId: string,
  userId: string,
): void {
  assertControlledMutationMetadata(
    stored,
    candidate,
    documentId,
    userId,
  );

  if (candidate.pathId !== stored.pathId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path step parent cannot be modified.",
    );
  }
}
