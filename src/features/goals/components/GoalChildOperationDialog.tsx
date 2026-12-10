"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import type {
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import {
  goalChildOperationLabels,
  type GoalChildOperation,
} from "../utils/goalChildActions";

export type GoalChildOperationState =
  | {
      kind: "milestone";
      entity: GoalMilestone;
      operation: GoalChildOperation;
    }
  | {
      kind: "action";
      entity: GoalAction;
      operation: GoalChildOperation;
    };

interface GoalChildOperationDialogProps {
  selection: GoalChildOperationState;
  actions: GoalAction[];
  milestones: GoalMilestone[];
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (
    input: Record<string, unknown>,
  ) => Promise<boolean>;
}

export default function GoalChildOperationDialog({
  selection,
  actions,
  milestones,
  saving,
  error,
  onCancel,
  onConfirm,
}: GoalChildOperationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [confirmed, setConfirmed] = useState(false);

  const milestone =
    selection.kind === "milestone"
      ? selection.entity
      : undefined;

  const completing =
    selection.operation === "complete";

  const unfinishedActions = milestone
    ? actions.filter(
        (action) =>
          action.milestoneId === milestone.id &&
          action.isRequired &&
          action.archivedAt === undefined &&
          action.status !== "completed",
      )
    : [];

  const unfinishedDependencies = milestone
    ? milestone.dependencyIds.filter(
        (id) =>
          !milestones.some(
            (dependency) =>
              dependency.id === id &&
              dependency.status === "completed" &&
              dependency.archivedAt === undefined,
          ),
      )
    : [];

  const needsConfirmation =
    completing &&
    Boolean(milestone?.successCriteria);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  function submit() {
    const input: Record<string, unknown> = {
      operation: selection.operation,
    };

    if (milestone && completing && needsConfirmation) {
      input.successCriteriaConfirmed = confirmed;
    }

    void onConfirm(input);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="goal-child-operation-title"
      onCancel={(event) => {
        event.preventDefault();

        if (!saving) onCancel();
      }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-primary/20 bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <h2
        id="goal-child-operation-title"
        className="text-xl font-semibold"
      >
        {goalChildOperationLabels[selection.operation]}
        {" "}{selection.kind}
      </h2>

      <p className="mt-3 break-words font-medium">
        {selection.entity.title}
      </p>

      <p className="mt-2 text-sm text-muted">
        {selection.operation === "archive"
          ? "This item will be archived without deleting its history."
          : "Confirm this change to your goal."}
      </p>

      {completing && unfinishedActions.length > 0 && (
        <div className="mt-4 rounded-xl border border-primary/20 p-4">
          <p className="text-sm font-medium">
            Unfinished required actions
          </p>

          <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted">
            {unfinishedActions.map((action) => (
              <li key={action.id}>{action.title}</li>
            ))}
          </ul>
        </div>
      )}

      {completing && unfinishedDependencies.length > 0 && (
        <p className="mt-4 rounded-xl border border-primary/20 p-4 text-sm text-muted">
          This milestone has unfinished prerequisite milestones.
        </p>
      )}

      {needsConfirmation && (
        <label className="mt-4 flex items-start gap-3 rounded-xl border border-primary/20 p-4">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={saving}
            onChange={(event) =>
              setConfirmed(event.target.checked)
            }
            className="mt-1 h-4 w-4 accent-primary"
          />

          <span className="text-sm">
            I confirm that the success criteria have been met.

            <span className="mt-2 block whitespace-pre-wrap text-muted">
              {milestone?.successCriteria}
            </span>
          </span>
        </label>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-danger/10 p-3 text-sm text-danger"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium"
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={
            saving ||
            (needsConfirmation && !confirmed)
          }
          onClick={submit}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          {saving && (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          )}

          {saving
            ? "Saving..."
            : goalChildOperationLabels[selection.operation]}
        </button>
      </div>
    </dialog>
  );
}
