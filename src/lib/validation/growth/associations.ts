import { z } from "zod";

import {
  GROWTH_REFERENCE_ENTITY_TYPES,
  GROWTH_GOAL_REFERENCE_TYPES,
} from "@/types/growth/associations";

import {
  growthEntityIdSchema,
  growthTitleSchema,
} from "./primitives";

/* =========================================================
   Internal references
========================================================= */

export const growthInternalReferenceSchema =
  z.strictObject({
    module: z.literal("growth"),

    entityType: z.enum(
      GROWTH_REFERENCE_ENTITY_TYPES,
    ),

    entityId: growthEntityIdSchema,
  });

/* =========================================================
   External references
========================================================= */

export const growthGoalReferenceSchema =
  z.strictObject({
    module: z.literal("goals"),

    entityType: z.enum(
      GROWTH_GOAL_REFERENCE_TYPES,
    ),

    entityId: growthEntityIdSchema,
  });

export const growthHabitReferenceSchema =
  z.strictObject({
    module: z.literal("habits"),

    entityType: z.literal("habit"),

    entityId: growthEntityIdSchema,
  });

export const growthJournalReferenceSchema =
  z.strictObject({
    module: z.literal("journal"),

    entityType: z.literal("entry"),

    entityId: growthEntityIdSchema,
  });

/* =========================================================
   Reference union
========================================================= */

export const growthEntityReferenceSchema =
  z.discriminatedUnion("module", [
    growthInternalReferenceSchema,
    growthGoalReferenceSchema,
    growthHabitReferenceSchema,
    growthJournalReferenceSchema,
  ]);

/* =========================================================
   Historical associations
========================================================= */

export const growthHistoricalAssociationSchema =
  z.strictObject({
    reference: growthEntityReferenceSchema,

    titleAtRecording: growthTitleSchema,
  });
