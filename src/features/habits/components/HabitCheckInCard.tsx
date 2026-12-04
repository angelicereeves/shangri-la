"use client";

import { useId, useState } from "react";

import {
  Check,
  CheckCircle2,
  Circle,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  NotebookPen,
} from "lucide-react";

import { getScheduleColor } from "@/config/scheduleColors";

import { HABIT_LIMITS } from "@/config/habits";

import {
  validateHabitRecordValue,
} from "@/lib/validation/habits";

import type {
  HabitTodayItem,
} from "../hooks/useHabitDailyProgress";

import HabitVisual from "./HabitVisual";
import HabitWeeklyProgress from "./HabitWeeklyProgress";

interface HabitCheckInCardProps {
  item: HabitTodayItem;

  disabled?: boolean;

  saving?: boolean;

  onSave: (
    item: HabitTodayItem,
    value: number,
    notes?: string
  ) => Promise<boolean>;

  onUndo: (
    item: HabitTodayItem
  ) => Promise<boolean>;

  onToggle: (
    item: HabitTodayItem
  ) => Promise<boolean>;
}

export default function HabitCheckInCard({
  item,
  disabled = false,
  saving = false,
  onSave,
  onUndo,
  onToggle,
}: HabitCheckInCardProps) {
  const { revision, progress, weeklyProgress } = item;

  const inputId = useId();
  const notesId = useId();

  const palette = getScheduleColor(revision.color);

  const tracking = revision.tracking;

  const record = progress.record;

  const completed =
    progress.status === "completed";

  const booleanHabit =
    tracking.type === "boolean";

  const weeklyTotal =
    revision.recurrence.type === "weekly-total";

  const [value, setValue] = useState(
    record === null
      ? ""
      : String(record.value)
  );

  const [notes, setNotes] = useState(
    record?.notes ?? ""
  );

  const [showNotes, setShowNotes] = useState(
    Boolean(record?.notes)
  );

  const [localError, setLocalError] =
    useState<string | null>(null);

  const unavailable = disabled || saving;

  const unit =
    tracking.type === "duration"
      ? "minutes"
      : tracking.type === "quantity" ||
          tracking.type === "limit"
        ? tracking.unit
        : "";

  const targetLabel =
    tracking.type === "boolean"
      ? "Complete once"
      : tracking.type === "limit"
        ? `Limit: ${tracking.target} ${unit}`
        : `Target: ${tracking.target} ${unit}`;

  const recurrenceLabel =
    revision.recurrence.type === "weekly-frequency"
      ? `${revision.recurrence.targetDays} days per week`
      : revision.recurrence.type === "weekly-total"
        ? "Weekly target"
        : revision.recurrence.type === "selected-days"
          ? "Selected days"
          : "Daily";

  const statusLabel = completed
    ? "Completed"
    : record !== null
      ? weeklyTotal
        ? "Logged today"
        : "In progress"
      : "Not recorded";

  const percentage =
    progress.progressPercentage ?? 0;

  const notesChanged =
    notes !== (record?.notes ?? "");

  const valueChanged =
    record === null ||
    value.trim() === "" ||
    Number(value) !== record.value;

  async function handleSave() {
    if (unavailable) {
      return;
    }

    setLocalError(null);

    try {
      if (!booleanHabit && value.trim() === "") {
        throw new Error(
          "Enter a value before saving."
        );
      }

      const numericValue = booleanHabit
        ? record?.value ?? 1
        : Number(value);

      const validatedValue =
        validateHabitRecordValue(
          numericValue,
          tracking
        );

      if (notes.length > HABIT_LIMITS.NOTES_LENGTH) {
        throw new Error("Your notes are too long.");
      }

      await onSave(
        item,
        validatedValue,
        notes
      );
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : "Unable to save this check-in."
      );
    }
  }

  async function handleToggle() {
    if (unavailable) {
      return;
    }

    setLocalError(null);

    if (!completed && notesChanged) {
      await onSave(item, 1, notes);
      return;
    }

    await onToggle(item);
  }

  async function handleUndo() {
    if (unavailable || !record) {
      return;
    }

    setLocalError(null);

    await onUndo(item);
  }

  function adjustValue(amount: number) {
    const current = Number(value);

    const safeValue = Number.isFinite(current)
      ? current
      : 0;

    const next = Math.min(
      HABIT_LIMITS.MAX_RECORD_VALUE,
      Math.max(0, safeValue + amount)
    );

    setValue(
      String(Number(next.toFixed(6)))
    );

    setLocalError(null);
  }

  return (
    <article
      className="min-w-0 overflow-hidden rounded-2xl border bg-current/2.5"
      style={{
        borderColor: completed
          ? `${palette.hex}60`
          : `${palette.hex}25`,
      }}
    >
      <div
        className="h-1"
        style={{
          backgroundColor: palette.hex,
          opacity: completed ? 1 : 0.65,
        }}
      />

      <div className="space-y-4 p-4 sm:p-5">
        {/* Habit heading */}

        <div className="flex items-start gap-3">
          <HabitVisual
            color={revision.color}
            icon={revision.icon}
          />

          <div className="min-w-0 flex-1">
            <h3 className="wrap-break-word text-lg font-semibold leading-tight">
              {revision.name}
            </h3>

            <p className="mt-1 text-xs opacity-60">
              {recurrenceLabel}
            </p>
          </div>

          <span
            className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
            style={{
              color: completed
                ? palette.hex
                : undefined,
              backgroundColor: completed
                ? `${palette.hex}18`
                : undefined,
            }}
          >
            {completed ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Circle className="h-3.5 w-3.5 opacity-50" />
            )}

            <span className="hidden sm:inline">
              {statusLabel}
            </span>
          </span>
        </div>

        {revision.description && (
          <p className="wrap-break-word text-sm leading-relaxed opacity-70">
            {revision.description}
          </p>
        )}

        {/* Daily tracking target */}

        {!weeklyTotal && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="opacity-65">
              {targetLabel}
            </span>

            {!booleanHabit && record !== null && (
              <span className="font-medium tabular-nums">
                {record.value} {unit}
              </span>
            )}
          </div>
        )}

        {/* Numerical daily progress */}

        {!booleanHabit &&
          !weeklyTotal &&
          tracking.type !== "limit" && (
            <div
              role="progressbar"
              aria-label={`${revision.name} daily progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percentage}
              className="h-2 overflow-hidden rounded-full bg-current/10"
            >
              <div
                className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                style={{
                  width: `${percentage}%`,
                  backgroundColor: palette.hex,
                }}
              />
            </div>
          )}

        {/* Weekly progress */}

        {weeklyProgress && (
          <HabitWeeklyProgress
            revision={revision}
            progress={weeklyProgress}
          />
        )}

        {/* Boolean check-in */}

        {booleanHabit ? (
          <button
            type="button"
            disabled={unavailable}
            aria-pressed={completed}
            onClick={() => void handleToggle()}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              backgroundColor: completed
                ? `${palette.hex}15`
                : palette.hex,
              borderColor: `${palette.hex}50`,
              color: completed
                ? palette.hex
                : "#ffffff",
            }}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : completed ? (
              <RotateCcw className="h-4 w-4" />
            ) : (
              <Check className="h-4 w-4" />
            )}

            {saving
              ? "Saving..."
              : completed
                ? "Undo completion"
                : "Mark complete"}
          </button>
        ) : (
          <div className="space-y-3">
            <label
              htmlFor={inputId}
              className="block text-sm font-medium"
            >
              {tracking.type === "limit"
                ? `Today's actual amount (${unit})`
                : `Today's total (${unit})`}
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Decrease value"
                disabled={unavailable}
                onClick={() => adjustValue(-1)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-current/15 transition-colors hover:bg-current/5 disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>

              <input
                id={inputId}
                type="number"
                inputMode="decimal"
                min={0}
                max={HABIT_LIMITS.MAX_RECORD_VALUE}
                step="any"
                value={value}
                disabled={unavailable}
                placeholder="0"
                onChange={(event) => {
                  setValue(event.target.value);
                  setLocalError(null);
                }}
                className="h-11 min-w-0 flex-1 rounded-xl border border-current/15 bg-transparent px-3 text-center font-semibold tabular-nums outline-none focus:border-current/40 disabled:opacity-50"
              />

              <button
                type="button"
                aria-label="Increase value"
                disabled={unavailable}
                onClick={() => adjustValue(1)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-current/15 transition-colors hover:bg-current/5 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {tracking.type === "limit" &&
              record === null && (
                <p className="text-xs leading-relaxed opacity-60">
                  Enter and save zero if you haven&apos;t
                  consumed any today. An empty check-in
                  does not count as zero.
                </p>
              )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={
                  unavailable ||
                  (!valueChanged && !notesChanged)
                }
                onClick={() => void handleSave()}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  backgroundColor: palette.hex,
                }}
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Check className="h-4 w-4" />
                )}

                {saving
                  ? "Saving..."
                  : record
                    ? "Update check-in"
                    : "Save check-in"}
              </button>

              {record && (
                <button
                  type="button"
                  disabled={unavailable}
                  aria-label="Undo check-in"
                  title="Undo check-in"
                  onClick={() => void handleUndo()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-current/15 transition-colors hover:bg-current/5 disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Optional check-in notes */}

        <div className="border-t border-current/10 pt-3">
          <button
            type="button"
            aria-expanded={showNotes}
            aria-controls={notesId}
            disabled={unavailable}
            onClick={() =>
              setShowNotes((previous) => !previous)
            }
            className="flex items-center gap-2 text-xs font-medium opacity-65 transition-opacity hover:opacity-100 disabled:opacity-40"
          >
            <NotebookPen className="h-4 w-4" />

            {showNotes
              ? "Hide notes"
              : record?.notes
                ? "View notes"
                : "Add a note"}
          </button>

          {showNotes && (
            <div className="mt-3 space-y-2">
              <textarea
                id={notesId}
                aria-label={`Notes for ${revision.name}`}
                value={notes}
                disabled={unavailable}
                maxLength={HABIT_LIMITS.NOTES_LENGTH}
                rows={3}
                placeholder="How did it go today?"
                onChange={(event) =>
                  setNotes(event.target.value)
                }
                className="w-full resize-y rounded-xl border border-current/15 bg-transparent p-3 text-sm outline-none placeholder:opacity-40 focus:border-current/40"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs tabular-nums opacity-50">
                  {notes.length}/
                  {HABIT_LIMITS.NOTES_LENGTH}
                </span>

                {record && notesChanged ? (
                  <button
                    type="button"
                    disabled={unavailable}
                    onClick={() => void handleSave()}
                    className="rounded-lg border border-current/15 px-3 py-1.5 text-xs font-medium hover:bg-current/5 disabled:opacity-40"
                  >
                    Save changes
                  </button>
                ) : (
                  !record && (
                    <span className="text-xs opacity-50">
                      Saved with your check-in
                    </span>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        {localError && (
          <p
            role="alert"
            className="rounded-xl bg-red-500/10 p-3 text-sm text-red-500"
          >
            {localError}
          </p>
        )}
      </div>
    </article>
  );
}