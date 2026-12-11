import { z } from "zod";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthHistoricalEventSchema,
} from "@/lib/validation/growth/history";

import {
  currentGrowthTimestamp,
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  getNextGrowthEventSequence,
} from "./counterAdvancement";

/* =========================================================
   Historical event metadata contracts
========================================================= */

export type GrowthHistoricalEventMetadata =
  Readonly<z.output<typeof growthHistoricalEventSchema>>;

export interface GrowthHistoricalEventMetadataInput {
  readonly documentId: string;

  readonly userId: string;

  readonly entityId: string;

  readonly operationId: string;

  readonly occurredAt: string;

  readonly recordedAt?: string;

  readonly previousSequence: number | undefined;
}

/* =========================================================
   Historical event metadata construction
========================================================= */

/**
 * Constructs metadata for a newly recorded historical event.
 *
 * Identity, ownership, operation identity and recording time
 * must originate from trusted server-side mutation context.
 *
 * The previous sequence must originate from the authoritative
 * event stream within the mutation transaction.
 *
 * Undefined previous sequence represents an empty stream.
 *
 * Occurrence time may be retrospective and does not influence
 * sequence allocation.
 *
 * This function does not perform authorization, reference
 * validation, stream selection or Firestore writes.
 */
export function createGrowthHistoricalEventMetadata(
  input: GrowthHistoricalEventMetadataInput,
): GrowthHistoricalEventMetadata {
  const recordedAt =
    input.recordedAt === undefined
      ? currentGrowthTimestamp()
      : input.recordedAt;

  assertCanonicalGrowthTimestamp(input.occurredAt);
  assertCanonicalGrowthTimestamp(recordedAt);

  const sequence =
    getNextGrowthEventSequence(
      input.previousSequence,
    );

  const candidate = {
    id: input.documentId,

    userId: input.userId,

    schemaVersion: GROWTH_SCHEMA_VERSION,

    entityId: input.entityId,

    sequence,

    occurredAt: input.occurredAt,

    recordedAt,

    operationId: input.operationId,
  };

  const parsed =
    growthHistoricalEventSchema.safeParse(candidate);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Cannot construct valid Growth historical event metadata.",
    );
  }

  return parsed.data;
}
