import "server-only";

import {
  assertGrowthPathCandidateStructure,
  assertGrowthPathStoredStructure,
} from "./pathMutationStructure";

import { isDeepStrictEqual } from "node:util";

import type { z } from "zod";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  serializeGrowthDocument,
} from "@/lib/firebase/growthSerialization";

import {
  prepareValidatedGrowthDocument,
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Canonical mutation comparison
========================================================= */

function hasCanonicalMutationChanges<
  Entity extends GrowthPath | GrowthPathStep,
>(
  stored: Entity,
  candidate: Entity,
  schema: z.ZodType,
  timestamp: string,
): boolean {
  /*
   * Validate authoritative state independently.
   * A malformed stored document must never become
   * acceptable through candidate normalization.
   */

  assertGrowthPathStoredStructure(stored);

  parseCanonicalGrowthDocument(
    stored,
    schema,
  );

  /*
   * Reject unsupported candidate structures before
   * applying temporary comparison metadata.
   */

  assertGrowthPathCandidateStructure(candidate);

  const structural =
    serializeGrowthDocument(candidate);

  const validatedTimestamp =
    growthCanonicalTimestampSchema.safeParse(
      timestamp,
    );

  if (!validatedTimestamp.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path comparison timestamp.",
    );
  }

  /*
   * A shared comparison timestamp allows pending
   * lifecycle values to be validated without
   * consuming an entity version.
   *
   * Preserve the stored timestamp when evaluating
   * a possible no-op with an earlier operation time.
   * Actual changed mutations remain subject to
   * trusted update metadata validation.
   */

  const comparisonTimestamp =
    Date.parse(validatedTimestamp.data) >=
    Date.parse(stored.updatedAt)
      ? validatedTimestamp.data
      : stored.updatedAt;

  const canonicalStored =
    prepareValidatedGrowthDocument(
      {
        ...stored,
        updatedAt: comparisonTimestamp,
      },
      schema,
    );

  const canonicalCandidate =
    prepareValidatedGrowthDocument(
      {
        ...structural,
        updatedAt: comparisonTimestamp,
      },
      schema,
    );

  return !isDeepStrictEqual(
    canonicalStored,
    canonicalCandidate,
  );
}

/* =========================================================
   Development path change detection
========================================================= */

export function hasGrowthPathMutationChanges(
  stored: GrowthPath,
  candidate: GrowthPath,
  timestamp: string,
): boolean {
  return hasCanonicalMutationChanges(
    stored,
    candidate,
    growthPathSchema,
    timestamp,
  );
}

/* =========================================================
   Development path step change detection
========================================================= */

export function hasGrowthPathStepMutationChanges(
  stored: GrowthPathStep,
  candidate: GrowthPathStep,
  timestamp: string,
): boolean {
  return hasCanonicalMutationChanges(
    stored,
    candidate,
    growthPathStepSchema,
    timestamp,
  );
}
