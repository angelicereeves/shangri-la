"use client";

import { useState } from "react";

import {
  goalChildOperationLabels,
} from "@/features/goals/utils/goalChildActions";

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
  createGoalChildTransitionDraft,
  type GoalChildKind,
  type GoalChildTransition,
} from "../../client/collaboration/goalChildPayload";

import type {
  SharedGoalChild,
} from "../../client/collaboration/goalChildForm";

import {
  getGoalChildItemEligibility,
  getGoalChildResourceFingerprint,
} from "../../client/collaboration/goalChildEligibility";

import SharedGoalEditorShell from "./SharedGoalEditorShell";

interface Props {
  kind: GoalChildKind;
  transition: GoalChildTransition;
  child: SharedGoalChild | null;
  content: SharedGoalContent;
  permissions: GoalCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGoalChildTransitionEditor({
  kind,
  transition,
  child,
  content,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const [originalChild] = useState(child);

  const [acknowledged, setAcknowledged] =
    useState(false);

  const label = goalChildOperationLabels[transition];

  const eligibility = getGoalChildItemEligibility(
    permissions,
    content,
    kind,
    child,
  );

  const eligible =
    originalChild !== null &&
    child !== null &&
    originalChild.id === child.id &&
    eligibility.transitions.includes(transition);

  const isMilestoneCompletion =
    kind === "milestone" &&
    transition === "complete";

  return (
    <SharedGoalEditorShell
      title={`${label} ${kind}`}
      description={
        `${label} this shared ${kind}? ` +
        "This may affect the goal's calculated progress."
      }
      target={target}
      mutation={mutation}
      eligible={eligible}
      disabled={disabled}
      dirty={acknowledged}
      valid={acknowledged && originalChild !== null}
      resourceFingerprint={
        getGoalChildResourceFingerprint(content, kind)
      }
      draftFingerprint={JSON.stringify({
        transition,
        acknowledged,
      })}
      createDraft={() => {
        if (originalChild === null) {
          throw new Error(
            "The original goal item is unavailable.",
          );
        }

        return createGoalChildTransitionDraft(kind, {
          expectedGoalVersion:
            content.concurrency.version,
          entityId: originalChild.id,
          expectedVersion: originalChild.version,
          transition,
        });
      }}
      successTitle={`${label} operation saved`}
      onClose={onClose}
    >
      <div className="space-y-2">
        <p className="font-medium break-words">
          {originalChild?.title ?? "Unavailable item"}
        </p>

        <p className="text-sm text-muted">
          This changes the status of the shared {kind}
          and may affect the goal&apos;s overall progress.
        </p>

        {isMilestoneCompletion && (
          <p className="text-sm text-warning">
            Completion is subject to the goal&apos;s
            requirements. If additional confirmation or
            prerequisites are required, the owner must
            resolve them before completion.
          </p>
        )}
      </div>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(event) =>
            setAcknowledged(event.target.checked)
          }
        />

        <span className="text-sm">
          I want to apply this status change.
        </span>
      </label>
    </SharedGoalEditorShell>
  );
}
