import { z } from "zod";

import {
  growthDescriptionSchema,
  growthEntityIdSchema,
  growthOrderSchema,
  growthTitleSchema,
} from "@/lib/validation/growth/primitives";

export const itemConfigurationPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  updates: z.strictObject({
    title: growthTitleSchema.optional(),
    description: growthDescriptionSchema.nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const progressPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  progressBasisPoints: z.number().int().min(0).max(10000),
});

export const createUnitPayload = z.strictObject({
  learningItemId: growthEntityIdSchema,
  title: growthTitleSchema,
  description: growthDescriptionSchema.optional(),
  order: growthOrderSchema,
  estimatedDurationMs: z.number().int().positive().optional(),
});

export const updateUnitPayload = z.strictObject({
  entityId: growthEntityIdSchema,
  expectedVersion: z.number().int().positive(),
  changes: z.strictObject({
    title: growthTitleSchema.optional(),
    description: growthDescriptionSchema.nullable().optional(),
    order: growthOrderSchema.optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const progressUnitPayload = z.strictObject({
  entityId: growthEntityIdSchema,
  expectedVersion: z.number().int().positive(),
  status: z.enum(["not-started", "in-progress", "completed"]),
});
