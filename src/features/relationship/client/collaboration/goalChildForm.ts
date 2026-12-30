import type { z } from "zod";

import {
  goalPrioritySchema,
  goalOrderSchema,
} from "@/lib/validation/goalPrimitives";

import type {
  SharedGoalMilestone,
  SharedGoalAction,
} from "@/lib/validation/relationship/projections/goalChildren";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

import {
  createGoalMilestoneDraft,
  createGoalMilestoneEditDraft,
  createGoalActionDraft,
  createGoalActionEditDraft,
  type GoalChildKind,
  type GoalMilestoneEditPayload,
  type GoalActionEditPayload,
} from "./goalChildPayload";

export type SharedGoalChild =
  | SharedGoalMilestone
  | SharedGoalAction;

export interface GoalChildForm {
  title: string;
  priority: string;
  targetDate: string;
  plannedStartDate: string;
  milestoneId: string;
  estimatedDurationMinutes: string;
  isRequired: boolean;
}

type Priority = z.output<typeof goalPrioritySchema>;

function parsePriority(value: string): Priority | null {
  if (value === "") {
    return null;
  }

  return goalPrioritySchema.parse(value);
}

function parseDuration(value: string): number | null {
  if (value.trim() === "") {
    return null;
  }

  const duration = Number(value);

  if (
    !Number.isSafeInteger(duration) ||
    duration <= 0
  ) {
    throw new Error(
      "Duration must be a positive whole number.",
    );
  }

  return duration;
}

export function createInitialGoalChildForm(
  child: SharedGoalChild | null = null,
): GoalChildForm {
  return {
    title: child?.title ?? "",
    priority: child?.priority == null
      ? ""
      : String(child.priority),
    targetDate: child?.targetDate ?? "",
    plannedStartDate:
      child && "plannedStartDate" in child
        ? child.plannedStartDate ?? ""
        : "",
    milestoneId:
      child && "milestoneId" in child
        ? child.milestoneId ?? ""
        : "",
    estimatedDurationMinutes:
      child &&
      "estimatedDurationMinutes" in child &&
      child.estimatedDurationMinutes !== null
        ? String(child.estimatedDurationMinutes)
        : "",
    isRequired:
      child && "isRequired" in child
        ? child.isRequired
        : true,
  };
}

export function getNextGoalChildOrder(
  children: readonly SharedGoalChild[],
): number {
  if (children.length === 0) {
    return goalOrderSchema.parse(0);
  }

  return goalOrderSchema.parse(
    Math.max(...children.map((child) => child.order)) + 1,
  );
}

export function buildGoalChildCreateDraft(
  kind: GoalChildKind,
  form: GoalChildForm,
  expectedGoalVersion: number,
  order: number,
): CollaborativeMutationDraft {
  const priority = parsePriority(form.priority);

  const presentation = {
    title: form.title.trim(),
    ...(priority === null ? {} : { priority }),
    ...(form.targetDate
      ? { targetDate: form.targetDate }
      : {}),
  };

  if (kind === "milestone") {
    return createGoalMilestoneDraft({
      expectedGoalVersion,
      order,
      input: {
        ...presentation,
        ...(form.plannedStartDate
          ? { plannedStartDate: form.plannedStartDate }
          : {}),
      },
    });
  }

  const duration = parseDuration(
    form.estimatedDurationMinutes,
  );

  return createGoalActionDraft({
    expectedGoalVersion,
    order,
    input: {
      ...presentation,
      ...(form.milestoneId
        ? { milestoneId: form.milestoneId }
        : {}),
      ...(duration === null
        ? {}
        : { estimatedDurationMinutes: duration }),
      isRequired: form.isRequired,
    },
  });
}

export function buildGoalChildEditDraft(
  kind: GoalChildKind,
  form: GoalChildForm,
  child: SharedGoalChild,
  expectedGoalVersion: number,
): CollaborativeMutationDraft {
  const initial = createInitialGoalChildForm(child);

  const presentation: {
    title?: string;
    priority?: Priority | null;
    targetDate?: string | null;
  } = {};

  if (form.title.trim() !== initial.title.trim()) {
    presentation.title = form.title.trim();
  }

  if (form.priority !== initial.priority) {
    presentation.priority = parsePriority(form.priority);
  }

  if (form.targetDate !== initial.targetDate) {
    presentation.targetDate = form.targetDate || null;
  }

  const base = {
    expectedGoalVersion,
    entityId: child.id,
    expectedVersion: child.version,
  };

  if (kind === "milestone") {
    if (!("plannedStartDate" in child)) {
      throw new Error("Expected a milestone.");
    }

    const updates: GoalMilestoneEditPayload["updates"] = {
      ...presentation,
    };

    if (
      form.plannedStartDate !== initial.plannedStartDate
    ) {
      updates.plannedStartDate =
        form.plannedStartDate || null;
    }

    return createGoalMilestoneEditDraft({
      ...base,
      updates,
    });
  }

  if (!("milestoneId" in child)) {
    throw new Error("Expected an action.");
  }

  const updates: GoalActionEditPayload["updates"] = {
    ...presentation,
  };

  if (form.milestoneId !== initial.milestoneId) {
    updates.milestoneId = form.milestoneId || null;
  }

  if (
    form.estimatedDurationMinutes !==
    initial.estimatedDurationMinutes
  ) {
    updates.estimatedDurationMinutes = parseDuration(
      form.estimatedDurationMinutes,
    );
  }

  if (form.isRequired !== initial.isRequired) {
    updates.isRequired = form.isRequired;
  }

  return createGoalActionEditDraft({
    ...base,
    updates,
  });
}

export function validateGoalChildDraft(
  createDraft: () => CollaborativeMutationDraft,
) {
  try {
    return {
      valid: true as const,
      draft: createDraft(),
      error: null,
    };
  } catch (error) {
    return {
      valid: false as const,
      draft: null,
      error: error instanceof Error
        ? error.message
        : "Invalid goal child configuration.",
    };
  }
}

export function moveGoalChild(
  orderedIds: readonly string[],
  childId: string,
  direction: "up" | "down",
): string[] {
  const result = [...orderedIds];
  const index = result.indexOf(childId);

  if (index === -1) {
    return result;
  }

  const destination =
    index + (direction === "up" ? -1 : 1);

  if (
    destination < 0 ||
    destination >= result.length
  ) {
    return result;
  }

  [result[index], result[destination]] = [
    result[destination],
    result[index],
  ];

  return result;
}
