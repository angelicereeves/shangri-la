"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { LoaderCircle } from "lucide-react";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressRecord,
  GoalProgressOperation,
} from "@/types/goalProgress";

import {
  buildGoalProgressOperation,
  getRecordableMeasurement,
} from "../utils/goalProgressForm";

import {
  formatProgressOperation,
  getProgressOperationFormValues,
} from "../utils/goalProgressPresentation";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

export type ProgressHistoryAction =
  | "correct"
  | "void"
  | "restore";

export interface ProgressHistoryChanges {
  correctedOperation?: GoalProgressOperation;
  correctedEffectiveDateKey?: string;
  notes?: string;
  reason?: string;
}

interface GoalProgressHistoryDialogProps {
  record: GoalProgressRecord;
  measurement: GoalMeasurementConfig;
  action: ProgressHistoryAction;
  today: string;
  existingNotes?: string;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (
    changes: ProgressHistoryChanges,
  ) => Promise<boolean>;
}

export default function GoalProgressHistoryDialog({
  record,
  measurement,
  action,
  today,
  existingNotes,
  saving,
  error,
  onCancel,
  onConfirm,
}: GoalProgressHistoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const initial =
    getProgressOperationFormValues(
      record.operation,
      measurement,
    );

  const [value, setValue] = useState(initial.value);
  const [direction, setDirection] =
    useState(initial.direction);

  const [date, setDate] =
    useState(record.effectiveDateKey);

  const [notes, setNotes] =
    useState(existingNotes ?? "");

  const [reason, setReason] = useState("");

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const configuration =
    getRecordableMeasurement(measurement);

  const isAccumulation =
    configuration?.type === "numerical" &&
    configuration.mode === "accumulate";

  const isPercentage =
    configuration?.type === "percentage";

  const isQualitative =
    configuration?.type === "qualitative";

  const decimalPlaces =
    configuration?.type === "numerical"
      ? configuration.decimalPlaces
      : isPercentage
        ? 2
        : 0;

  const title =
    action === "correct"
      ? "Correct progress record"
      : action === "void"
        ? "Void progress record"
        : "Restore progress record";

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

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (saving) return;

    setValidationError(null);

    try {
      const changes: ProgressHistoryChanges = {
        ...(reason.trim()
          ? { reason: reason.trim() }
          : {}),
      };

      if (action === "correct") {
        if (!date || date > today) {
          throw new Error(
            "Please select a valid effective date.",
          );
        }

        changes.correctedOperation =
          buildGoalProgressOperation(
            measurement,
            {
              value,
              direction,
              effectiveDateKey: date,
            },
          );

        changes.correctedEffectiveDateKey = date;

        if (
          notes.trim() &&
          notes.trim() !== existingNotes
        ) {
          changes.notes = notes.trim();
        }
      }

      await onConfirm(changes);
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : "Unable to update this record.",
      );
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="progress-history-dialog-title"
      onCancel={(event) => {
        event.preventDefault();

        if (!saving) onCancel();
      }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-primary/20 bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <h2
        id="progress-history-dialog-title"
        className="text-xl font-semibold"
      >
        {title}
      </h2>

      <div className="mt-4 rounded-xl bg-primary/5 p-4">
        <p className="text-xs text-muted">
          Original record
        </p>

        <p className="mt-1 text-lg font-semibold text-primary">
          {formatProgressOperation(
            record.operation,
            measurement,
          )}
        </p>

        <p className="mt-1 text-sm text-muted">
          {record.effectiveDateKey}
        </p>
      </div>

      <p className="mt-4 text-sm text-muted">
        {action === "correct"
          ? "Your original record will remain in the revision history."
          : action === "void"
            ? "This record will no longer contribute to your goal's progress."
            : "This record will contribute to your goal's progress again."}
      </p>

      <form onSubmit={handleSubmit} className="mt-5">
        <fieldset disabled={saving} className="space-y-4">
          {action === "correct" && (
            <>
              {isAccumulation && (
                <label className={goalLabelClass}>
                  Contribution type

                  <select
                    value={direction}
                    onChange={(event) =>
                      setDirection(
                        event.target.value === "subtract"
                          ? "subtract"
                          : "add",
                      )
                    }
                    className={goalInputClass}
                  >
                    <option value="add">Add</option>
                    <option value="subtract">Subtract</option>
                  </select>
                </label>
              )}

              <label className={goalLabelClass}>
                Corrected value

                {isQualitative ? (
                  <select
                    required
                    value={value}
                    onChange={(event) =>
                      setValue(event.target.value)
                    }
                    className={goalInputClass}
                  >
                    {[1, 2, 3, 4, 5].map((rating) => (
                      <option key={rating} value={rating}>
                        {rating} / 5
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    type="number"
                    value={value}
                    step={10 ** -decimalPlaces}
                    min={isPercentage ? 0 : undefined}
                    max={isPercentage ? 100 : undefined}
                    onChange={(event) =>
                      setValue(event.target.value)
                    }
                    className={goalInputClass}
                  />
                )}
              </label>

              <label className={goalLabelClass}>
                Effective date

                <input
                  required
                  type="date"
                  max={today}
                  value={date}
                  onChange={(event) =>
                    setDate(event.target.value)
                  }
                  className={goalInputClass}
                />
              </label>

              <label className={goalLabelClass}>
                Notes

                <textarea
                  rows={3}
                  value={notes}
                  onChange={(event) =>
                    setNotes(event.target.value)
                  }
                  className={goalInputClass}
                />
              </label>
            </>
          )}

          <label className={goalLabelClass}>
            Reason (optional)

            <textarea
              rows={3}
              value={reason}
              onChange={(event) =>
                setReason(event.target.value)
              }
              placeholder="Why are you making this change?"
              className={goalInputClass}
            />
          </label>
        </fieldset>

        {(validationError || error) && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-danger/10 p-3 text-sm text-danger"
          >
            {validationError || error}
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
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            {saving && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}

            {saving
              ? "Saving..."
              : action === "correct"
                ? "Save correction"
                : action === "void"
                  ? "Void record"
                  : "Restore record"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
