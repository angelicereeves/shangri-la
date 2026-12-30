"use client";

import { useState } from "react";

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
  createGoalChildReorderDraft,
  type GoalChildKind,
} from "../../client/collaboration/goalChildPayload";

import {
  moveGoalChild,
  validateGoalChildDraft,
} from "../../client/collaboration/goalChildForm";

import {
  getGoalChildCollection,
  getGoalChildEligibility,
  getGoalChildResourceFingerprint,
} from "../../client/collaboration/goalChildEligibility";

import SharedGoalEditorShell from "./SharedGoalEditorShell";

interface Props {
  kind: GoalChildKind;
  content: SharedGoalContent;
  permissions: GoalCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGoalChildReorderEditor({
  kind,
  content,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const collection = getGoalChildCollection(
    content,
    kind,
  );

  const [originalItems] = useState(
    () => [...collection.items],
  );

  const [initial] = useState(
    () => originalItems.map((item) => item.id),
  );

  const [orderedIds, setOrderedIds] =
    useState(initial);

  const dirty =
    JSON.stringify(initial) !==
    JSON.stringify(orderedIds);

  const eligibility = getGoalChildEligibility(
    permissions,
    content,
    kind,
  );

  const currentIds = new Set(
    collection.items.map((item) => item.id),
  );

  const completeOrder =
    !collection.hasMore &&
    orderedIds.length === currentIds.size &&
    new Set(orderedIds).size === orderedIds.length &&
    orderedIds.every((id) => currentIds.has(id));

  const validation = validateGoalChildDraft(() =>
    createGoalChildReorderDraft(kind, {
      expectedGoalVersion: content.concurrency.version,
      orderedIds,
    }),
  );

  const originalItemsById = new Map(
    originalItems.map((item) => [item.id, item]),
  );

  const plural =
    kind === "milestone" ? "milestones" : "actions";

  return (
    <SharedGoalEditorShell
      title={`Reorder ${plural}`}
      description={`Save the new order of shared ${plural}?`}
      target={target}
      mutation={mutation}
      eligible={eligibility.canReorder && completeOrder}
      disabled={disabled}
      dirty={dirty}
      valid={validation.valid && completeOrder}
      resourceFingerprint={
        getGoalChildResourceFingerprint(content, kind)
      }
      draftFingerprint={JSON.stringify(orderedIds)}
      createDraft={() => {
        if (!validation.valid) {
          throw new Error(validation.error);
        }

        return validation.draft;
      }}
      successTitle="Goal order updated"
      onClose={onClose}
    >
      <p className="text-sm text-muted">
        Use the up and down controls to arrange the
        {` ${plural}`} in your preferred order.
      </p>

      <ol className="space-y-2">
        {orderedIds.map((id, index) => {
          const item = originalItemsById.get(id);
          const title = item?.title ?? "Unavailable item";

          return (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="text-sm text-muted">
                  {index + 1}.
                </span>

                <span className="break-words font-medium">
                  {title}
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  className="button-secondary"
                  aria-label={`Move ${title} up`}
                  disabled={index === 0}
                  onClick={() =>
                    setOrderedIds((previous) =>
                      moveGoalChild(previous, id, "up"),
                    )
                  }
                >
                  Up
                </button>

                <button
                  type="button"
                  className="button-secondary"
                  aria-label={`Move ${title} down`}
                  disabled={
                    index === orderedIds.length - 1
                  }
                  onClick={() =>
                    setOrderedIds((previous) =>
                      moveGoalChild(previous, id, "down"),
                    )
                  }
                >
                  Down
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      {!completeOrder && (
        <p role="alert" className="text-sm text-warning">
          The shared collection changed. Your draft order
          has been preserved, but cannot be submitted.
        </p>
      )}
    </SharedGoalEditorShell>
  );
}
