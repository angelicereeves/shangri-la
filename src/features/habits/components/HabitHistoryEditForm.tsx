"use client";

import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ArrowLeft,
  Pencil,
  Save,
  CalendarDays,
  Clock3,
  Target,
  FileText,
  ShieldCheck,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Circle,
  Minus,
  Plus,
} from "lucide-react";

import { HABIT_LIMITS } from "@/config/habits";

import {
  validateHabitRecordValue,
  saveHabitRecordSchema,
} from "@/lib/validation/habits";

import type {
  HabitTracking,
} from "@/types/habits";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import HabitVisual from "./HabitVisual";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryEditFormProps {
  item: HabitHistoryItem;
  locale?: string;
  onSubmit: (
    value: number,
    notes: string
  ) => Promise<void>;
  onCancel: () => void;
}

/* =========================================================
   Formatting helpers
========================================================= */

function formatDate(
  dateKey: string,
  locale: string
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(
    new Date(`${dateKey}T12:00:00.000Z`)
  );
}

function formatNumber(
  value: number,
  locale: string
): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
  }).format(value);
}

function getTrackingUnit(
  tracking: HabitTracking
): string {
  switch (tracking.type) {
    case "boolean":
      return "";

    case "duration":
      return "minutes";

    case "quantity":
    case "limit":
      return tracking.unit;
  }
}

function getTargetDescription(
  tracking: HabitTracking,
  weeklyTotal: boolean,
  locale: string
): string {
  const period = weeklyTotal
    ? " per week"
    : "";

  switch (tracking.type) {
    case "boolean":
      return "Complete the activity";

    case "quantity":
      return (
        formatNumber(tracking.target, locale) +
        ` ${tracking.unit}${period}`
      );

    case "duration":
      return (
        formatNumber(tracking.target, locale) +
        ` minutes${period}`
      );

    case "limit":
      return (
        "At most " +
        formatNumber(tracking.target, locale) +
        ` ${tracking.unit}${period}`
      );
  }
}

/* =========================================================
   Historical check-in editor
========================================================= */

export default function HabitHistoryEditForm({
  item,
  locale = "en-US",
  onSubmit,
  onCancel,
}: HabitHistoryEditFormProps) {
  const { habit, revision, record } = item;

  const tracking = revision.tracking;

  const isBoolean =
    tracking.type === "boolean";

  const isWeeklyTotal =
    revision.recurrence.type === "weekly-total";

  const unit = getTrackingUnit(tracking);

  /* =======================================================
     Form state
  ======================================================= */

  const [value, setValue] = useState(
    String(record.value)
  );

  const [notes, setNotes] = useState(
    record.notes
  );

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const submissionInProgress =
    useRef(false);

  /* =======================================================
     Derived state
  ======================================================= */

  const parsedValue =
    value.trim() === ""
      ? Number.NaN
      : Number(value);

  const hasChanges =
    parsedValue !== record.value ||
    notes !== record.notes;

  const { canLeave } = useUnsavedDraftProtection({
    dirty: hasChanges,
    saving,
    isSubmissionLocked: () => submissionInProgress.current,
    description:
      "Your changes to this habit check-in have not been saved.",
  });

  async function handleCancel() {
    if (await canLeave()) {
      onCancel();
    }
  }

  const validNumericValue =
    Number.isFinite(parsedValue) &&
    parsedValue >= 0 &&
    parsedValue <= HABIT_LIMITS.MAX_RECORD_VALUE;

  const targetDescription =
    getTargetDescription(
      tracking,
      isWeeklyTotal,
      locale
    );

  /* =======================================================
     Update value
  ======================================================= */

  function handleValueChange(
    nextValue: string
  ) {
    setValue(nextValue);
    setError(null);
  }

  function adjustValue(
    adjustment: number
  ) {
    const currentValue =
      Number.isFinite(parsedValue)
        ? parsedValue
        : 0;

    const nextValue = Math.min(
      HABIT_LIMITS.MAX_RECORD_VALUE,
      Math.max(
        0,
        currentValue + adjustment
      )
    );

    handleValueChange(
      String(nextValue)
    );
  }

  /* =======================================================
     Submit
  ======================================================= */

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      submissionInProgress.current ||
      !hasChanges
    ) {
      return;
    }

    setError(null);

    if (!validNumericValue) {
      setError(
        "Please enter a valid recorded value."
      );

      return;
    }

    let validatedValue: number;
    let validatedNotes: string;

    try {
      validatedValue =
        validateHabitRecordValue(
          parsedValue,
          tracking
        );

      const validatedInput =
        saveHabitRecordSchema.parse({
          habitId: record.habitId,
          dateKey: record.dateKey,
          value: validatedValue,
          notes,
          source: record.source,
        });

      validatedNotes =
        validatedInput.notes;
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Please check your recorded value and notes."
      );

      return;
    }

    submissionInProgress.current = true;
    setSaving(true);

    try {
      await onSubmit(
        validatedValue,
        validatedNotes
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to update this check-in."
      );
    } finally {
      submissionInProgress.current = false;
      setSaving(false);
    }
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <section className="mx-auto w-full max-w-3xl space-y-6">
      {/* Back navigation */}

      <button
        type="button"
        disabled={saving}
        onClick={handleCancel}
        className="inline-flex items-center gap-2 rounded-xl px-2 py-2 text-sm font-medium text-muted transition-colors hover:text-primary disabled:opacity-50"
      >
        <ArrowLeft className="h-4 w-4" />

        Back to history
      </button>

      {/* Page header */}

      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Pencil className="h-6 w-6" />
        </div>

        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Edit check-in
          </h2>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            Correct a recorded value or update
            your notes while preserving the
            original habit configuration.
          </p>
        </div>
      </div>

      {/* Historical habit information */}

      <div className="space-y-5 rounded-3xl border border-primary/10 bg-primary/2.5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <HabitVisual
            color={revision.color}
            icon={revision.icon}
            size="lg"
          />

          <div className="min-w-0 flex-1">
            <h3 className="wrap-break-word text-lg font-semibold">
              {revision.name}
            </h3>

            {habit.name !== revision.name && (
              <p className="mt-1 wrap-break-word text-xs text-muted">
                Now named {habit.name}
              </p>
            )}

            {habit.status !== "active" && (
              <span className="mt-2 inline-flex rounded-full border border-primary/10 bg-primary/5 px-2.5 py-1 text-xs capitalize text-muted">
                Currently {habit.status}
              </span>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {/* Original date */}

          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <CalendarDays className="h-4 w-4" />

              Check-in date
            </div>

            <p className="mt-2 text-sm font-medium">
              {formatDate(
                record.dateKey,
                locale
              )}
            </p>
          </div>

          {/* Original target */}

          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Target className="h-4 w-4" />

              Original target
            </div>

            <p className="mt-2 wrap-break-word text-sm font-medium">
              {targetDescription}
            </p>
          </div>

          {/* Original timezone */}

          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Clock3 className="h-4 w-4" />

              Timezone
            </div>

            <p className="mt-2 wrap-break-word text-sm font-medium">
              {record.timezone}
            </p>
          </div>

          {/* Original source */}

          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <FileText className="h-4 w-4" />

              Check-in source
            </div>

            <p className="mt-2 text-sm font-medium">
              {record.source === "schedule"
                ? "Schedule"
                : "Manual"}
            </p>
          </div>
        </div>
      </div>

      {/* Editing form */}

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <fieldset
          disabled={saving}
          className="min-w-0 space-y-6"
        >
          {/* Recorded value */}

          <div className="space-y-5 rounded-3xl border border-primary/10 bg-primary/2.5 p-5 sm:p-6">
            <div>
              <h3 className="font-semibold">
                Recorded value
              </h3>

              <p className="mt-1 text-sm text-muted">
                Update what you recorded on
                this date.
              </p>
            </div>

            {/* Boolean tracking */}

            {isBoolean ? (
              <div
                role="group"
                aria-label="Completion status"
                className="grid gap-3 sm:grid-cols-2"
              >
                <button
                  type="button"
                  aria-pressed={value === "1"}
                  onClick={() =>
                    handleValueChange("1")
                  }
                  className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                    value === "1"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                      : "border-primary/10 text-muted hover:bg-primary/5"
                  }`}
                >
                  <CheckCircle2 className="h-6 w-6 shrink-0" />

                  <div>
                    <p className="text-sm font-semibold">
                      Completed
                    </p>

                    <p className="mt-1 text-xs">
                      Activity was completed
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={value === "0"}
                  onClick={() =>
                    handleValueChange("0")
                  }
                  className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                    value === "0"
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-primary/10 text-muted hover:bg-primary/5"
                  }`}
                >
                  <Circle className="h-6 w-6 shrink-0" />

                  <div>
                    <p className="text-sm font-semibold">
                      Not completed
                    </p>

                    <p className="mt-1 text-xs">
                      Keep an incomplete check-in
                    </p>
                  </div>
                </button>
              </div>
            ) : (
              /* Numeric tracking */

              <div className="space-y-3">
                <label
                  htmlFor="history-record-value"
                  className="field-label"
                >
                  Recorded {unit}
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      validNumericValue &&
                      parsedValue <= 0
                    }
                    onClick={() =>
                      adjustValue(-1)
                    }
                    aria-label="Decrease recorded value"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/15 text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
                  >
                    <Minus className="h-5 w-5" />
                  </button>

                  <input
                    id="history-record-value"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={
                      HABIT_LIMITS.MAX_RECORD_VALUE
                    }
                    step="any"
                    required
                    value={value}
                    onChange={(event) =>
                      handleValueChange(
                        event.target.value
                      )
                    }
                    className="input-field min-w-0 flex-1 text-center text-lg font-semibold"
                  />

                  <button
                    type="button"
                    disabled={
                      validNumericValue &&
                      parsedValue >=
                        HABIT_LIMITS.MAX_RECORD_VALUE
                    }
                    onClick={() =>
                      adjustValue(1)
                    }
                    aria-label="Increase recorded value"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/15 text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>

                <p className="text-center text-xs text-muted">
                  {unit}
                </p>

                {isWeeklyTotal && (
                  <p className="rounded-xl border border-primary/10 bg-primary/5 p-3 text-xs leading-relaxed text-muted">
                    This value contributes to the
                    historical weekly total. Updating
                    it may change the outcome of
                    that week.
                  </p>
                )}

                {tracking.type === "limit" && (
                  <p className="rounded-xl border border-primary/10 bg-primary/5 p-3 text-xs leading-relaxed text-muted">
                    A recorded value of zero is a
                    valid check-in. It is different
                    from deleting the check-in
                    entirely.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Historical notes */}

          <div className="space-y-4 rounded-3xl border border-primary/10 bg-primary/2.5 p-5 sm:p-6">
            <div>
              <h3 className="font-semibold">
                Check-in notes
              </h3>

              <p className="mt-1 text-sm text-muted">
                Add context or correct your
                original notes.
              </p>
            </div>

            <div>
              <label
                htmlFor="history-record-notes"
                className="field-label"
              >
                Notes (optional)
              </label>

              <textarea
                id="history-record-notes"
                rows={6}
                maxLength={
                  HABIT_LIMITS.NOTES_LENGTH
                }
                value={notes}
                onChange={(event) => {
                  setNotes(
                    event.target.value
                  );

                  setError(null);
                }}
                placeholder="What would you like to remember about this check-in?"
                className="input-field min-h-32 w-full resize-y"
              />

              <p className="mt-2 text-right text-xs text-muted">
                {notes.length} /{" "}
                {HABIT_LIMITS.NOTES_LENGTH}
              </p>
            </div>
          </div>
        </fieldset>

        {/* Historical integrity notice */}

        <div className="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/5 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />

          <div>
            <h3 className="text-sm font-semibold">
              Your history is protected
            </h3>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              Only the recorded value and notes
              will be updated. The original date,
              timezone, habit revision and source
              will remain unchanged. Your progress
              and streak calculations may change
              to reflect the corrected check-in.
            </p>
          </div>
        </div>

        {/* Error feedback */}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-danger/20 bg-danger/5 p-4"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

            <div>
              <h3 className="text-sm font-semibold text-danger">
                Unable to save changes
              </h3>

              <p className="mt-1 wrap-break-word text-sm text-muted">
                {error}
              </p>
            </div>
          </div>
        )}

        {/* Form actions */}

        <div className="flex flex-col-reverse gap-3 border-t border-primary/10 pt-5 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="rounded-xl border border-primary/15 px-5 py-3 text-sm font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              saving ||
              !hasChanges ||
              !validNumericValue
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}

            {saving
              ? "Saving changes..."
              : "Save changes"}
          </button>
        </div>

        {!hasChanges && !saving && (
          <p className="text-right text-xs text-muted">
            No changes to save.
          </p>
        )}
      </form>
    </section>
  );
}