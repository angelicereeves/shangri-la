import { z } from "zod";

import {
  goalOwnedEntityFields,
  validateGoalEntityTimestamps,
} from "./goalEntity";

import {
  goalDateKeySchema,
  goalDescriptionSchema,
  goalEntityIdSchema,
  goalNameSchema,
  goalOrderSchema,
  goalRatingSchema,
  goalTitleSchema,
} from "./goalPrimitives";

/* =========================================================
   Shared organization appearance
   ========================================================= */

const goalOrganizationIconSchema = z
  .string()
  .trim()
  .min(1)
  .max(100);

const goalOrganizationColorSchema = z
  .string()
  .trim()
  .min(1)
  .max(100);

const goalOrganizationAppearanceFields = {
  icon: goalOrganizationIconSchema.optional(),
  color: goalOrganizationColorSchema.optional(),
};

/* =========================================================
   Categories
   ========================================================= */

const goalCategoryFields = {
  name: goalNameSchema,
  description: goalDescriptionSchema.optional(),

  ...goalOrganizationAppearanceFields,
};

export const createGoalCategoryInputSchema =
  z.strictObject(goalCategoryFields);

export const updateGoalCategoryInputSchema =
  createGoalCategoryInputSchema.partial();

export const goalCategoryDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...goalCategoryFields,

    predefinedKey: goalEntityIdSchema.optional(),
    order: goalOrderSchema,
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Visions
   ========================================================= */

const goalVisionFields = {
  title: goalTitleSchema,
  statement: goalDescriptionSchema,

  motivation: goalDescriptionSchema.optional(),
  futureDescription: goalDescriptionSchema.optional(),

  reviewDate: goalDateKeySchema.optional(),
};

export const createGoalVisionInputSchema =
  z.strictObject(goalVisionFields);

export const updateGoalVisionInputSchema =
  createGoalVisionInputSchema.partial();

export const goalVisionDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...goalVisionFields,

    order: goalOrderSchema,
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Personal values
   ========================================================= */

const goalValueFields = {
  name: goalNameSchema,
  meaning: goalDescriptionSchema,

  importance: goalRatingSchema.optional(),

  ...goalOrganizationAppearanceFields,
};

export const createGoalValueInputSchema =
  z.strictObject(goalValueFields);

export const updateGoalValueInputSchema =
  createGoalValueInputSchema.partial();

export const goalValueDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...goalValueFields,

    predefinedKey: goalEntityIdSchema.optional(),
    order: goalOrderSchema,
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Aspirations
   ========================================================= */

const goalAspirationFields = {
  title: goalTitleSchema,

  description: goalDescriptionSchema.optional(),
  motivation: goalDescriptionSchema.optional(),

  reviewDate: goalDateKeySchema.optional(),
};

export const createGoalAspirationInputSchema =
  z.strictObject(goalAspirationFields);

export const updateGoalAspirationInputSchema =
  createGoalAspirationInputSchema.partial();

export const goalAspirationDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...goalAspirationFields,

    order: goalOrderSchema,
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Inferred creation contracts
   ========================================================= */

export type CreateGoalCategoryInput = z.infer<
  typeof createGoalCategoryInputSchema
>;

export type CreateGoalVisionInput = z.infer<
  typeof createGoalVisionInputSchema
>;

export type CreateGoalValueInput = z.infer<
  typeof createGoalValueInputSchema
>;

export type CreateGoalAspirationInput = z.infer<
  typeof createGoalAspirationInputSchema
>;

/* =========================================================
   Inferred update contracts
   ========================================================= */

export type UpdateGoalCategoryInput = z.infer<
  typeof updateGoalCategoryInputSchema
>;

export type UpdateGoalVisionInput = z.infer<
  typeof updateGoalVisionInputSchema
>;

export type UpdateGoalValueInput = z.infer<
  typeof updateGoalValueInputSchema
>;

export type UpdateGoalAspirationInput = z.infer<
  typeof updateGoalAspirationInputSchema
>;
