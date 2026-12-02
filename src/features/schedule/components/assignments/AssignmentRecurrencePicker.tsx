"use client";

import type {
  AssignmentDraft,
} from "@/features/schedule/hooks/useAssignmentDraft";

import type {
  ScheduleRecurrenceType,
} from "@/types/schedule";

import type {
  DateKey,
} from "@/types/common";

import type {
  ScheduleAssignmentEditingPolicy,
} from "@/types/scheduleAssignmentEditing";

import AssignmentDayPicker from "./AssignmentDayPicker";

/* =========================================================
   Component props
========================================================= */

interface Props {
  draft: AssignmentDraft;

  today: DateKey;

  onChange: <
    K extends keyof AssignmentDraft
  >(
    key: K,
    value: AssignmentDraft[K]
  ) => void;

  disabled?: boolean;

  editingPolicy?:
    ScheduleAssignmentEditingPolicy | null;
}

/* =========================================================
   Recurrence options
========================================================= */

const options: {
  value: ScheduleRecurrenceType;

  label: string;

  description: string;
}[] = [
  {
    value: "weekly",

    label: "Selected weekdays",

    description:
      "Repeat on the days you choose.",
  },

  {
    value: "daily",

    label: "Every day",

    description:
      "Use the same routine each day.",
  },

  {
    value: "date-range",

    label: "Date range",

    description:
      "Use this routine for a limited period.",
  },
];

/* =========================================================
   Assignment recurrence picker
========================================================= */

export default function AssignmentRecurrencePicker({
  draft,
  today,
  onChange,
  disabled = false,
  editingPolicy = null,
}: Props) {
  const editing =
    editingPolicy !== null;

  const splitting =
    editingPolicy?.mode === "split";

  const minimumDate =
    editingPolicy?.minimumEffectiveDate ??
    today;

  const maximumDate =
    editingPolicy?.maximumEffectiveDate;

  const unavailable =
    editing &&
    !editingPolicy.canEdit;

  const startDateLabel =
    splitting
      ? "Changes take effect"
      : "Start date";

  return (
    <fieldset
      disabled={
        disabled || unavailable
      }
      className="space-y-5 rounded-2xl border border-border bg-surface p-5"
    >
      <legend className="sr-only">
        Recurrence
      </legend>

      {/* =================================================
          Heading
      ================================================= */}

      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-foreground">
          When should this routine repeat?
        </h3>

        {splitting && (
          <p className="text-sm text-muted">
            Configure the recurrence that will
            apply from your selected effective date.
          </p>
        )}
      </div>

      {/* =================================================
          Recurrence options
      ================================================= */}

      <div className="grid gap-3 sm:grid-cols-3">
        {options.map((option) => {
          const selected =
            draft.type === option.value;

          return (
            <button
              type="button"
              key={option.value}
              aria-pressed={selected}
              onClick={() =>
                onChange(
                  "type",
                  option.value
                )
              }
              className={[
                "rounded-xl border p-4 text-left",
                "transition-colors",
                "disabled:cursor-not-allowed",
                "disabled:opacity-60",

                selected
                  ? "border-primary bg-primary/10"
                  : "border-border bg-surface-secondary",
              ].join(" ")}
            >
              <span className="block text-sm font-semibold text-foreground">
                {option.label}
              </span>

              <span className="mt-1 block text-xs text-muted">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>

      {/* =================================================
          Weekday selection
      ================================================= */}

      {draft.type === "weekly" && (
        <AssignmentDayPicker
          value={draft.daysOfWeek}
          onChange={(days) =>
            onChange(
              "daysOfWeek",
              days
            )
          }
          disabled={
            disabled || unavailable
          }
        />
      )}

      {/* =================================================
          Recurrence dates
      ================================================= */}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2">
          <span className="field-label">
            {startDateLabel}
          </span>

          <input
            className="input-field"
            type="date"
            min={minimumDate}
            max={maximumDate}
            value={draft.startDate}
            onChange={(event) =>
              onChange(
                "startDate",
                event.target.value as DateKey
              )
            }
            required
          />

          {splitting && (
            <span className="block text-xs text-muted">
              Earliest available date:{" "}
              {minimumDate}
            </span>
          )}

          {maximumDate && (
            <span className="block text-xs text-muted">
              Latest effective date:{" "}
              {maximumDate}
            </span>
          )}
        </label>

        <label className="space-y-2">
          <span className="field-label">
            End date{" "}
            {draft.type !== "date-range" &&
              "(optional)"}
          </span>

          <input
            className="input-field"
            type="date"
            min={
              draft.startDate ||
              minimumDate
            }
            value={draft.endDate}
            onChange={(event) =>
              onChange(
                "endDate",
                event.target.value
              )
            }
            required={
              draft.type === "date-range"
            }
          />

          {draft.endDate &&
            draft.type !== "date-range" && (
              <button
                type="button"
                className="button-ghost text-xs"
                onClick={() =>
                  onChange(
                    "endDate",
                    ""
                  )
                }
              >
                Remove end date
              </button>
            )}
        </label>
      </div>

      {/* =================================================
          Editing information
      ================================================= */}

      <p className="text-xs text-muted">
        {splitting
          ? "Your original recurrence remains in place until the day before your changes take effect. Existing recorded days retain their saved routines."
          : "Dates are inclusive. Existing recorded days retain their saved routines."}
      </p>

      {unavailable && (
        <p
          role="alert"
          className="text-sm text-warning"
        >
          {editingPolicy.reason ??
            "This assignment cannot be edited."}
        </p>
      )}
    </fieldset>
  );
}