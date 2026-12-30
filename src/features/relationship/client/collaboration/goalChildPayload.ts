import type { z } from "zod";

import {
  collaborativeMilestoneCreateSchema,
  collaborativeMilestoneEditSchema,
  collaborativeActionCreateSchema,
  collaborativeActionEditSchema,
  collaborativeChildTransitionSchema,
  collaborativeChildReorderSchema,
} from "../../shared/collaboration/goalChildren";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export type GoalMilestoneCreatePayload =
  z.input<typeof collaborativeMilestoneCreateSchema>;

export type GoalMilestoneEditPayload =
  z.input<typeof collaborativeMilestoneEditSchema>;

export type GoalActionCreatePayload =
  z.input<typeof collaborativeActionCreateSchema>;

export type GoalActionEditPayload =
  z.input<typeof collaborativeActionEditSchema>;

export type GoalChildTransitionPayload =
  z.input<typeof collaborativeChildTransitionSchema>;

export type GoalChildReorderPayload =
  z.input<typeof collaborativeChildReorderSchema>;

export type GoalChildKind = "milestone" | "action";

export type GoalChildTransition =
  GoalChildTransitionPayload["transition"];

export function createGoalMilestoneDraft(
  payload: GoalMilestoneCreatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "milestone.create",
    payload: collaborativeMilestoneCreateSchema.parse(
      payload,
    ),
  };
}

export function createGoalMilestoneEditDraft(
  payload: GoalMilestoneEditPayload,
): CollaborativeMutationDraft {
  return {
    operation: "milestone.edit",
    payload: collaborativeMilestoneEditSchema.parse(
      payload,
    ),
  };
}

export function createGoalActionDraft(
  payload: GoalActionCreatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "action.create",
    payload: collaborativeActionCreateSchema.parse(
      payload,
    ),
  };
}

export function createGoalActionEditDraft(
  payload: GoalActionEditPayload,
): CollaborativeMutationDraft {
  return {
    operation: "action.edit",
    payload: collaborativeActionEditSchema.parse(
      payload,
    ),
  };
}

export function createGoalChildTransitionDraft(
  kind: GoalChildKind,
  payload: GoalChildTransitionPayload,
): CollaborativeMutationDraft {
  return {
    operation: `${kind}.transition`,
    payload: collaborativeChildTransitionSchema.parse(
      payload,
    ),
  };
}

export function createGoalChildReorderDraft(
  kind: GoalChildKind,
  payload: GoalChildReorderPayload,
): CollaborativeMutationDraft {
  return {
    operation: `${kind}.reorder`,
    payload: collaborativeChildReorderSchema.parse(
      payload,
    ),
  };
}
