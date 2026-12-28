import { z } from "zod";

import {
  habitDateKeySchema,
  habitEntityIdSchema,
  habitRecordValueSchema,
  habitVersionSchema,
} from "@/lib/validation/habits";

export const HABIT_PROGRESS_OPERATION = "progress.update" as const;
export const HABIT_PROGRESS_CAPABILITY = "progress.edit" as const;

const expectedRecordIdentitySchema = z
  .object({
    version: habitVersionSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();

export const collaborativeHabitProgressSchema = z
  .object({
    dateKey: habitDateKeySchema,
    value: habitRecordValueSchema,
    expectedRecord: expectedRecordIdentitySchema.nullable(),
  })
  .strict();

export type CollaborativeHabitProgressInput = z.infer<
  typeof collaborativeHabitProgressSchema
>;

export const collaborativeHabitResourceIdSchema = habitEntityIdSchema;


export const HABIT_CORRECTION_OPERATION = "progress.correct" as const;
export const HABIT_CORRECTION_CAPABILITY = "history.edit" as const;

export const collaborativeHabitCorrectionSchema =
  collaborativeHabitProgressSchema.extend({
    expectedRecord: expectedRecordIdentitySchema,
  }).strict();

export type CollaborativeHabitCorrectionInput = z.infer<
  typeof collaborativeHabitCorrectionSchema
>;
