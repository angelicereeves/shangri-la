"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  AlertCircle,
  LoaderCircle,
  X,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import {
  goalActionLabels,
  goalActionDescriptions,
  type GoalManagementAction,
} from "../utils/goalLifecycleActions";

import {
  getGoalDisplayProgress,
} from "../utils/goalPresentation";

interface GoalLifecycleDialogProps {
  goal: Goal;
  action: GoalManagementAction;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (
    completionOverride: boolean,
  ) => Promise<boolean>;
}

export default function GoalLifecycleDialog({
  goal,
  action,
  saving,
  error,
  onCancel,
  onConfirm,
}: GoalLifecycleDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [override, setOverride] = useState(false);

  const progress = getGoalDisplayProgress(goal);

  const needsOverride =
    action === "complete" &&
    goal.measurement.type !== "completion" &&
    (progress === null || progress < 100);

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="goal-lifecycle-title"
      onCancel={(event) => {
        event.preventDefault();

        if (!saving) {
          onCancel();
        }
      }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-primary/20 bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <AlertCircle className="h-6 w-6" />
        </div>

        <button
          type="button"
          aria-label="Close dialog"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg p-2 text-muted hover:bg-primary/10 disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <h2
        id="goal-lifecycle-title"
        className="mt-4 text-xl font-semibold"
      >
        {goalActionLabels[action]}
      </h2>

      <p className="mt-2 break-words text-sm font-medium">
        {goal.title}
      </p>

      <p className="mt-3 text-sm leading-relaxed text-muted">
        {goalActionDescriptions[action]}
      </p>

      {needsOverride && (
        <label className="mt-5 flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
          <input
            type="checkbox"
            checked={override}
            disabled={saving}
            onChange={(event) =>
              setOverride(event.target.checked)
            }
            className="mt-1 h-4 w-4 shrink-0 accent-primary"
          />

          <span className="text-sm leading-relaxed">
            I understand that my measured target has not
            been reached, and I still want to complete
            this goal.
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
          className="rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={saving || (needsOverride && !override)}
          onClick={() => {
            void onConfirm(override);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          {saving && (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          )}

          {saving ? "Saving..." : goalActionLabels[action]}
        </button>
      </div>
    </dialog>
  );
}
