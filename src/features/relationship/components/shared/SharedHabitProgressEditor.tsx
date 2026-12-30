"use client";

import { useState } from "react";

import type {
  SharedHabitTracking,
} from "@/lib/validation/relationship/projections/habits";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  createHabitProgressDraft,
  createHabitCorrectionDraft,
  parseHabitProgressValue,
} from "../../client/collaboration/habitForms";

import SharedHabitEditorShell from "./SharedHabitEditorShell";

interface ProgressRecord {
  dateKey: string;
  value: number | null;
  effectiveTracking?: SharedHabitTracking | null;
  expectedRecord: {
    version: number;
    createdAt: string;
  } | null;
}

interface Props {
  mode: "daily" | "history";
  record: ProgressRecord | null;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  eligible: boolean;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedHabitProgressEditor({
  mode,
  record,
  target,
  mutation,
  eligible,
  disabled,
  onClose,
}: Props) {
  const [original] = useState(record);

  const [rawValue, setRawValue] = useState(
    original?.value == null
      ? ""
      : String(original.value),
  );

  const tracking = original?.effectiveTracking;

  let parsedValue: number | null = null;
  let validationError: string | null = null;

  if (tracking && rawValue.trim() !== "") {
    try {
      parsedValue = parseHabitProgressValue(
        rawValue,
        tracking,
      );
    } catch (error) {
      validationError =
        error instanceof Error
          ? error.message
          : "Invalid progress value.";
    }
  }

  const dirty =
    rawValue !==
    (original?.value == null
      ? ""
      : String(original.value));

  const valid =
    original !== null &&
    tracking != null &&
    parsedValue !== null &&
    (
      mode === "daily" ||
      original.expectedRecord !== null
    );

  function createDraft() {
    if (
      !original ||
      !tracking ||
      parsedValue === null
    ) {
      throw new Error("Progress information unavailable.");
    }

    if (mode === "history") {
      if (!original.expectedRecord) {
        throw new Error(
          "Historical record no longer available.",
        );
      }

      return createHabitCorrectionDraft(
        {
          dateKey: original.dateKey,
          value: parsedValue,
          expectedRecord: original.expectedRecord,
        },
        tracking,
      );
    }

    return createHabitProgressDraft(
      {
        dateKey: original.dateKey,
        value: parsedValue,
        expectedRecord: original.expectedRecord,
      },
      tracking,
    );
  }

  return (
    <SharedHabitEditorShell
      title={
        mode === "daily"
          ? "Update daily progress"
          : "Correct historical progress"
      }
      description={
        `Save progress for ${original?.dateKey ?? "this date"}?`
      }
      target={target}
      mutation={mutation}
      eligible={eligible && record !== null}
      disabled={disabled}
      dirty={dirty}
      valid={valid}
      resourceFingerprint={JSON.stringify(record)}
      draftFingerprint={rawValue}
      createDraft={createDraft}
      successTitle={
        mode === "daily"
          ? "Habit progress updated"
          : "Habit history corrected"
      }
      onClose={onClose}
    >
      <p className="text-sm text-muted">
        Record date: {original?.dateKey ?? "Unavailable"}
      </p>

      {tracking?.type === "boolean" ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">
            Completion status
          </legend>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              { value: "1", label: "Completed" },
              { value: "0", label: "Not completed" },
            ].map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3"
              >
                <input
                  type="radio"
                  name="shared-habit-completion"
                  value={option.value}
                  checked={rawValue === option.value}
                  onChange={() => setRawValue(option.value)}
                />

                <span className="text-sm font-medium">
                  {option.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : tracking ? (
        <label className="block space-y-2">
          <span className="text-sm font-medium">
            {tracking.type === "duration"
              ? "Duration (minutes)"
              : tracking.type === "quantity"
                ? `Quantity (${tracking.unit})`
                : tracking.type === "limit"
                  ? `Amount (${tracking.unit})`
                  : "Progress value"}
          </span>

          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            className="input-field w-full"
            value={rawValue}
            onChange={(event) =>
              setRawValue(event.target.value)
            }
            aria-invalid={validationError !== null}
          />

          <span className="block text-xs text-muted">
            Tracking type: {tracking.type}
          </span>
        </label>
      ) : (
        <p role="alert" className="text-sm text-warning">
          Effective tracking information is unavailable.
        </p>
      )}

      {validationError && (
        <p role="alert" className="text-sm text-danger">
          {validationError}
        </p>
      )}

      <p className="text-xs text-muted">
        Private notes and the original record source
        will not be changed.
      </p>
    </SharedHabitEditorShell>
  );
}
