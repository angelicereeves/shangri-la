"use client";

import { useState } from "react";

import {
  GOAL_VALIDATION_LIMITS,
  goalPrioritySchema,
} from "@/lib/validation/goalPrimitives";

import type {
  SharedGoalContent,
} from "@/lib/validation/relationship/projections/goals";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  GoalCollaborationPermissions,
} from "../../client/collaboration/goalProgressEligibility";

import {
  createInitialGoalConfigurationForm,
  isGoalConfigurationDirty,
  validateGoalConfigurationDraft,
  type GoalConfigurationForm,
} from "../../client/collaboration/goalConfigurationForm";

import {
  canEditGoalConfiguration,
  getGoalConfigurationFingerprint,
} from "../../client/collaboration/goalConfigurationEligibility";

import SharedGoalEditorShell from "./SharedGoalEditorShell";

interface Props {
  content: SharedGoalContent;
  permissions: GoalCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGoalConfigurationEditor({
  content,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const [original] = useState(() => ({
    title: content.goal.title,
    description: content.goal.description,
    priority: content.goal.priority,
  }));

  const [originalVersion] = useState(
    content.concurrency.version,
  );

  const [form, setForm] = useState(() =>
    createInitialGoalConfigurationForm(original),
  );

  const dirty = isGoalConfigurationDirty(
    form,
    original,
  );

  const validation = validateGoalConfigurationDraft(
    form,
    original,
    originalVersion,
  );

  function update<K extends keyof GoalConfigurationForm>(
    field: K,
    value: GoalConfigurationForm[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  return (
    <SharedGoalEditorShell
      title="Edit goal details"
      description="Update the title, description, or priority of this shared goal."
      target={target}
      mutation={mutation}
      eligible={canEditGoalConfiguration(
        permissions,
        content,
      )}
      disabled={disabled}
      dirty={dirty}
      valid={validation.valid}
      resourceFingerprint={
        getGoalConfigurationFingerprint(content)
      }
      draftFingerprint={JSON.stringify(form)}
      createDraft={() => {
        if (!validation.valid) {
          throw new Error(validation.error);
        }

        return validation.draft;
      }}
      successTitle="Goal details updated"
      onClose={onClose}
    >
      <label className="block space-y-1">
        <span className="text-sm font-medium">
          Title
        </span>

        <input
          type="text"
          className="input w-full"
          value={form.title}
          maxLength={GOAL_VALIDATION_LIMITS.titleLength}
          onChange={(event) =>
            update("title", event.target.value)
          }
          required
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm font-medium">
          Description
        </span>

        <textarea
          className="input w-full resize-y"
          rows={5}
          maxLength={5000}
          value={form.description}
          onChange={(event) =>
            update("description", event.target.value)
          }
          placeholder="Optional goal description"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm font-medium">
          Priority
        </span>

        <select
          className="input w-full"
          value={form.priority}
          onChange={(event) =>
            update("priority", event.target.value)
          }
        >
          <option value="">Not set</option>

          {goalPrioritySchema.options.map((priority) => (
            <option key={priority} value={priority}>
              {priority.charAt(0).toUpperCase() +
                priority.slice(1)}
            </option>
          ))}
        </select>
      </label>

      <p className="text-xs text-muted">
        Measurement, planning, lifecycle, and other
        owner-only settings cannot be changed here.
      </p>

      {dirty && !validation.valid && (
        <p role="alert" className="text-sm text-danger">
          {validation.error}
        </p>
      )}
    </SharedGoalEditorShell>
  );
}
