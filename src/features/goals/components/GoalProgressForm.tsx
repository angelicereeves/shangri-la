"use client";

import { useState } from "react";
import { PlusCircle, LoaderCircle } from "lucide-react";

import type {
  Goal,
} from "@/types/goals";

import type {
  GoalProgressOperation,
} from "@/types/goalProgress";

import {
  buildGoalProgressOperation,
  getRecordableMeasurement,
  type ProgressDirection,
} from "../utils/goalProgressForm";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

interface GoalProgressFormProps {
  goal: Goal;
  today: string;
  saving: boolean;
  onSubmit: (input: {
    operation: GoalProgressOperation;
    effectiveDateKey: string;
    notes?: string;
  }) => Promise<boolean>;
}

export default function GoalProgressForm({
  goal,
  today,
  saving,
  onSubmit,
}: GoalProgressFormProps) {
  const [value, setValue] = useState("");
  const [direction, setDirection] =
    useState<ProgressDirection>("add");

  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const configuration =
    getRecordableMeasurement(goal.measurement);

  if (!configuration) {
    return null;
  }

  const isAccumulation =
    configuration.type === "numerical" &&
    configuration.mode === "accumulate";

  const isPercentage =
    configuration.type === "percentage";

  const isQualitative =
    configuration.type === "qualitative";

  const decimalPlaces =
    configuration.type === "numerical"
      ? configuration.decimalPlaces
      : isPercentage
        ? 2
        : 0;

  const valueLabel = isPercentage
    ? "Current progress (%)"
    : isQualitative
      ? "Assessment"
      : isAccumulation
        ? "Contribution amount"
        : "Current value";

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setError(null);

    try {
      if (!date || date > today) {
        throw new Error(
          "Please select a valid date that is not in the future.",
        );
      }

      const operation = buildGoalProgressOperation(
        goal.measurement,
        {
          value,
          direction,
          effectiveDateKey: date,
        },
      );

      const success = await onSubmit({
        operation,
        effectiveDateKey: date,
        ...(notes.trim()
          ? { notes: notes.trim() }
          : {}),
      });

      if (success) {
        setValue("");
        setNotes("");
        setDate(today);
        setDirection("add");
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to record progress.",
      );
    }
  }

  return (
    <section className="rounded-2xl border border-primary/15 p-5 sm:p-6">
      <div className="mb-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <PlusCircle className="h-5 w-5 text-primary" />
          Record progress
        </h2>

        <p className="mt-1 text-sm text-muted">
          Add an update to track your progress over time.
        </p>

        {goal.measurement.type === "hybrid" && (
          <p className="mt-2 text-sm text-primary">
            This update applies to your secondary measurement.
            Milestone progress is calculated automatically.
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={saving} className="space-y-4">
          {isAccumulation && (
            <div className="grid grid-cols-2 gap-2">
              {(["add", "subtract"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={direction === option}
                  onClick={() => setDirection(option)}
                  className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                    direction === option
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-primary/15"
                  }`}
                >
                  {option === "add"
                    ? "Add contribution"
                    : "Subtract contribution"}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={goalLabelClass}>
              {valueLabel}

              {isQualitative ? (
                <select
                  required
                  value={value}
                  onChange={(event) =>
                    setValue(event.target.value)
                  }
                  className={goalInputClass}
                >
                  <option value="">Select a rating</option>
                  <option value="1">1 — Very low</option>
                  <option value="2">2 — Low</option>
                  <option value="3">3 — Moderate</option>
                  <option value="4">4 — High</option>
                  <option value="5">5 — Very high</option>
                </select>
              ) : (
                <div className="flex items-center gap-2">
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

                  {configuration.type === "numerical" && (
                    <span className="text-sm text-muted">
                      {configuration.unit}
                    </span>
                  )}
                </div>
              )}
            </label>

            <label className={goalLabelClass}>
              Effective date
              <input
                required
                type="date"
                value={date}
                max={today}
                onChange={(event) =>
                  setDate(event.target.value)
                }
                className={goalInputClass}
              />
            </label>
          </div>

          {configuration.type === "qualitative" &&
            configuration.assessmentPrompt && (
              <p className="rounded-xl bg-primary/5 p-3 text-sm">
                {configuration.assessmentPrompt}
              </p>
            )}

          <label className={goalLabelClass}>
            Notes (optional)
            <textarea
              rows={3}
              value={notes}
              onChange={(event) =>
                setNotes(event.target.value)
              }
              placeholder="What did you accomplish? How did it go?"
              className={goalInputClass}
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <PlusCircle className="h-4 w-4" />
            )}

            {saving ? "Recording..." : "Record progress"}
          </button>
        </fieldset>
      </form>
    </section>
  );
}
