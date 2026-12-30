import type { z } from "zod";

import {
  collaborativeGoalProgressCreateSchema,
  collaborativeGoalProgressCorrectSchema,
  collaborativeGoalProgressVoidSchema,
  collaborativeGoalProgressRestoreSchema,
} from "../../shared/collaboration/goalProgress";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export type GoalProgressCreatePayload = z.input<
  typeof collaborativeGoalProgressCreateSchema
>;

export type GoalProgressCorrectPayload = z.input<
  typeof collaborativeGoalProgressCorrectSchema
>;

export type GoalProgressVoidPayload = z.input<
  typeof collaborativeGoalProgressVoidSchema
>;

export type GoalProgressRestorePayload = z.input<
  typeof collaborativeGoalProgressRestoreSchema
>;

export function createGoalProgressDraft(
  payload: GoalProgressCreatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "progress.add",
    payload: collaborativeGoalProgressCreateSchema.parse(payload),
  };
}

export function createGoalProgressCorrectionDraft(
  payload: GoalProgressCorrectPayload,
): CollaborativeMutationDraft {
  return {
    operation: "progress.correct",
    payload: collaborativeGoalProgressCorrectSchema.parse(payload),
  };
}

export function createGoalProgressVoidDraft(
  payload: GoalProgressVoidPayload,
): CollaborativeMutationDraft {
  return {
    operation: "progress.void",
    payload: collaborativeGoalProgressVoidSchema.parse(payload),
  };
}

export function createGoalProgressRestoreDraft(
  payload: GoalProgressRestorePayload,
): CollaborativeMutationDraft {
  return {
    operation: "progress.restore",
    payload: collaborativeGoalProgressRestoreSchema.parse(payload),
  };
}
