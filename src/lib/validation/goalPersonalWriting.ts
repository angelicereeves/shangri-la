import { z } from "zod";

import {
  goalEntityIdSchema,
  goalDateKeySchema,
  goalTitleSchema,
  goalRatingSchema,
} from "./goalPrimitives";

import {
  goalOwnedEntityFields,
  validateGoalEntityTimestamps,
} from "./goalEntity";

/* =========================================================
   Shared personal writing fields
   ========================================================= */

const writingTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(10000);

const optionalWritingTextSchema =
  writingTextSchema.optional();

const personalWritingFields = {
  dateKey: goalDateKeySchema,
  nextSteps: optionalWritingTextSchema,
};

const personalWritingDocumentFields = {
  ...goalOwnedEntityFields,
  goalId: goalEntityIdSchema,
};

/* =========================================================
   Reflections
   ========================================================= */

const reflectionFields = {
  ...personalWritingFields,
  title: goalTitleSchema,
  content: writingTextSchema,
  lessonsLearned: optionalWritingTextSchema,
};

export const createGoalReflectionInputSchema =
  z.strictObject(reflectionFields);

export const updateGoalReflectionInputSchema =
  createGoalReflectionInputSchema.partial();

export const goalReflectionDocumentSchema =
  z.strictObject({
    ...personalWritingDocumentFields,
    ...reflectionFields,
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Check-ins
   ========================================================= */

const checkInFields = {
  ...personalWritingFields,
  progressRating: goalRatingSchema,
  confidenceRating: goalRatingSchema.optional(),
  wins: optionalWritingTextSchema,
  challenges: optionalWritingTextSchema,
};

export const createGoalCheckInInputSchema =
  z.strictObject(checkInFields);

export const updateGoalCheckInInputSchema =
  createGoalCheckInInputSchema.partial();

export const goalCheckInDocumentSchema =
  z.strictObject({
    ...personalWritingDocumentFields,
    ...checkInFields,
    progressRecordId: goalEntityIdSchema.optional(),
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Reviews
   ========================================================= */

export const goalReviewPeriodSchema = z.enum([
  "weekly",
  "monthly",
  "quarterly",
  "annual",
  "custom",
  "final",
]);

const reviewFields = {
  ...personalWritingFields,
  title: goalTitleSchema,
  period: goalReviewPeriodSchema,
  overallRating: goalRatingSchema,
  achievements: optionalWritingTextSchema,
  challenges: optionalWritingTextSchema,
  lessonsLearned: optionalWritingTextSchema,
};

export const createGoalReviewInputSchema =
  z.strictObject(reviewFields);

export const updateGoalReviewInputSchema =
  createGoalReviewInputSchema.partial();

export const goalReviewDocumentSchema =
  z.strictObject({
    ...personalWritingDocumentFields,
    ...reviewFields,
  }).superRefine(validateGoalEntityTimestamps);

/* =========================================================
   Inferred contracts
   ========================================================= */

export type GoalReflection = z.infer<
  typeof goalReflectionDocumentSchema
>;

export type GoalCheckIn = z.infer<
  typeof goalCheckInDocumentSchema
>;

export type GoalReview = z.infer<
  typeof goalReviewDocumentSchema
>;

export type GoalReviewPeriod = z.infer<
  typeof goalReviewPeriodSchema
>;

export type CreateGoalReflectionInput = z.infer<
  typeof createGoalReflectionInputSchema
>;

export type CreateGoalCheckInInput = z.infer<
  typeof createGoalCheckInInputSchema
>;

export type CreateGoalReviewInput = z.infer<
  typeof createGoalReviewInputSchema
>;

export type UpdateGoalReflectionInput = z.infer<
  typeof updateGoalReflectionInputSchema
>;

export type UpdateGoalCheckInInput = z.infer<
  typeof updateGoalCheckInInputSchema
>;

export type UpdateGoalReviewInput = z.infer<
  typeof updateGoalReviewInputSchema
>;
