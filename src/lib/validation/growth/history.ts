import { z } from "zod";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  GROWTH_REVISION_ENTITY_TYPES,
} from "@/types/growth/history";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
  growthSchemaVersionSchema,
  growthOperationIdSchema,
  growthEventSequenceSchema,
  growthRevisionNumberSchema,
  growthNotesSchema,
} from "./primitives";

/* =========================================================
   Historical identity
========================================================= */

export const growthHistoricalIdentityShape = {
  id: growthEntityIdSchema,
  userId: growthUserIdSchema,
  schemaVersion: growthSchemaVersionSchema,
};

/* =========================================================
   Event metadata
========================================================= */

export const growthHistoricalEventShape = {
  ...growthHistoricalIdentityShape,

  entityId: growthEntityIdSchema,

  sequence: growthEventSequenceSchema,

  occurredAt: growthCanonicalTimestampSchema,

  recordedAt: growthCanonicalTimestampSchema,

  operationId: growthOperationIdSchema,
};

export const growthHistoricalEventSchema =
  z.strictObject(growthHistoricalEventShape);

/* =========================================================
   Revision chain
========================================================= */

export const growthRevisionChainSchema = z.union([
  z.strictObject({
    action: z.literal("created"),

    revisionNumber: z.literal(1),
  }),

  z.strictObject({
    action: z.enum([
      "corrected",
      "voided",
      "restored",
    ]),

    revisionNumber:
      growthRevisionNumberSchema.min(2),

    previousRevisionId: growthEntityIdSchema,
  }),
]);

/* =========================================================
   Revision metadata
========================================================= */

export const growthRevisionMetadataShape = {
  ...growthHistoricalIdentityShape,

  entityType: z.enum(
    GROWTH_REVISION_ENTITY_TYPES,
  ),

  entityId: growthEntityIdSchema,

  operationId: growthOperationIdSchema,

  recordedAt: growthCanonicalTimestampSchema,

  reason: growthNotesSchema.optional(),
};

export const growthRevisionMetadataSchema =
  z.strictObject(growthRevisionMetadataShape);

/* =========================================================
   Revision pointers
========================================================= */

export const growthRevisionPointerSchema =
  z.strictObject({
    currentRevisionId: growthEntityIdSchema,

    revisionNumber: growthRevisionNumberSchema,
  });
