import type { z } from "zod";

import {
  collaborativeGoalConfigurationSchema,
  GOAL_CONFIGURATION_OPERATION,
} from "../../shared/collaboration/goalConfiguration";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

import {
  goalPrioritySchema,
} from "@/lib/validation/goalPrimitives";

export interface GoalConfigurationValues {
  title: string;
  description: string | null;
  priority: z.output<typeof goalPrioritySchema> | null;
}

export interface GoalConfigurationForm {
  title: string;
  description: string;
  priority: string;
}

export function createInitialGoalConfigurationForm(
  goal: GoalConfigurationValues,
): GoalConfigurationForm {
  return {
    title: goal.title,
    description: goal.description ?? "",
    priority: goal.priority ?? "",
  };
}

export function getGoalConfigurationUpdates(
  form: GoalConfigurationForm,
  original: GoalConfigurationValues,
) {
  const updates: {
    title?: string;
    description?: string | null;
    priority?: z.output<typeof goalPrioritySchema> | null;
  } = {};

  const title = form.title.trim();
  const description = form.description.trim() || null;

  const priority =
    form.priority === ""
      ? null
      : goalPrioritySchema.parse(form.priority);

  if (title !== original.title.trim()) {
    updates.title = title;
  }

  if (description !== (original.description?.trim() || null)) {
    updates.description = description;
  }

  if (priority !== original.priority) {
    updates.priority = priority;
  }

  return updates;
}

export function isGoalConfigurationDirty(
  form: GoalConfigurationForm,
  original: GoalConfigurationValues,
): boolean {
  const initial = createInitialGoalConfigurationForm(original);

  return (
    form.title !== initial.title ||
    form.description !== initial.description ||
    form.priority !== initial.priority
  );
}

export function buildGoalConfigurationDraft(
  form: GoalConfigurationForm,
  original: GoalConfigurationValues,
  expectedVersion: number,
): CollaborativeMutationDraft {
  const payload = collaborativeGoalConfigurationSchema.parse({
    expectedVersion,
    updates: getGoalConfigurationUpdates(form, original),
  });

  return {
    operation: GOAL_CONFIGURATION_OPERATION,
    payload,
  };
}

export function validateGoalConfigurationDraft(
  form: GoalConfigurationForm,
  original: GoalConfigurationValues,
  expectedVersion: number,
) {
  try {
    return {
      valid: true as const,
      draft: buildGoalConfigurationDraft(
        form,
        original,
        expectedVersion,
      ),
      error: null,
    };
  } catch (error) {
    return {
      valid: false as const,
      draft: null,
      error:
        error instanceof Error
          ? error.message
          : "Invalid Goal configuration.",
    };
  }
}
