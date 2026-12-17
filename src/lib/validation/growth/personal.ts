import { z } from "zod";

import {
  growthEntityShape,
  growthArchivableShape,
  growthFavoriteShape,
  growthSearchShape,
  growthOrganizationShape,
} from "./common";

import {
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
} from "./primitives";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

/* =========================================================
   Shared personal growth document fields
========================================================= */

export const growthPersonalEntityShape = {
  ...growthEntityShape,
  ...growthArchivableShape,
  ...growthFavoriteShape,
  ...growthSearchShape,
  ...growthOrganizationShape,

  title: growthTitleSchema,

  description: growthDescriptionSchema.optional(),

  motivation: growthNotesSchema.optional(),

  notes: growthNotesSchema.optional(),
};

/* =========================================================
   Shared personal growth integrity validation
========================================================= */

const growthPersonalEntitySchema = z
  .strictObject(growthPersonalEntityShape)
  .refine(
    (entity) =>
      entity.normalizedTitle ===
      normalizeGrowthText(entity.title),
    {
      path: ["normalizedTitle"],
      message: "Normalized personal entity title is inconsistent.",
    },
  )
  .refine(
    (entity) =>
      entity.updatedAt >= entity.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid entity timestamps.",
    },
  )
  .refine(
    (entity) =>
      entity.archivedAt === undefined ||
      (
        entity.archivedAt >= entity.createdAt &&
        entity.archivedAt <= entity.updatedAt
      ),
    {
      path: ["archivedAt"],
      message: "Invalid archive timestamp.",
    },
  );

/* =========================================================
   Personal interest documents
========================================================= */

export const growthInterestSchema =
  growthPersonalEntitySchema;

/* =========================================================
   Personal development area documents
========================================================= */

export const growthDevelopmentAreaSchema =
  growthPersonalEntitySchema.safeExtend({
    desiredOutcome: growthDescriptionSchema.optional(),
  });
