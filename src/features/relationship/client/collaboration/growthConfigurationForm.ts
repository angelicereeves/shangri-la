import {
  collaborativeGrowthSkillConfigurationSchema,
  GROWTH_SKILL_CONFIGURATION_OPERATION,
  type CollaborativeGrowthSkillConfigurationUpdates,
} from "../../shared/collaboration/growthSkillConfiguration";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export interface GrowthConfigurationValues {
  title: string;
  description: string | null;
  version: number;
}

export interface GrowthConfigurationForm {
  title: string;
  description: string;
}

export function createInitialGrowthConfigurationForm(
  original: GrowthConfigurationValues,
): GrowthConfigurationForm {
  return {
    title: original.title,
    description: original.description ?? "",
  };
}

export function isGrowthConfigurationDirty(
  form: GrowthConfigurationForm,
  original: GrowthConfigurationValues,
): boolean {
  const initial =
    createInitialGrowthConfigurationForm(original);

  return (
    form.title !== initial.title ||
    form.description !== initial.description
  );
}

export function getGrowthConfigurationUpdates(
  form: GrowthConfigurationForm,
  original: GrowthConfigurationValues,
): CollaborativeGrowthSkillConfigurationUpdates {
  const updates: CollaborativeGrowthSkillConfigurationUpdates = {};

  const title = form.title.trim();
  const description = form.description.trim() || null;

  if (title !== original.title.trim()) {
    updates.title = title;
  }

  if (description !== (original.description?.trim() || null)) {
    updates.description = description;
  }

  return updates;
}

export function buildGrowthConfigurationDraft(
  form: GrowthConfigurationForm,
  original: GrowthConfigurationValues,
): CollaborativeMutationDraft {
  const payload =
    collaborativeGrowthSkillConfigurationSchema.parse({
      expectedVersion: original.version,
      updates: getGrowthConfigurationUpdates(form, original),
    });

  return {
    operation: GROWTH_SKILL_CONFIGURATION_OPERATION,
    payload,
  };
}

export function validateGrowthConfigurationDraft(
  form: GrowthConfigurationForm,
  original: GrowthConfigurationValues,
) {
  const updates =
    getGrowthConfigurationUpdates(form, original);

  if (Object.keys(updates).length === 0) {
    return {
      valid: false as const,
      draft: null,
      error: "No changes to save.",
    };
  }

  const result =
    collaborativeGrowthSkillConfigurationSchema.safeParse({
      expectedVersion: original.version,
      updates,
    });

  if (!result.success) {
    return {
      valid: false as const,
      draft: null,
      error:
        result.error.issues[0]?.message ??
        "Invalid Growth configuration.",
    };
  }

  const draft: CollaborativeMutationDraft = {
    operation: GROWTH_SKILL_CONFIGURATION_OPERATION,
    payload: result.data,
  };

  return {
    valid: true as const,
    draft,
    error: null,
  };
}
