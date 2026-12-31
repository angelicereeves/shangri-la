"use client";

import { useId } from "react";

import {
  Check,
  Clock,
} from "lucide-react";

import {
  ACTIVITY_TIMING_MODES,
} from "@/features/schedule/utils/activityAppearance";

import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import {
  validateTimingFormDraft,
  type ScheduleTimingFormDraft,
} from "../../client/collaboration/scheduleTimingForm";

interface Props {
  draft: ScheduleTimingFormDraft;
  disabled?: boolean;
  onChange: (draft: ScheduleTimingFormDraft) => void;
}

const inputClassName =
  "box-border w-full min-w-0 max-w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60";

export default function SharedScheduleTimingFields({
  draft,
  disabled = false,
  onChange,
}: Props) {
  const id = useId();

  const validation =
    validateTimingFormDraft(draft);

  function update<K extends keyof ScheduleTimingFormDraft>(
    field: K,
    value: ScheduleTimingFormDraft[K],
  ) {
    if (disabled) return;

    onChange({
      ...draft,
      [field]: value,
    });
  }

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-4"
    >
      <legend className="mb-3 text-sm font-medium text-foreground">
        Timing type
      </legend>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {Object.entries(ACTIVITY_TIMING_MODES).map(
          ([mode, definition]) => {
            const Icon = definition.icon;
            const selected = draft.mode === mode;

            return (
              <label
                key={mode}
                className={`relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-primary ${
                  selected
                    ? "border-primary bg-primary/5"
                    : "border-border bg-background hover:border-primary/40"
                } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <input
                  type="radio"
                  name={`${id}-mode`}
                  value={mode}
                  checked={selected}
                  onChange={() =>
                    update(
                      "mode",
                      mode as ScheduleTimingFormDraft["mode"],
                    )
                  }
                  className="sr-only"
                />

                <Icon
                  size={18}
                  className={
                    selected
                      ? "text-primary"
                      : "text-muted"
                  }
                  aria-hidden="true"
                />

                <span className="text-sm font-semibold text-foreground">
                  {definition.label}
                </span>

                <span className="text-xs leading-relaxed text-muted">
                  {definition.description}
                </span>

                {selected && (
                  <Check
                    size={15}
                    className="absolute right-3 top-3 text-primary"
                    aria-hidden="true"
                  />
                )}
              </label>
            );
          },
        )}
      </div>

      {draft.mode === "fixed" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <label
                htmlFor={`${id}-start`}
                className="block text-sm font-medium text-foreground"
              >
                Start time
              </label>

              <input
                id={`${id}-start`}
                type="time"
                value={draft.startTime}
                onChange={(event) =>
                  update("startTime", event.target.value)
                }
                required
                className={inputClassName}
              />
            </div>

            <div className="min-w-0 space-y-2">
              <label
                htmlFor={`${id}-end`}
                className="block text-sm font-medium text-foreground"
              >
                End time
              </label>

              <input
                id={`${id}-end`}
                type="time"
                value={draft.endTime}
                onChange={(event) =>
                  update("endTime", event.target.value)
                }
                required
                className={inputClassName}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-3">
            <input
              type="checkbox"
              checked={draft.endsNextDay}
              onChange={(event) =>
                update(
                  "endsNextDay",
                  event.target.checked,
                )
              }
              className="mt-1 size-4 accent-primary"
            />

            <span>
              <span className="block text-sm font-medium text-foreground">
                Ends the following day
              </span>

              <span className="mt-1 block text-xs text-muted">
                For activities that cross midnight.
              </span>
            </span>
          </label>
        </div>
      )}

      {draft.mode === "flexible" && (
        <div className="space-y-2">
          <label
            htmlFor={`${id}-duration`}
            className="block text-sm font-medium text-foreground"
          >
            Planned duration (minutes)
          </label>

          <input
            id={`${id}-duration`}
            type="number"
            min={SCHEDULE_LIMITS.minimumDurationMinutes}
            max={SCHEDULE_LIMITS.maximumDurationMinutes}
            step={1}
            required
            value={draft.durationMinutes}
            onChange={(event) =>
              update(
                "durationMinutes",
                event.target.value,
              )
            }
            className={inputClassName}
          />

          <p className="text-xs text-muted">
            Enter a duration between 1 and 1440 minutes.
          </p>
        </div>
      )}

      {draft.mode === "all-day" && (
        <p className="rounded-xl bg-surface-secondary p-3 text-sm leading-relaxed text-muted">
          This activity belongs to the entire day without
          a specific start time, end time or duration.
        </p>
      )}

      {validation.success &&
        validation.timing.durationMinutes !== undefined && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-primary/5 p-3">
            <span className="flex items-center gap-2 text-sm text-muted">
              <Clock size={16} aria-hidden="true" />
              Planned duration
            </span>

            <span className="text-sm font-semibold text-primary">
              {validation.timing.durationMinutes} min
            </span>
          </div>
        )}

      {!validation.success && (
        <div
          role="alert"
          className="space-y-1 rounded-xl border border-danger/20 bg-danger/5 p-3 text-xs text-danger"
        >
          {Array.from(
            new Set(validation.errors),
          ).map((error) => (
            <p key={error}>{error}</p>
          ))}
        </div>
      )}
    </fieldset>
  );
}
