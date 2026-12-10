"use client";

import { useState } from "react";

import type {
  Goal,
  GoalMilestone,
  MilestoneWeightingMode,
} from "@/types/goals";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

export interface MilestoneWeightingSubmission {
  weightingMode: MilestoneWeightingMode;
  weights: {
    milestoneId: string;
    weight: number;
  }[];
}

interface GoalMilestoneWeightingEditorProps {
  goal: Goal;
  currentGoal: Goal;
  milestones: readonly GoalMilestone[];
  saving: boolean;
  canSave: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (
    input: MilestoneWeightingSubmission,
  ) => Promise<boolean>;
}

export function getMilestoneWeightingMode(
  goal: Goal,
): MilestoneWeightingMode | null {
  if (goal.measurement.type === "milestone") {
    return goal.measurement.weightingMode;
  }

  if (goal.measurement.type === "hybrid") {
    return goal.measurement.milestoneComponent.weightingMode;
  }

  return null;
}

export function isWeightingApplicable(
  milestone: GoalMilestone,
): boolean {
  return (
    milestone.archivedAt === undefined &&
    milestone.status !== "skipped" &&
    milestone.status !== "cancelled"
  );
}

function formatPercentage(weight: number): string {
  return (weight / 100).toFixed(2);
}

function parsePercentage(value: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(
    value.trim(),
  );

  if (!match) return null;

  const whole = Number(match[1]);

  const fraction = Number(
    (match[2] ?? "").padEnd(2, "0"),
  );

  const weight = whole * 100 + fraction;

  if (
    !Number.isSafeInteger(weight) ||
    weight <= 0 ||
    weight > 10000
  ) {
    return null;
  }

  return weight;
}

function distributeEqually(
  milestones: readonly GoalMilestone[],
): Record<string, string> {
  if (milestones.length === 0) return {};

  const ordered = [...milestones].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  const base = Math.floor(10000 / ordered.length);
  const remainder = 10000 % ordered.length;

  return Object.fromEntries(
    ordered.map((milestone, index) => [
      milestone.id,
      formatPercentage(
        base + (index < remainder ? 1 : 0),
      ),
    ]),
  );
}

function createInitialWeights(
  goal: Goal,
  milestones: readonly GoalMilestone[],
): Record<string, string> {
  const mode = getMilestoneWeightingMode(goal);

  if (mode === "custom") {
    return Object.fromEntries(
      milestones.map((milestone) => [
        milestone.id,
        milestone.weight === undefined
          ? ""
          : formatPercentage(milestone.weight),
      ]),
    );
  }

  return distributeEqually(milestones);
}

export default function GoalMilestoneWeightingEditor({
  goal,
  currentGoal,
  milestones,
  saving,
  canSave,
  error,
  onCancel,
  onSave,
}: GoalMilestoneWeightingEditorProps) {
  const applicable = milestones
    .filter(isWeightingApplicable)
    .sort(
      (left, right) =>
        left.order - right.order ||
        left.id.localeCompare(right.id),
    );

  const [mode, setMode] =
    useState<MilestoneWeightingMode>(
      getMilestoneWeightingMode(goal) ?? "equal",
    );

  const [draft, setDraft] = useState(() =>
    createInitialWeights(goal, applicable),
  );

  const stale =
    currentGoal.id !== goal.id ||
    currentGoal.userId !== goal.userId ||
    currentGoal.version !== goal.version;

  const parsed = applicable.map((milestone) => ({
    milestoneId: milestone.id,
    weight: parsePercentage(draft[milestone.id] ?? ""),
  }));

  const total = parsed.reduce(
    (sum, item) => sum + (item.weight ?? 0),
    0,
  );

  const allValid = parsed.every(
    (item) => item.weight !== null,
  );

  const allocationValid =
    applicable.length === 0 ||
    (allValid && total === 10000);

  const valid =
    mode === "equal" || allocationValid;

  const disabled = saving || stale || !canSave;

  async function save() {
    if (disabled || !valid) return;

    const weights =
      mode === "equal"
        ? []
        : parsed.flatMap((item) =>
            item.weight === null
              ? []
              : [{
                  milestoneId: item.milestoneId,
                  weight: item.weight,
                }],
          );

    await onSave({
      weightingMode: mode,
      weights,
    });
  }

  return (
    <section className="space-y-5 rounded-2xl border border-primary/20 p-4 sm:p-5">
      <div>
        <h3 className="text-lg font-semibold">
          Milestone weighting
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          Choose how individual milestones contribute to
          calculated progress.
        </p>

        {goal.measurement.type === "hybrid" && (
          <p className="mt-2 text-xs text-muted">
            These percentages apply within the milestone
            component, not to the entire hybrid goal.
          </p>
        )}
      </div>

      <fieldset disabled={disabled} className="space-y-4">
        <legend className="mb-3 text-sm font-medium">
          Weighting method
        </legend>

        <div className="grid gap-3 sm:grid-cols-2">
          {(["equal", "custom"] as const).map((option) => (
            <label
              key={option}
              className={
                "flex cursor-pointer items-start gap-3 rounded-xl border p-4 " +
                (mode === option
                  ? "border-primary bg-primary/10"
                  : "border-primary/15")
              }
            >
              <input
                type="radio"
                name="milestone-weighting-mode"
                checked={mode === option}
                onChange={() => setMode(option)}
                className="mt-1 accent-primary"
              />

              <span>
                <span className="block text-sm font-semibold">
                  {option === "equal"
                    ? "Equal weighting"
                    : "Custom weighting"}
                </span>

                <span className="mt-1 block text-xs text-muted">
                  {option === "equal"
                    ? "Every applicable milestone contributes equally."
                    : "Assign a specific percentage to each milestone."}
                </span>
              </span>
            </label>
          ))}
        </div>

        {applicable.length === 0 ? (
          <p className="rounded-xl bg-primary/5 p-4 text-sm text-muted">
            There are no applicable milestones to allocate.
          </p>
        ) : mode === "equal" ? (
          <div className="rounded-xl bg-primary/5 p-4">
            <p className="text-sm font-medium">
              {(100 / applicable.length).toFixed(2)}%
              {" per milestone"}
            </p>

            <p className="mt-1 text-xs text-muted">
              Displayed percentages are rounded. Progress
              calculations use equal contributions.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-semibold">
                Individual allocations
              </h4>

              <button
                type="button"
                onClick={() =>
                  setDraft(distributeEqually(applicable))
                }
                className="rounded-xl border border-primary/20 px-3 py-2 text-sm font-medium text-primary"
              >
                Distribute equally
              </button>
            </div>

            {applicable.map((milestone) => (
              <label
                key={milestone.id}
                className="grid items-center gap-2 rounded-xl border border-primary/10 p-3 sm:grid-cols-[minmax(0,1fr)_120px]"
              >
                <span className={goalLabelClass}>
                  {milestone.title}
                </span>

                <span className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft[milestone.id] ?? ""}
                    aria-label={milestone.title + " weight percentage"}
                    aria-invalid={
                      parsePercentage(
                        draft[milestone.id] ?? "",
                      ) === null
                    }
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        [milestone.id]: event.target.value,
                      }))
                    }
                    className={goalInputClass}
                  />
                  <span className="text-sm text-muted">%</span>
                </span>
              </label>
            ))}

            <div
              aria-live="polite"
              className="space-y-3 rounded-xl bg-primary/5 p-4"
            >
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span>Allocated</span>

                <span className="font-semibold">
                  {formatPercentage(total)}% / 100%
                </span>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-primary/10">
                <div
                  className={
                    "h-full rounded-full transition-all " +
                    (total > 10000
                      ? "bg-danger"
                      : "bg-primary")
                  }
                  style={{
                    width:
                      Math.min(total / 100, 100) + "%",
                  }}
                />
              </div>

              <p className="text-xs text-muted">
                {total > 10000
                  ? formatPercentage(total - 10000) +
                    "% over allocation"
                  : formatPercentage(10000 - total) +
                    "% remaining"}
              </p>

              {!allocationValid && (
                <p className="text-xs text-danger">
                  Every weight must be positive, use no more
                  than two decimal places, and the total
                  must equal exactly 100%.
                </p>
              )}
            </div>
          </div>
        )}
      </fieldset>

      <div className="rounded-xl bg-primary/5 p-4 text-xs leading-relaxed text-muted">
        Archived, skipped and cancelled milestones are
        excluded from allocation. Changing weights may
        change current calculated progress while preserving
        historical revisions.
      </div>

      {stale && (
        <p role="alert" className="text-sm text-danger">
          This goal has changed since the editor was opened.
          Cancel and reopen the editor to use the latest
          configuration.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="rounded-xl border border-primary/20 px-4 py-2 text-sm disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={disabled || !valid}
          onClick={() => void save()}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save weighting"}
        </button>
      </div>
    </section>
  );
}
