import { z } from "zod";

export const pathConfigurationPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  updates: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const createStepPayload = z.strictObject({
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().max(5000).optional(),
});

export const updateStepPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  changes: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

export const reorderStepPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  order: z.number().int().min(0),
});

export const progressStepPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  status: z.enum(["not-started", "in-progress", "completed"]),
});
