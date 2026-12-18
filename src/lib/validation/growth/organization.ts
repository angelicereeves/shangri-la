import { z } from "zod";

import {
  growthNameSchema,
  growthTagNameSchema,
  growthNormalizedNameSchema,
  growthNormalizedTagNameSchema,
  growthDescriptionSchema,
  growthOrderSchema,
} from "./primitives";

import {
  growthArchivableShape,
} from "./common";

/* =========================================================
   Organization presentation fields
========================================================= */

export const growthOrganizationColorSchema = z
  .string()
  .regex(
    /^#[0-9a-fA-F]{6}$/,
    "Color must be a six-digit hexadecimal value.",
  );

export const growthOrganizationIconSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(
    /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/,
    "Invalid organization icon identifier.",
  );

/* =========================================================
   Organization kinds
========================================================= */

export const growthOrganizationKindSchema = z.enum([
  "domain",
  "category",
  "subcategory",
]);

/* =========================================================
   Editable organization fields
========================================================= */

export const growthOrganizationEditableShape = {
  name: growthNameSchema,

  description: growthDescriptionSchema.optional(),

  color: growthOrganizationColorSchema.optional(),

  icon: growthOrganizationIconSchema.optional(),

  order: growthOrderSchema,
};

export const growthOrganizationEditableSchema =
  z.strictObject(growthOrganizationEditableShape);

/* =========================================================
   Stored organization definition fields
========================================================= */

export const growthOrganizationDefinitionShape = {
  ...growthOrganizationEditableShape,

  normalizedName: growthNormalizedNameSchema,

  ...growthArchivableShape,
};

export const growthOrganizationDefinitionSchema =
  z.strictObject(growthOrganizationDefinitionShape);

/* =========================================================
   Editable tag fields
========================================================= */

export const growthTagEditableShape = {
  name: growthTagNameSchema,

  description: growthDescriptionSchema.optional(),

  color: growthOrganizationColorSchema.optional(),
};

export const growthTagEditableSchema =
  z.strictObject(growthTagEditableShape);

/* =========================================================
   Stored tag definition fields
========================================================= */

export const growthTagDefinitionShape = {
  ...growthTagEditableShape,

  normalizedName: growthNormalizedTagNameSchema,

  ...growthArchivableShape,
};

export const growthTagDefinitionSchema =
  z.strictObject(growthTagDefinitionShape);
