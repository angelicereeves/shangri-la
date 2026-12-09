import { z } from "zod";

import {
  goalOwnedEntityFields,
  validateGoalEntityTimestamps,
} from "./goalEntity";

import {
  goalEntityIdSchema,
  goalVersionSchema,
  goalTimestampSchema,
} from "./goalPrimitives";

import {
  normalizedCreateGoalInputSchema,
} from "./goals";

import {
  goalRecurrenceConfigurationSchema,
  goalOccurrenceProvenanceSchema,
} from "./goalRecurrence";

/* =========================================================
   Recurring definition inputs
   ========================================================= */

const recurringDefinitionFields = {
  configuration: goalRecurrenceConfigurationSchema,
  template: normalizedCreateGoalInputSchema,
};

export const createGoalRecurringDefinitionInputSchema =
  z.strictObject(recurringDefinitionFields);

export const updateGoalRecurringDefinitionInputSchema =
  z.strictObject(recurringDefinitionFields).partial();

/* =========================================================
   Recurring definition document
   ========================================================= */

export const goalRecurringDefinitionDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...recurringDefinitionFields,

    definitionRevision: goalVersionSchema,
  }).superRefine((definition, context) => {
    validateGoalEntityTimestamps(definition, context);

    if (definition.definitionRevision > definition.version) {
      context.addIssue({
        code: "custom",
        path: ["definitionRevision"],
        message:
          "Definition revision cannot exceed document version.",
      });
    }
  });

/* =========================================================
   Immutable definition revision
   ========================================================= */

export const goalRecurringDefinitionRevisionSchema =
  z.strictObject({
    id: goalEntityIdSchema,
    userId: goalEntityIdSchema,
    definitionId: goalEntityIdSchema,

    definitionRevision: goalVersionSchema,

    recordedAt: goalTimestampSchema,

    ...recurringDefinitionFields,
  });

/* =========================================================
   Immutable generated occurrence reference
   ========================================================= */

export const goalRecurringOccurrenceDocumentSchema =
  z.strictObject({
    id: goalEntityIdSchema,
    userId: goalEntityIdSchema,
    goalId: goalEntityIdSchema,

    provenance: goalOccurrenceProvenanceSchema,

    generatedAt: goalTimestampSchema,
  });

/* =========================================================
   Public contracts
   ========================================================= */

export type CreateGoalRecurringDefinitionInput =
  z.input<typeof createGoalRecurringDefinitionInputSchema>;

export type UpdateGoalRecurringDefinitionInput =
  z.input<typeof updateGoalRecurringDefinitionInputSchema>;

export type GoalRecurringDefinition =
  z.infer<typeof goalRecurringDefinitionDocumentSchema>;

export type GoalRecurringDefinitionRevision =
  z.infer<typeof goalRecurringDefinitionRevisionSchema>;

export type GoalRecurringOccurrence =
  z.infer<typeof goalRecurringOccurrenceDocumentSchema>;
