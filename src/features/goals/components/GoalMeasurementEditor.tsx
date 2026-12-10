"use client";

import { useState } from "react";

import type {
  Goal,
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

import {
  createGoalMeasurementDraft,
} from "../utils/goalMeasurementDraft";

interface GoalMeasurementEditorProps {
  goal: Goal;
  saving: boolean;
  onSave: (configuration: unknown) => Promise<boolean>;
}

export default function GoalMeasurementEditor({
  goal,
  saving,
  onSave,
}: GoalMeasurementEditorProps) {
  const [expanded, setExpanded] = useState(false);

  const [draft, setDraft] = useState(() =>
    createGoalMeasurementDraft(goal.measurement),
  );

  const [error, setError] = useState<string | null>(null);

  const measurement =
    goal.measurement.type === "hybrid"
      ? goal.measurement.secondaryComponent
      : goal.measurement;

  const canEdit =
    !goal.archivedAt &&
    goal.status !== "completed" &&
    goal.status !== "abandoned" &&
    (
      (
        measurement.type === "numerical" &&
        measurement.mode !== "maintain_range"
      ) ||
      measurement.type === "qualitative" ||
      goal.measurement.type === "hybrid"
    );

  function update<K extends keyof typeof draft>(
    key: K,
    value: (typeof draft)[K],
  ) {
    setDraft((current) => ({
      ...current,
      [key]: value,
    }));

    setError(null);
  }

  function scaledValue(
    value: string,
    decimalPlaces: number,
  ) {
    if (!value.trim()) {
      throw new Error("Please enter a numerical value.");
    }

    const scaled =
      Number(value) * 10 ** decimalPlaces;

    const rounded = Math.round(scaled);

    if (
      !Number.isSafeInteger(rounded) ||
      Math.abs(scaled - rounded) > 0.000001
    ) {
      throw new Error(
        "Enter a valid value using the existing decimal precision.",
      );
    }

    return rounded;
  }

  async function saveMeasurement() {
    if (saving || !canEdit) return;

    setError(null);

    try {
      let configuration: GoalMeasurementConfig =
        structuredClone(goal.measurement);

      if (
        configuration.type === "numerical" &&
        configuration.mode !== "maintain_range"
      ) {
        configuration.target = scaledValue(
          draft.target,
          configuration.decimalPlaces,
        );
      }

      if (configuration.type === "qualitative") {
        if (draft.assessmentPrompt.trim()) {
          configuration.assessmentPrompt =
            draft.assessmentPrompt.trim();
        } else {
          delete configuration.assessmentPrompt;
        }

        if (draft.targetAssessment) {
          configuration.targetAssessment =
            Number(draft.targetAssessment) as 1 | 2 | 3 | 4 | 5;
        } else {
          delete configuration.targetAssessment;
        }
      }

      if (configuration.type === "hybrid") {
        configuration.milestoneWeight =
          scaledValue(draft.milestoneWeight, 2);

        configuration.secondaryWeight =
          10000 - configuration.milestoneWeight;

        if (
          configuration.secondaryComponent.type === "numerical"
        ) {
          configuration.secondaryComponent.target =
            scaledValue(
              draft.target,
              configuration.secondaryComponent.decimalPlaces,
            );
        }
      }

      configuration =
        goalMeasurementConfigSchema.parse(configuration);

      await onSave(configuration);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to update measurement.",
      );
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-primary/15 p-5">
      <div>
        <h2 className="text-lg font-semibold">
          Measurement settings
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          Update compatible measurement settings while preserving
          previously recorded progress.
        </p>
      </div>

      {!canEdit ? (
        <p className="text-sm text-muted">
          This measurement configuration cannot currently be edited.
          You can still update other available goal settings.
        </p>
      ) : !expanded ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => setExpanded(true)}
          className="rounded-xl border border-primary/20 px-4 py-2 text-sm font-medium text-primary"
        >
          Edit measurement
        </button>
      ) : (
        <div className="space-y-4">
          {measurement.type === "numerical" &&
            measurement.mode !== "maintain_range" && (
              <label className={goalLabelClass}>
                Target value ({measurement.unit})

                <input
                  type="number"
                  step="any"
                  value={draft.target}
                  onChange={(event) =>
                    update("target", event.target.value)
                  }
                  className={goalInputClass}
                />
              </label>
            )}

          {measurement.type === "qualitative" && (
            <>
              <label className={goalLabelClass}>
                Assessment question

                <input
                  value={draft.assessmentPrompt}
                  onChange={(event) =>
                    update("assessmentPrompt", event.target.value)
                  }
                  className={goalInputClass}
                />
              </label>

              <label className={goalLabelClass}>
                Target assessment

                <select
                  value={draft.targetAssessment}
                  onChange={(event) =>
                    update("targetAssessment", event.target.value)
                  }
                  className={goalInputClass}
                >
                  <option value="">Not specified</option>

                  {[1, 2, 3, 4, 5].map((rating) => (
                    <option key={rating} value={rating}>
                      {rating} / 5
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {goal.measurement.type === "hybrid" && (
            <label className={goalLabelClass}>
              Milestone contribution (%)

              <input
                type="number"
                min="0.01"
                max="99.99"
                step="0.01"
                value={draft.milestoneWeight}
                onChange={(event) =>
                  update("milestoneWeight", event.target.value)
                }
                className={goalInputClass}
              />

              <span className="mt-2 block text-xs text-muted">
                The remaining percentage comes from the
                secondary measurement.
              </span>
            </label>
          )}

          <div className="rounded-xl bg-primary/5 p-4 text-xs leading-relaxed text-muted">
            Your measurement type, starting values, units,
            decimal precision and historical records will
            remain unchanged. Your calculated progress may
            change to reflect the updated target.
          </div>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <p className="text-xs text-muted">
            Measurement settings are saved separately from
            other goal details. Saving them closes this editor
            without saving other unsaved changes.
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDraft(
                  createGoalMeasurementDraft(goal.measurement),
                );

                setExpanded(false);
                setError(null);
              }}
              className="rounded-xl border border-primary/20 px-4 py-2 text-sm"
            >
              Cancel measurement edit
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void saveMeasurement()}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save measurement"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
