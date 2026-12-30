import { z } from "zod";

export const itemConfigurationPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  updates: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const progressPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  progressBasisPoints: z.number().int().min(0).max(10000),
});

export const createUnitPayload = z.strictObject({
  learningItemId: z.string().min(1),
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().max(5000).optional(),
  order: z.number().int().min(0),
  estimatedDurationMs: z.number().int().positive().optional(),
});

export const updateUnitPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  changes: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    order: z.number().int().min(0).optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const progressUnitPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  status: z.enum(["not-started", "in-progress", "completed"]),
});
