"use client";

import { useState } from "react";

import type {
  SharedGoalProgressRecord,
} from "@/lib/validation/relationship/projections/goalChildren";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  getGoalProgressEligibility,
  getGoalProgressRecordEligibility,
  type GoalProgressContext,
  type GoalCollaborationPermissions,
} from "../../client/collaboration/goalProgressEligibility";

import {
  createInitialGoalProgressForm,
  getSharedRecordableMeasurement,
  validateSharedGoalProgressForm,
} from "../../client/collaboration/goalProgressForm";

import {
  createGoalProgressExpectation,
  createGoalProgressRecordExpectation,
  getGoalProgressResourceFingerprint,
} from "../../client/collaboration/goalProgressExpectations";

import {
  createGoalProgressDraft,
  createGoalProgressCorrectionDraft,
  createGoalProgressVoidDraft,
  createGoalProgressRestoreDraft,
} from "../../client/collaboration/goalProgressPayload";

import SharedGoalEditorShell from "./SharedGoalEditorShell";

export type GoalProgressEditorMode =
  | "record"
  | "correct"
  | "void"
  | "restore";

interface Props {
  mode: GoalProgressEditorMode;
  context: GoalProgressContext;
  record: SharedGoalProgressRecord | null;
  permissions: GoalCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

const titles = {
  record: "Record progress",
  correct: "Correct progress",
  void: "Void progress record",
  restore: "Restore progress record",
};

const successTitles = {
  record: "Goal progress recorded",
  correct: "Goal progress corrected",
  void: "Progress record voided",
  restore: "Progress record restored",
};

export default function SharedGoalProgressEditor({
  mode,
  context,
  record,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const [originalRecord] = useState(record);

  const [originalMeasurement] = useState(
    context.measurement,
  );

  const [initial] = useState(() =>
    createInitialGoalProgressForm(
      originalMeasurement,
      originalRecord,
    ),
  );

  const [form, setForm] = useState(initial);

  const [acknowledged, setAcknowledged] =
    useState(false);

  const editingValue =
    mode === "record" || mode === "correct";

  const configuration =
    getSharedRecordableMeasurement(
      originalMeasurement,
    );

  const eligibility =
    getGoalProgressEligibility(
      permissions,
      context,
    );

  const recordEligibility =
    getGoalProgressRecordEligibility(
      permissions,
      context,
      record,
    );

  const eligible =
    mode === "record"
      ? eligibility.canRecordProgress
      : mode === "correct"
        ? recordEligibility.canCorrect
        : mode === "void"
          ? recordEligibility.canVoid
          : recordEligibility.canRestore;

  const validation =
    validateSharedGoalProgressForm(
      originalMeasurement,
      form,
    );

  const dirty = editingValue
    ? JSON.stringify(form) !== JSON.stringify(initial)
    : acknowledged;

  const valid = editingValue
    ? validation.valid
    : acknowledged && record !== null;

  function createDraft() {
    const expectedGoalVersion =
      context.concurrency.version;

    if (mode === "record") {
      if (!validation.valid) {
        throw new Error("Invalid progress value.");
      }

      return createGoalProgressDraft({
        expectedGoalVersion,
        expectation:
          createGoalProgressExpectation(context),
        operation: validation.operation,
        effectiveDateKey: form.effectiveDateKey,
      });
    }

    if (!record) {
      throw new Error(
        "The progress record is no longer available.",
      );
    }

    const base = {
      expectedGoalVersion,
      recordId: record.id,
      expectation:
        createGoalProgressRecordExpectation(
          context,
          record,
        ),
    };

    switch (mode) {
      case "correct":
        if (!validation.valid) {
          throw new Error("Invalid progress value.");
        }

        return createGoalProgressCorrectionDraft({
          ...base,
          correctedOperation: validation.operation,
          correctedEffectiveDateKey:
            form.effectiveDateKey,
        });

      case "void":
        return createGoalProgressVoidDraft(base);

      case "restore":
        return createGoalProgressRestoreDraft(base);
    }
  }

  const valueLabel =
    configuration?.type === "percentage"
      ? "Percentage"
      : configuration?.type === "qualitative"
        ? "Assessment"
        : configuration?.type === "numerical"
          ? `Value (${configuration.unit})`
          : "Value";

  const step =
    configuration?.type === "percentage"
      ? 0.01
      : configuration?.type === "numerical"
        ? 10 ** -configuration.decimalPlaces
        : 1;

  return (
    <SharedGoalEditorShell
      title={titles[mode]}
      description={
        editingValue
          ? "Update the shared goal progress."
          : "Review this historical change before saving."
      }
      target={target}
      mutation={mutation}
      eligible={eligible}
      disabled={disabled}
      dirty={dirty}
      valid={valid}
      resourceFingerprint={
        getGoalProgressResourceFingerprint(
          context,
          record,
        )
      }
      draftFingerprint={
        JSON.stringify({ form, acknowledged })
      }
      createDraft={createDraft}
      successTitle={successTitles[mode]}
      onClose={onClose}
    >
      {editingValue ? (
        <div className="space-y-4">
          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Effective date
            </span>

            <input
              type="date"
              className="input"
              required
              value={form.effectiveDateKey}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  effectiveDateKey:
                    event.target.value,
                }))
              }
            />
          </label>

          {configuration?.type === "numerical" &&
            configuration.mode === "accumulate" && (
              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Contribution direction
                </span>

                <select
                  className="input"
                  value={form.direction}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      direction:
                        event.target.value === "subtract"
                          ? "subtract"
                          : "add",
                    }))
                  }
                >
                  <option value="add">Add</option>
                  <option value="subtract">
                    Subtract
                  </option>
                </select>
              </label>
            )}

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              {valueLabel}
            </span>

            <input
              type="number"
              className="input"
              required
              step={step}
              value={form.value}
              min={
                configuration?.type === "percentage"
                  ? 0
                  : undefined
              }
              max={
                configuration?.type === "percentage"
                  ? 100
                  : undefined
              }
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  value: event.target.value,
                }))
              }
            />
          </label>

          {dirty && !validation.valid && (
            <p
              role="alert"
              className="text-sm text-warning"
            >
              {validation.error}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-border p-4">
            <p className="font-medium">
              {originalRecord?.effectiveDateKey}
            </p>

            <p className="text-sm text-muted">
              {originalRecord?.formattedValue ??
                "Progress record"}
            </p>
          </div>

          <p className="text-sm text-muted">
            {mode === "void"
              ? "Voiding excludes this record from effective progress without deleting its history."
              : "Restoring makes this record effective again and may change calculated progress."}
          </p>

          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) =>
                setAcknowledged(event.target.checked)
              }
            />

            <span className="text-sm">
              I understand this change affects goal
              progress.
            </span>
          </label>
        </div>
      )}
    </SharedGoalEditorShell>
  );
}
