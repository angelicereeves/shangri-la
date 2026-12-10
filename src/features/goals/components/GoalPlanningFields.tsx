"use client";

import type {
  GoalPlanningType,
} from "@/types/goals";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

export interface GoalPlanningDraft {
  type: GoalPlanningType;
  plannedStartDate: string;
  targetDate: string;
  periodStartDate: string;
  periodEndDate: string;
  weekStartsOn: string;
  linearPacingEnabled: boolean;
}

export const initialPlanningDraft: GoalPlanningDraft = {
  type: "open_ended",
  plannedStartDate: "",
  targetDate: "",
  periodStartDate: "",
  periodEndDate: "",
  weekStartsOn: "1",
  linearPacingEnabled: false,
};

const planningOptions: {
  value: GoalPlanningType;
  label: string;
}[] = [
  { value: "open_ended", label: "Open-ended" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "annual", label: "Annual" },
  { value: "multi_year", label: "Multi-year" },
  { value: "custom", label: "Custom period" },
];

interface GoalPlanningFieldsProps {
  value: GoalPlanningDraft;
  onChange: (value: GoalPlanningDraft) => void;
}

export default function GoalPlanningFields({
  value,
  onChange,
}: GoalPlanningFieldsProps) {
  function update<K extends keyof GoalPlanningDraft>(
    key: K,
    nextValue: GoalPlanningDraft[K],
  ) {
    onChange({
      ...value,
      [key]: nextValue,
    });
  }

  return (
    <div className="space-y-4">
      <label className={goalLabelClass}>
        Planning period

        <select
          value={value.type}
          onChange={(event) =>
            update(
              "type",
              event.target.value as GoalPlanningType,
            )
          }
          className={goalInputClass}
        >
          {planningOptions.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {value.type !== "open_ended" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={goalLabelClass}>
            Period start

            <input
              type="date"
              required
              value={value.periodStartDate}
              onChange={(event) =>
                update("periodStartDate", event.target.value)
              }
              className={goalInputClass}
            />
          </label>

          <label className={goalLabelClass}>
            Period end

            <input
              type="date"
              required
              min={value.periodStartDate || undefined}
              value={value.periodEndDate}
              onChange={(event) =>
                update("periodEndDate", event.target.value)
              }
              className={goalInputClass}
            />
          </label>
        </div>
      )}

      {value.type === "weekly" && (
        <label className={goalLabelClass}>
          Week starts on

          <select
            value={value.weekStartsOn}
            onChange={(event) =>
              update("weekStartsOn", event.target.value)
            }
            className={goalInputClass}
          >
            <option value="1">Monday</option>
            <option value="0">Sunday</option>
          </select>
        </label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={goalLabelClass}>
          Planned start date

          <input
            type="date"
            value={value.plannedStartDate}
            onChange={(event) =>
              update("plannedStartDate", event.target.value)
            }
            className={goalInputClass}
          />
        </label>

        <label className={goalLabelClass}>
          Target date

          <input
            type="date"
            min={value.plannedStartDate || undefined}
            value={value.targetDate}
            onChange={(event) =>
              update("targetDate", event.target.value)
            }
            className={goalInputClass}
          />
        </label>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-primary/15 p-4">
        <input
          type="checkbox"
          checked={value.linearPacingEnabled}
          onChange={(event) =>
            update(
              "linearPacingEnabled",
              event.target.checked,
            )
          }
          className="mt-1 h-4 w-4 accent-primary"
        />

        <span>
          <span className="block text-sm font-medium">
            Enable progress pacing
          </span>

          <span className="mt-1 block text-xs leading-relaxed text-muted">
            Compare your actual progress with your expected
            progress toward a target date.
          </span>
        </span>
      </label>
    </div>
  );
}

export function buildGoalPlanning(
  draft: GoalPlanningDraft,
): unknown {
  return {
    type: draft.type,
    linearPacingEnabled: draft.linearPacingEnabled,

    ...(draft.plannedStartDate
      ? { plannedStartDate: draft.plannedStartDate }
      : {}),

    ...(draft.targetDate
      ? { targetDate: draft.targetDate }
      : {}),

    ...(draft.type !== "open_ended"
      ? {
          periodStartDate: draft.periodStartDate,
          periodEndDate: draft.periodEndDate,
        }
      : {}),

    ...(draft.type === "weekly"
      ? { weekStartsOn: Number(draft.weekStartsOn) }
      : {}),
  };
}
