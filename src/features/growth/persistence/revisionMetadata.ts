import { z } from "zod";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import type {
  GrowthRevisionAction,
  GrowthRevisionEntityType,
} from "@/types/growth/history";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthRevisionMetadataSchema,
  growthRevisionChainSchema,
  growthRevisionPointerSchema,
} from "@/lib/validation/growth/history";

import {
  currentGrowthTimestamp,
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  serializeGrowthDocument,
} from "@/lib/firebase/growthSerialization";

import {
  getInitialGrowthRevisionNumber,
  getNextGrowthRevisionNumber,
} from "./counterAdvancement";

/* =========================================================
   Revision metadata contracts
========================================================= */

export type GrowthPreparedRevisionMetadata =
  Readonly<
    z.output<typeof growthRevisionMetadataSchema> &
    z.output<typeof growthRevisionChainSchema>
  >;

interface GrowthRevisionConstructionBase {
  readonly documentId: string;

  readonly userId: string;

  readonly entityType: GrowthRevisionEntityType;

  readonly entityId: string;

  readonly operationId: string;

  readonly recordedAt?: string;

  readonly reason?: string;
}

export interface GrowthInitialRevisionInput
  extends GrowthRevisionConstructionBase {
  readonly action: "created";
}

export interface GrowthSubsequentRevisionInput
  extends GrowthRevisionConstructionBase {
  readonly action: Exclude<
    GrowthRevisionAction,
    "created"
  >;

  readonly previous: unknown;

  readonly currentPointer: unknown;
}

/* =========================================================
   Revision metadata validation
========================================================= */

/**
 * Extracts and validates metadata from a complete historical
 * revision without interpreting its domain-specific snapshot.
 */
export function parseGrowthRevisionMetadata(
  value: unknown,
): GrowthPreparedRevisionMetadata {
  const document = (() => {
    try {
      return serializeGrowthDocument(value);
    } catch (error) {
      if (
        error instanceof GrowthDomainError &&
        error.code === "VALIDATION_FAILED"
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Stored Growth revision contains invalid document data.",
        );
      }

      throw error;
    }
  })();

  const metadata =
    growthRevisionMetadataSchema.safeParse({
      id: document.id,
      userId: document.userId,
      schemaVersion: document.schemaVersion,
      entityType: document.entityType,
      entityId: document.entityId,
      operationId: document.operationId,
      recordedAt: document.recordedAt,
      ...(document.reason !== undefined
        ? { reason: document.reason }
        : {}),
    });

  const chain =
    growthRevisionChainSchema.safeParse({
      action: document.action,
      revisionNumber: document.revisionNumber,

      ...(document.previousRevisionId !== undefined
        ? {
            previousRevisionId:
              document.previousRevisionId,
          }
        : {}),
    });

  if (!metadata.success || !chain.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth revision metadata.",
    );
  }

  if (
    chain.data.action !== "created" &&
    chain.data.previousRevisionId === metadata.data.id
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "A Growth revision cannot reference itself.",
    );
  }

  return {
    ...metadata.data,
    ...chain.data,
  };
}

/* =========================================================
   Common revision construction
========================================================= */

function constructRevisionBase(
  input: GrowthRevisionConstructionBase,
) {
  const recordedAt =
    input.recordedAt === undefined
      ? currentGrowthTimestamp()
      : input.recordedAt;

  assertCanonicalGrowthTimestamp(recordedAt);

  return {
    id: input.documentId,

    userId: input.userId,

    schemaVersion: GROWTH_SCHEMA_VERSION,

    entityType: input.entityType,

    entityId: input.entityId,

    operationId: input.operationId,

    recordedAt,

    ...(input.reason !== undefined
      ? { reason: input.reason }
      : {}),
  };
}

/* =========================================================
   Initial revision construction
========================================================= */

export function createGrowthInitialRevisionMetadata(
  input: GrowthInitialRevisionInput,
): GrowthPreparedRevisionMetadata {
  if (input.action !== "created") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "An initial Growth revision must use the created action.",
    );
  }

  return parseGrowthRevisionMetadata({
    ...constructRevisionBase(input),

    action: "created",

    revisionNumber:
      getInitialGrowthRevisionNumber(),
  });
}

/* =========================================================
   Subsequent revision construction
========================================================= */

/**
 * Constructs a successor to the authoritative current
 * revision.
 *
 * The previous revision and current pointer must originate
 * from the same authoritative entity within the transaction.
 *
 * Domain-specific correction, void and restore transition
 * policies are enforced separately.
 */
export function createGrowthSubsequentRevisionMetadata(
  input: GrowthSubsequentRevisionInput,
): GrowthPreparedRevisionMetadata {
  const previous =
    parseGrowthRevisionMetadata(input.previous);

  const pointer =
    growthRevisionPointerSchema.safeParse(
      input.currentPointer,
    );

  if (!pointer.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth current revision pointer.",
    );
  }

  if (
    previous.userId !== input.userId ||
    previous.entityType !== input.entityType ||
    previous.entityId !== input.entityId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Previous Growth revision belongs to another entity.",
    );
  }

  if (
    pointer.data.currentRevisionId !== previous.id ||
    pointer.data.revisionNumber !== previous.revisionNumber
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Previous Growth revision does not match the current pointer.",
    );
  }

  if (input.documentId === previous.id) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "A successor revision requires a new document identifier.",
    );
  }

  if (
    input.action !== "corrected" &&
    input.action !== "voided" &&
    input.action !== "restored"
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid subsequent Growth revision action.",
    );
  }

  const base =
    constructRevisionBase(input);

  if (base.recordedAt < previous.recordedAt) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth revision recording time precedes its predecessor.",
    );
  }

  return parseGrowthRevisionMetadata({
    ...base,

    action: input.action,

    revisionNumber:
      getNextGrowthRevisionNumber(
        previous.revisionNumber,
      ),

    previousRevisionId: previous.id,
  });
}

/* =========================================================
   Revision pointer construction
========================================================= */

export function createGrowthRevisionPointer(
  revision: unknown,
): z.output<typeof growthRevisionPointerSchema> {
  const metadata =
    parseGrowthRevisionMetadata(revision);

  return growthRevisionPointerSchema.parse({
    currentRevisionId: metadata.id,

    revisionNumber: metadata.revisionNumber,
  });
}
