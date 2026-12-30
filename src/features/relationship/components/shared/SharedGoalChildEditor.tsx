"use client";

import { useState } from "react";

import {
  GOAL_VALIDATION_LIMITS,
  goalPrioritySchema,
} from "@/lib/validation/goalPrimitives";

import {
  GOAL_ACTION_VALIDATION_LIMITS,
} from "@/lib/validation/goalAction";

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

import type {
  GoalChildKind,
} from "../../client/collaboration/goalChildPayload";

import {
  buildGoalChildCreateDraft,
  buildGoalChildEditDraft,
  createInitialGoalChildForm,
  getNextGoalChildOrder,
  validateGoalChildDraft,
  type SharedGoalChild,
  type GoalChildForm,
} from "../../client/collaboration/goalChildForm";

import {
  getGoalChildCollection,
  getGoalChildEligibility,
  getGoalChildItemEligibility,
  getGoalChildResourceFingerprint,
  isGoalActionParentAvailable,
} from "../../client/collaboration/goalChildEligibility";

import SharedGoalEditorShell from "./SharedGoalEditorShell";

interface Props {
  kind: GoalChildKind;
  mode: "create" | "edit";
  child: SharedGoalChild | null;
  content: SharedGoalContent;
  permissions: GoalCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGoalChildEditor({
  kind,
  mode,
  child,
  content,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const [originalChild] = useState(child);

  const [initial] = useState(() =>
    createInitialGoalChildForm(originalChild),
  );

  const [form, setForm] = useState(initial);

  const isEditing = mode === "edit";
  const isMilestone = kind === "milestone";

  const dirty =
    JSON.stringify(form) !== JSON.stringify(initial);

  const eligibility = getGoalChildEligibility(
    permissions,
    content,
    kind,
  );

  const itemEligibility = getGoalChildItemEligibility(
    permissions,
    content,
    kind,
    child,
  );

  const eligible = isEditing
    ? itemEligibility.canEdit
    : eligibility.canCreate;

  const collection = getGoalChildCollection(
    content,
    kind,
  );

  const milestones = content.milestones.items.filter(
    (milestone) =>
      isGoalActionParentAvailable(content, milestone.id),
  );

  const selectedParentExists =
    form.milestoneId === "" ||
    milestones.some(
      (milestone) => milestone.id === form.milestoneId,
    );

  const validParent =
    isMilestone ||
    isGoalActionParentAvailable(
      content,
      form.milestoneId || null,
    );

  const validation = validateGoalChildDraft(() => {
    if (!validParent) {
      throw new Error(
        "Select an open, available parent milestone.",
      );
    }

    if (isEditing) {
      if (originalChild === null) {
        throw new Error(
          "The original goal item is unavailable.",
        );
      }

      return buildGoalChildEditDraft(
        kind,
        form,
        originalChild,
        content.concurrency.version,
      );
    }

    return buildGoalChildCreateDraft(
      kind,
      form,
      content.concurrency.version,
      getNextGoalChildOrder(collection.items),
    );
  });

  function update<K extends keyof GoalChildForm>(
    field: K,
    value: GoalChildForm[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  return (
    <SharedGoalEditorShell
      title={`${isEditing ? "Edit" : "Create"} ${kind}`}
      description={
        isEditing
          ? `Save changes to this shared ${kind}?`
          : `Add a new ${kind} to this shared goal?`
      }
      target={target}
      mutation={mutation}
      eligible={eligible}
      disabled={disabled}
      dirty={dirty}
      valid={validation.valid}
      resourceFingerprint={
        getGoalChildResourceFingerprint(content, kind)
      }
      draftFingerprint={JSON.stringify(form)}
      createDraft={() => {
        if (!validation.valid) {
          throw new Error(validation.error);
        }

        return validation.draft;
      }}
      successTitle={
        isEditing
          ? `${isMilestone ? "Milestone" : "Action"} updated`
          : `${isMilestone ? "Milestone" : "Action"} created`
      }
      onClose={onClose}
    >
      <label className="block space-y-1">
        <span className="text-sm font-medium">
          Title
        </span>

        <input
          className="input w-full"
          type="text"
          value={form.title}
          maxLength={GOAL_VALIDATION_LIMITS.titleLength}
          onChange={(event) =>
            update("title", event.target.value)
          }
          required
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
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

        <label className="block space-y-1">
          <span className="text-sm font-medium">
            Target date
          </span>

          <input
            className="input w-full"
            type="date"
            value={form.targetDate}
            onChange={(event) =>
              update("targetDate", event.target.value)
            }
          />
        </label>

        {isMilestone && (
          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Planned start date
            </span>

            <input
              className="input w-full"
              type="date"
              value={form.plannedStartDate}
              onChange={(event) =>
                update(
                  "plannedStartDate",
                  event.target.value,
                )
              }
            />
          </label>
        )}

        {!isMilestone && (
          <>
            <label className="block space-y-1">
              <span className="text-sm font-medium">
                Parent milestone
              </span>

              <select
                className="input w-full"
                value={form.milestoneId}
                onChange={(event) =>
                  update("milestoneId", event.target.value)
                }
              >
                <option value="">
                  Goal-level action
                </option>

                {!selectedParentExists && (
                  <option value={form.milestoneId} disabled>
                    Existing milestone (unavailable)
                  </option>
                )}

                {milestones.map((milestone) => (
                  <option
                    key={milestone.id}
                    value={milestone.id}
                  >
                    {milestone.title}
                  </option>
                ))}
              </select>

              {content.milestones.hasMore && (
                <span className="block text-xs text-muted">
                  Only open, currently shared milestones are
                  available for assignment.
                </span>
              )}
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium">
                Estimated duration (minutes)
              </span>

              <input
                className="input w-full"
                type="number"
                min={1}
                max={
                  GOAL_ACTION_VALIDATION_LIMITS
                    .maximumEstimatedDurationMinutes
                }
                step={1}
                value={form.estimatedDurationMinutes}
                onChange={(event) =>
                  update(
                    "estimatedDurationMinutes",
                    event.target.value,
                  )
                }
              />
            </label>
          </>
        )}
      </div>

      {!isMilestone && (
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={form.isRequired}
            onChange={(event) =>
              update("isRequired", event.target.checked)
            }
          />

          <span className="text-sm font-medium">
            Required action
          </span>
        </label>
      )}

      {dirty && !validation.valid && (
        <p role="alert" className="text-sm text-danger">
          {validation.error}
        </p>
      )}
    </SharedGoalEditorShell>
  );
}
