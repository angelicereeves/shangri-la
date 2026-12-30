"use client";

import { useState } from "react";

import type {
  SharedGrowthLearningContent,
} from "@/lib/validation/relationship/projections/growth";

import type {
  CollaborativeMutationTarget,
  CollaborativeMutationDraft,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  GrowthCollaborationPermissions,
} from "../../client/collaboration/growthConfigurationEligibility";

import {
  buildGrowthLearningProgressDraft,
  formatGrowthLearningPercentage,
} from "../../client/collaboration/growthLearningProgressForm";

import {
  canEditGrowthLearningProgress,
  getGrowthWorkspaceFingerprint,
} from "../../client/collaboration/growthWorkspaceEligibility";

import SharedCollaborativeEditorShell
  from "./SharedCollaborativeEditorShell";

interface Props {
  content: SharedGrowthLearningContent;
  permissions: GrowthCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGrowthLearningProgressEditor({
  content,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const [original] = useState(() => ({
    version: content.version,
    basisPoints: content.progress.progressBasisPoints,
  }));

  const initialPercentage =
    formatGrowthLearningPercentage(original.basisPoints);

  const [percentage, setPercentage] =
    useState(initialPercentage);

  const dirty = percentage !== initialPercentage;

  function createDraft(): CollaborativeMutationDraft {
    return buildGrowthLearningProgressDraft(
      original.version,
      original.basisPoints,
      percentage,
    );
  }

  let error: string | null = null;

  try {
    createDraft();
  } catch (cause) {
    error = cause instanceof Error
      ? cause.message
      : "Invalid learning progress.";
  }

  return (
    <SharedCollaborativeEditorShell
      resourceLabel="learning progress"
      title="Update learning progress"
      description="Record the current overall completion percentage."
      target={target}
      mutation={mutation}
      eligible={canEditGrowthLearningProgress(
        permissions,
        content,
      )}
      disabled={disabled}
      dirty={dirty}
      valid={error === null}
      resourceFingerprint={
        getGrowthWorkspaceFingerprint(content)
      }
      draftFingerprint={percentage}
      createDraft={createDraft}
      successTitle="Learning progress updated"
      onClose={onClose}
    >
      <label className="block space-y-1">
        <span className="text-sm font-medium">
          Completion percentage
        </span>

        <input
          type="number"
          className="input w-full"
          min={0}
          max={100}
          step={0.01}
          value={percentage}
          onChange={event =>
            setPercentage(event.target.value)
          }
          required
        />
      </label>

      <p className="text-xs text-muted">
        Setting progress to 100% completes the learning
        item. Reducing completed progress may reopen it.
      </p>

      {dirty && error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </SharedCollaborativeEditorShell>
  );
}
