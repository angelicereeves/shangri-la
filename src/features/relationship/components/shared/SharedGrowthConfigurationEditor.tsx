"use client";

import { useState } from "react";

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  createInitialGrowthConfigurationForm,
  isGrowthConfigurationDirty,
  validateGrowthConfigurationDraft,
  type GrowthConfigurationValues,
  type GrowthConfigurationForm,
} from "../../client/collaboration/growthConfigurationForm";

import {
  canEditGrowthConfiguration,
  getGrowthConfigurationFingerprint,
  type GrowthCollaborationPermissions,
} from "../../client/collaboration/growthConfigurationEligibility";

import SharedCollaborativeEditorShell
  from "./SharedCollaborativeEditorShell";

interface Props {
  resourceType: string;
  resourceLabel: string;
  content: GrowthConfigurationValues;
  permissions: GrowthCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGrowthConfigurationEditor({
  resourceType,
  resourceLabel,
  content,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const [original] = useState(() => ({
    ...content,
  }));

  const [form, setForm] = useState(() =>
    createInitialGrowthConfigurationForm(original),
  );

  const dirty = isGrowthConfigurationDirty(
    form,
    original,
  );

  const validation = validateGrowthConfigurationDraft(
    form,
    original,
  );

  function update<K extends keyof GrowthConfigurationForm>(
    field: K,
    value: GrowthConfigurationForm[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  return (
    <SharedCollaborativeEditorShell
      resourceLabel={resourceLabel}
      title={`Edit ${resourceLabel} details`}
      description={`Update the title or description of this shared ${resourceLabel}.`}
      target={target}
      mutation={mutation}
      eligible={canEditGrowthConfiguration(
        resourceType,
        permissions,
        content,
      )}
      disabled={disabled}
      dirty={dirty}
      valid={validation.valid}
      resourceFingerprint={
        getGrowthConfigurationFingerprint(
          resourceType,
          content,
        )
      }
      draftFingerprint={JSON.stringify(form)}
      createDraft={() => {
        if (!validation.valid) {
          throw new Error(validation.error);
        }

        return validation.draft;
      }}
      successTitle="Growth details updated"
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
          maxLength={GROWTH_VALIDATION_LIMITS.titleLength}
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
          maxLength={
            GROWTH_VALIDATION_LIMITS.descriptionLength
          }
          value={form.description}
          onChange={(event) =>
            update("description", event.target.value)
          }
          placeholder="Optional description"
        />
      </label>

      <p className="text-xs text-muted">
        Private writing, organization, associations,
        lifecycle, and other owner-only settings cannot
        be changed here.
      </p>

      {dirty && !validation.valid && (
        <p role="alert" className="text-sm text-danger">
          {validation.error}
        </p>
      )}
    </SharedCollaborativeEditorShell>
  );
}
