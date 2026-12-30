import { z } from "zod";

import {
  growthDescriptionSchema,
  growthEntityIdSchema,
  growthOrderSchema,
  growthTitleSchema,
} from "@/lib/validation/growth/primitives";

export const pathConfigurationPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  updates: z.strictObject({
    title: growthTitleSchema.optional(),
    description: growthDescriptionSchema.nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const createStepPayload = z.strictObject({
  pathId: growthEntityIdSchema,
  expectedPathVersion: z.number().int().positive(),
  title: growthTitleSchema,
  description: growthDescriptionSchema.optional(),
});

export const updateStepPayload = z.strictObject({
  entityId: growthEntityIdSchema,
  expectedVersion: z.number().int().positive(),
  pathId: growthEntityIdSchema,
  expectedPathVersion: z.number().int().positive(),
  changes: z.strictObject({
    title: growthTitleSchema.optional(),
    description: growthDescriptionSchema.nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const reorderStepPayload = z.strictObject({
  entityId: growthEntityIdSchema,
  expectedVersion: z.number().int().positive(),
  pathId: growthEntityIdSchema,
  expectedPathVersion: z.number().int().positive(),
  order: growthOrderSchema,
});

export const progressStepPayload = z.strictObject({
  entityId: growthEntityIdSchema,
  expectedVersion: z.number().int().positive(),
  pathId: growthEntityIdSchema,
  expectedPathVersion: z.number().int().positive(),
  status: z.enum(["not-started", "in-progress", "completed"]),
});
