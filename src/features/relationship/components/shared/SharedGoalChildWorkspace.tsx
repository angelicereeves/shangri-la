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

import type {
  GoalChildKind,
  GoalChildTransition,
} from "../../client/collaboration/goalChildPayload";

import {
  getGoalChildCollection,
  getGoalChildEligibility,
  getGoalChildItemEligibility,
} from "../../client/collaboration/goalChildEligibility";

import SharedGoalChildEditor from "./SharedGoalChildEditor";
import SharedGoalChildTransitionEditor from "./SharedGoalChildTransitionEditor";
import SharedGoalChildReorderEditor from "./SharedGoalChildReorderEditor";

import {
  formatSharedLabel,
  SharedSection,
  SharedEmpty,
  SharedTruncationNotice,
} from "./SharedResourcePresentation";

interface Props {
  kind: GoalChildKind;
  content: SharedGoalContent;
  permissions?: GoalCollaborationPermissions;
  target?: CollaborativeMutationTarget;
  mutation?: CollaborativeMutationController;
  editingDisabled?: boolean;
  otherEditorActive?: boolean;
  onEditorChange?: (active: boolean) => void;
}

type EditorSelection =
  | { mode: "create" }
  | { mode: "edit"; childId: string }
  | {
      mode: "transition";
      childId: string;
      transition: GoalChildTransition;
    }
  | { mode: "reorder" };

export default function SharedGoalChildWorkspace({
  kind,
  content,
  permissions,
  target,
  mutation,
  editingDisabled = false,
  otherEditorActive = false,
  onEditorChange,
}: Props) {
  const [activeEditor, setActiveEditor] =
    useState<EditorSelection | null>(null);

  const effectivePermissions = permissions ?? {
    canCollaborate: false,
    capabilities: [],
  };

  const collection = getGoalChildCollection(
    content,
    kind,
  );

  const eligibility = getGoalChildEligibility(
    effectivePermissions,
    content,
    kind,
  );

  const isMilestone = kind === "milestone";

  const title = isMilestone
    ? "Milestones"
    : "Actions";

  const canOpenEditor =
    activeEditor === null &&
    !otherEditorActive &&
    !editingDisabled &&
    target !== undefined &&
    mutation !== undefined &&
    !mutation.busy &&
    !mutation.uncertain &&
    !mutation.isLocked();

  function openEditor(selection: EditorSelection) {
    if (!canOpenEditor) {
      return;
    }

    mutation?.clearError();
    setActiveEditor(selection);
    onEditorChange?.(true);
  }

  function closeEditor() {
    setActiveEditor(null);
    onEditorChange?.(false);
  }

  const activeChild =
    activeEditor &&
    "childId" in activeEditor
      ? collection.items.find(
          (item) => item.id === activeEditor.childId,
        ) ?? null
      : null;

  const editorDisabled =
    editingDisabled || otherEditorActive;

  return (
    <SharedSection title={title}>
      {target && mutation && (
        <div className="flex flex-wrap gap-2">
          {eligibility.canCreate && (
            <button
              type="button"
              className="button-primary"
              disabled={!canOpenEditor}
              onClick={() =>
                openEditor({ mode: "create" })
              }
            >
              {isMilestone
                ? "Add milestone"
                : "Add action"}
            </button>
          )}

          {eligibility.canReorder && (
            <button
              type="button"
              className="button-secondary"
              disabled={!canOpenEditor}
              onClick={() =>
                openEditor({ mode: "reorder" })
              }
            >
              {isMilestone
                ? "Reorder milestones"
                : "Reorder actions"}
            </button>
          )}
        </div>
      )}

      {activeEditor && target && mutation && (
        <>
          {(activeEditor.mode === "create" ||
            activeEditor.mode === "edit") && (
            <SharedGoalChildEditor
              kind={kind}
              mode={activeEditor.mode}
              child={activeChild}
              content={content}
              permissions={effectivePermissions}
              target={target}
              mutation={mutation}
              disabled={editorDisabled}
              onClose={closeEditor}
            />
          )}

          {activeEditor.mode === "transition" && (
            <SharedGoalChildTransitionEditor
              kind={kind}
              transition={activeEditor.transition}
              child={activeChild}
              content={content}
              permissions={effectivePermissions}
              target={target}
              mutation={mutation}
              disabled={editorDisabled}
              onClose={closeEditor}
            />
          )}

          {activeEditor.mode === "reorder" && (
            <SharedGoalChildReorderEditor
              kind={kind}
              content={content}
              permissions={effectivePermissions}
              target={target}
              mutation={mutation}
              disabled={editorDisabled}
              onClose={closeEditor}
            />
          )}
        </>
      )}

      {collection.items.length === 0 && (
        <SharedEmpty>
          {isMilestone
            ? "No shared milestones."
            : "No shared actions."}
        </SharedEmpty>
      )}

      {collection.items.map((child) => {
        const itemEligibility =
          getGoalChildItemEligibility(
            effectivePermissions,
            content,
            kind,
            child,
          );

        const parent =
          "milestoneId" in child
            ? content.milestones.items.find(
                (milestone) =>
                  milestone.id === child.milestoneId,
              )
            : undefined;

        return (
          <article
            key={child.id}
            className="space-y-3 rounded-xl border border-border p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="break-words font-semibold">
                {child.title}
              </h4>

              <span className="badge">
                {formatSharedLabel(child.status)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {child.priority !== null && (
                <span className="badge">
                  {formatSharedLabel(child.priority)}
                  {" priority"}
                </span>
              )}

              {child.targetDate && (
                <span className="badge">
                  Due {child.targetDate}
                </span>
              )}

              {"plannedStartDate" in child &&
                child.plannedStartDate && (
                  <span className="badge">
                    Starts {child.plannedStartDate}
                  </span>
                )}

              {"weight" in child &&
                child.weight !== null && (
                  <span className="badge">
                    Weight: {child.weight / 100}%
                  </span>
                )}

              {"isRequired" in child && (
                <span className="badge">
                  {child.isRequired
                    ? "Required"
                    : "Optional"}
                </span>
              )}

              {"estimatedDurationMinutes" in child &&
                child.estimatedDurationMinutes !== null && (
                  <span className="badge">
                    {child.estimatedDurationMinutes} min
                  </span>
                )}
            </div>

            {child.completedAt && (
              <p className="text-sm text-muted">
                Completed: {child.completedAt.slice(0, 10)}
              </p>
            )}

            {"milestoneId" in child && (
              <p className="text-sm text-muted">
                {child.milestoneId === null
                  ? "Goal-level action"
                  : `Milestone: ${
                      parent?.title ??
                      "Unavailable milestone"
                    }`}
              </p>
            )}

            {target && mutation && (
              <div className="flex flex-wrap gap-2">
                {itemEligibility.canEdit && (
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={!canOpenEditor}
                    aria-label={`Edit ${kind}: ${child.title}`}
                    onClick={() =>
                      openEditor({
                        mode: "edit",
                        childId: child.id,
                      })
                    }
                  >
                    Edit
                  </button>
                )}

                {itemEligibility.transitions.map(
                  (transition) => (
                    <button
                      key={transition}
                      type="button"
                      aria-label={
                        `${goalChildOperationLabels[transition]} ${kind}: ${child.title}`
                      }
                      className="button-secondary"
                      disabled={!canOpenEditor}
                      onClick={() =>
                        openEditor({
                          mode: "transition",
                          childId: child.id,
                          transition,
                        })
                      }
                    >
                      {goalChildOperationLabels[transition]}
                    </button>
                  ),
                )}
              </div>
            )}
          </article>
        );
      })}

      {collection.hasMore && (
        <>
          <SharedTruncationNotice />

          {eligibility.canManage && (
            <p className="text-sm text-muted">
              Creation and reordering require the
              complete collection to be available.
            </p>
          )}
        </>
      )}
    </SharedSection>
  );
}
