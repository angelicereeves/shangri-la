import { z } from "zod";

import {
  goalVersionSchema,
  goalDateKeySchema,
  goalEntityIdSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalProgressOperationSchema,
} from "@/lib/validation/goalProgressOperation";

import {
  goalProgressExpectationSchema,
  goalProgressRecordExpectationSchema,
} from "@/lib/validation/goalProgressInput";

const baseFields = {
  expectedGoalVersion: goalVersionSchema,
};

const existingRecordFields = {
  ...baseFields,
  recordId: goalEntityIdSchema,
  expectation: goalProgressRecordExpectationSchema,
};

export const collaborativeGoalProgressCreateSchema =
  z.strictObject({
    ...baseFields,
    expectation: goalProgressExpectationSchema,
    operation: goalProgressOperationSchema,
    effectiveDateKey: goalDateKeySchema,
  });

export const collaborativeGoalProgressCorrectSchema =
  z.strictObject({
    ...existingRecordFields,
    correctedOperation: goalProgressOperationSchema,
    correctedEffectiveDateKey:
      goalDateKeySchema.optional(),
  });

export const collaborativeGoalProgressVoidSchema =
  z.strictObject({
    ...existingRecordFields,
  });

export const collaborativeGoalProgressRestoreSchema =
  z.strictObject({
    ...existingRecordFields,
  });

export const collaborativeGoalProgressSchemas = {
  create: collaborativeGoalProgressCreateSchema,
  correct: collaborativeGoalProgressCorrectSchema,
  void: collaborativeGoalProgressVoidSchema,
  restore: collaborativeGoalProgressRestoreSchema,
} as const;

export type CollaborativeGoalProgressType =
  keyof typeof collaborativeGoalProgressSchemas;
