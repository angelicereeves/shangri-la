import { z } from "zod";

import {
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalDateKeySchema,
  goalVersionSchema,
  goalNotesSchema,
} from "./goalPrimitives";

import {
  goalProgressOperationSchema,
} from "./goalProgressOperation";

/* =========================================================
   Concurrency expectations
   ========================================================= */

const progressExpectationFields = {
  measurementRevision: goalVersionSchema,

  historyVersion: goalVersionSchema,
};

export const goalProgressExpectationSchema =
  z.strictObject({
    ...progressExpectationFields,
  });

export const goalProgressRecordExpectationSchema =
  z.strictObject({
    ...progressExpectationFields,

    recordVersion: goalVersionSchema,
  });

/* =========================================================
   Shared operation fields
   ========================================================= */

const progressInputFields = {
  goalId: goalEntityIdSchema,

  operationId: goalOperationIdSchema,
};

const existingRecordInputFields = {
  ...progressInputFields,

  recordId: goalEntityIdSchema,

  expectation: goalProgressRecordExpectationSchema,
};

/* =========================================================
   Record new progress
   ========================================================= */

export const createGoalProgressInputSchema =
  z.strictObject({
    ...progressInputFields,

    operation: goalProgressOperationSchema,

    effectiveDateKey: goalDateKeySchema,

    expectation: goalProgressExpectationSchema,

    notes: goalNotesSchema.optional(),
  });

/* =========================================================
   Correct an existing progress record
   ========================================================= */

export const correctGoalProgressInputSchema =
  z.strictObject({
    ...existingRecordInputFields,

    correctedOperation: goalProgressOperationSchema,

    correctedEffectiveDateKey:
      goalDateKeySchema.optional(),

    notes: goalNotesSchema.optional(),

    reason: goalNotesSchema.optional(),
  });

/* =========================================================
   Void an existing progress record
   ========================================================= */

export const voidGoalProgressInputSchema =
  z.strictObject({
    ...existingRecordInputFields,

    reason: goalNotesSchema.optional(),
  });

/* =========================================================
   Restore a voided progress record
   ========================================================= */

export const restoreGoalProgressInputSchema =
  z.strictObject({
    ...existingRecordInputFields,

    reason: goalNotesSchema.optional(),
  });