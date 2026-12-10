"use client";

import type { GoalMeasurementType } from "@/types/goals";

import {
  goalMeasurementLabels,
} from "../utils/goalPresentation";

export interface GoalMeasurementDraft {
  type: GoalMeasurementType;
  mode: "increase" | "decrease" | "accumulate" | "maintain_range";
  unit: string;
  decimalPlaces: string;
  baseline: string;
  target: string;
  minimum: string;
  maximum: string;
  assessmentFrequency: "daily" | "weekly" | "monthly";
  startingPercentage: string;
  assessmentPrompt: string;
  initialAssessment: string;
  targetAssessment: string;
  secondaryType: "numerical" | "percentage";
  milestoneWeight: string;
}

export const initialMeasurementDraft: GoalMeasurementDraft = {
  type: "completion",
  mode: "increase",
  unit: "",
  decimalPlaces: "0",
  baseline: "0",
  target: "",
  minimum: "",
  maximum: "",
  assessmentFrequency: "daily",
  startingPercentage: "0",
  assessmentPrompt: "",
  initialAssessment: "",
  targetAssessment: "",
  secondaryType: "percentage",
  milestoneWeight: "50",
};

export const goalInputClass =
  "mt-2 w-full min-w-0 rounded-xl border border-primary/20 bg-transparent px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/10";

export const goalLabelClass =
  "block min-w-0 text-sm font-medium";

const measurementDescriptions: Record<
  GoalMeasurementType,
  string
> = {
  completion:
    "Track a goal as either completed or incomplete.",
  numerical:
    "Measure progress using a specific quantity or numerical target.",
  percentage:
    "Manually track progress from 0% to 100%.",
  milestone:
    "Break your goal into smaller achievements and track their completion.",
  qualitative:
    "Evaluate progress through personal assessments on a scale of 1 to 5.",
  hybrid:
    "Combine milestone completion with numerical or percentage progress.",
};

interface GoalMeasurementFieldsProps {
  value: GoalMeasurementDraft;
  onChange: (value: GoalMeasurementDraft) => void;
}

export default function GoalMeasurementFields({
  value,
  onChange,
}: GoalMeasurementFieldsProps) {
  function update<K extends keyof GoalMeasurementDraft>(
    key: K,
    nextValue: GoalMeasurementDraft[K],
  ) {
    onChange({
      ...value,
      [key]: nextValue,
    });
  }

  const showNumerical =
    value.type === "numerical" ||
    (
      value.type === "hybrid" &&
      value.secondaryType === "numerical"
    );

  const showPercentage =
    value.type === "percentage" ||
    (
      value.type === "hybrid" &&
      value.secondaryType === "percentage"
    );

  function numberField(
    key: "baseline" | "target" | "minimum" | "maximum",
    label: string,
  ) {
    return (
      <label className={goalLabelClass}>
        {label}

        <input
          type="number"
          step="any"
          required
          value={value[key]}
          onChange={(event) =>
            update(key, event.target.value)
          }
          className={goalInputClass}
        />
      </label>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(
          Object.keys(goalMeasurementLabels) as GoalMeasurementType[]
        ).map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={value.type === type}
            onClick={() => update("type", type)}
            className={`rounded-xl border p-4 text-left transition-colors ${
              value.type === type
                ? "border-primary bg-primary/10"
                : "border-primary/15 hover:bg-primary/5"
            }`}
          >
            <span className="block text-sm font-semibold">
              {goalMeasurementLabels[type]}
            </span>

            <span className="mt-2 block text-xs leading-relaxed text-muted">
              {measurementDescriptions[type]}
            </span>
          </button>
        ))}
      </div>

      {value.type === "hybrid" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={goalLabelClass}>
            Secondary measurement

            <select
              value={value.secondaryType}
              onChange={(event) =>
                update(
                  "secondaryType",
                  event.target.value as "numerical" | "percentage",
                )
              }
              className={goalInputClass}
            >
              <option value="percentage">Percentage</option>
              <option value="numerical">Numerical</option>
            </select>
          </label>

          <label className={goalLabelClass}>
            Milestone contribution (%)

            <input
              type="number"
              min="1"
              max="99"
              step="1"
              required
              value={value.milestoneWeight}
              onChange={(event) =>
                update("milestoneWeight", event.target.value)
              }
              className={goalInputClass}
            />

            <span className="mt-2 block text-xs text-muted">
              The remaining percentage comes from your secondary measurement.
            </span>
          </label>
        </div>
      )}

      {showNumerical && (
        <div className="space-y-4 rounded-xl border border-primary/10 p-4">
          <label className={goalLabelClass}>
            Measurement method

            <select
              value={
                value.type === "hybrid" &&
                value.mode === "maintain_range"
                  ? "increase"
                  : value.mode
              }
              onChange={(event) =>
                update(
                  "mode",
                  event.target.value as GoalMeasurementDraft["mode"],
                )
              }
              className={goalInputClass}
            >
              <option value="increase">Increase toward a target</option>
              <option value="decrease">Decrease toward a target</option>
              <option value="accumulate">Accumulate contributions</option>

              {value.type !== "hybrid" && (
                <option value="maintain_range">
                  Maintain a healthy range
                </option>
              )}
            </select>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={goalLabelClass}>
              Unit of measurement

              <input
                required
                value={value.unit}
                onChange={(event) =>
                  update("unit", event.target.value)
                }
                placeholder="e.g. books, euros, kilometers"
                className={goalInputClass}
              />
            </label>

            <label className={goalLabelClass}>
              Decimal places

              <select
                value={value.decimalPlaces}
                onChange={(event) =>
                  update("decimalPlaces", event.target.value)
                }
                className={goalInputClass}
              >
                <option value="0">Whole numbers</option>
                <option value="1">1 decimal place</option>
                <option value="2">2 decimal places</option>
              </select>
            </label>
          </div>

          {value.mode === "maintain_range" &&
          value.type !== "hybrid" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {numberField("minimum", "Minimum value")}
                {numberField("maximum", "Maximum value")}
              </div>

              <label className={goalLabelClass}>
                Assessment frequency

                <select
                  value={value.assessmentFrequency}
                  onChange={(event) =>
                    update(
                      "assessmentFrequency",
                      event.target.value as GoalMeasurementDraft["assessmentFrequency"],
                    )
                  }
                  className={goalInputClass}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
            </>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {numberField("baseline", "Starting value")}
              {numberField("target", "Target value")}
            </div>
          )}
        </div>
      )}

      {showPercentage && (
        <label className={goalLabelClass}>
          Starting percentage

          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            required
            value={value.startingPercentage}
            onChange={(event) =>
              update("startingPercentage", event.target.value)
            }
            className={goalInputClass}
          />
        </label>
      )}

      {value.type === "qualitative" && (
        <div className="space-y-4">
          <label className={goalLabelClass}>
            Assessment question

            <input
              value={value.assessmentPrompt}
              onChange={(event) =>
                update("assessmentPrompt", event.target.value)
              }
              placeholder="How confident do I feel today?"
              className={goalInputClass}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["initialAssessment", "Starting assessment"],
                ["targetAssessment", "Target assessment"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className={goalLabelClass}>
                {label}

                <select
                  value={value[key]}
                  onChange={(event) =>
                    update(key, event.target.value)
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
            ))}
          </div>
        </div>
      )}

      {(value.type === "milestone" ||
        value.type === "hybrid") && (
        <div className="rounded-xl border border-primary/15 bg-primary/5 p-4 text-sm leading-relaxed text-muted">
          Milestones will contribute equally toward the
          milestone portion of your progress. You can add
          individual milestones after creating your goal.
        </div>
      )}
    </div>
  );
}
