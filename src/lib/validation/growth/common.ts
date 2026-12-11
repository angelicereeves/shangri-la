import { z } from "zod";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
  growthSchemaVersionSchema,
  growthEntityVersionSchema,
  growthProjectionVersionSchema,
  growthDateKeySchema,
  growthTimezoneSchema,
  growthOrderSchema,
  growthNormalizedTitleSchema,
  growthTagIdsSchema,
} from "./primitives";

/* =========================================================
   Common entity metadata
========================================================= */

export const growthEntityShape = {
  id: growthEntityIdSchema,
  userId: growthUserIdSchema,
  schemaVersion: growthSchemaVersionSchema,
  version: growthEntityVersionSchema,
  createdAt: growthCanonicalTimestampSchema,
  updatedAt: growthCanonicalTimestampSchema,
};

export const growthEntitySchema = z
  .strictObject(growthEntityShape)
  .refine(
    (entity) =>
      Date.parse(entity.updatedAt) >=
      Date.parse(entity.createdAt),
    {
      message: "Update time cannot precede creation time.",
      path: ["updatedAt"],
    },
  );

/* =========================================================
   Optional entity capabilities
========================================================= */

export const growthArchivableShape = {
  archivedAt: growthCanonicalTimestampSchema.optional(),
};

export const growthFavoriteShape = {
  favorite: z.boolean(),
};

export const growthOrderedShape = {
  order: growthOrderSchema,
};

export const growthSearchShape = {
  normalizedTitle: growthNormalizedTitleSchema,
};

export const growthProjectionShape = {
  projectionVersion: growthProjectionVersionSchema,
};

/* =========================================================
   Organization references
========================================================= */

export const growthOrganizationReferenceSchema =
  z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("domain"),
      id: growthEntityIdSchema,
    }),

    z.strictObject({
      kind: z.literal("category"),
      id: growthEntityIdSchema,
    }),

    z.strictObject({
      kind: z.literal("subcategory"),
      id: growthEntityIdSchema,
    }),
  ]);

export const growthOrganizationShape = {
  organization:
    growthOrganizationReferenceSchema.optional(),

  tagIds: growthTagIdsSchema,
};

/* =========================================================
   Regional time
========================================================= */

export const growthRegionalDateSchema =
  z.strictObject({
    dateKey: growthDateKeySchema,
    timezone: growthTimezoneSchema,
  });

export const growthRegionalOccurrenceSchema =
  z.strictObject({
    dateKey: growthDateKeySchema,
    timezone: growthTimezoneSchema,
    occurredAt: growthCanonicalTimestampSchema,
  });

/* =========================================================
   Concurrency metadata
========================================================= */

export const growthVersionExpectationSchema =
  z.strictObject({
    expectedVersion: growthEntityVersionSchema,
  });
