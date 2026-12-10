"use client";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  AlertCircle,
  Copy,
  LoaderCircle,
  X,
} from "lucide-react";

import { HABIT_LIMITS } from "@/config/habits";

import { habitNameSchema } from "@/lib/validation/habits";

import type { Habit } from "@/types/habits";

import { getDuplicateHabitName } from "../utils/duplication";

import HabitVisual from "./HabitVisual";

/* =========================================================
   Types
========================================================= */

interface HabitDuplicateDialogProps {
  habit: Habit;
  onConfirm: (name: string) => Promise<void>;
  onCancel: () => void;
}

/* =========================================================
   Habit duplication dialog
========================================================= */

export default function HabitDuplicateDialog({
  habit,
  onConfirm,
  onCancel,
}: HabitDuplicateDialogProps) {
  const [name, setName] = useState(() =>
    getDuplicateHabitName(habit.name)
  );

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState<string | null>(
    null
  );

  const submittingRef = useRef(false);

  /* -------------------------------------------------------
     Submit duplication
  ------------------------------------------------------- */

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError(null);

    const result = habitNameSchema.safeParse(
      name.trim()
    );

    if (!result.success) {
      setError(
        result.error.issues
          .map((issue) => issue.message)
          .join(" ")
      );

      return;
    }

    submittingRef.current = true;
    setSaving(true);

    try {
      await onConfirm(result.data);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to duplicate this habit."
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  /* -------------------------------------------------------
     Render
  ------------------------------------------------------- */

  return (
    <section
      aria-labelledby="duplicate-habit-title"
      className="mx-auto w-full max-w-xl"
    >
      <div className="overflow-hidden rounded-3xl border border-primary/15 bg-primary/2.5">
        {/* Header */}

        <div className="flex items-start justify-between gap-4 border-b border-primary/10 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Copy className="h-6 w-6" />
            </div>

            <div>
              <h2
                id="duplicate-habit-title"
                className="text-xl font-semibold"
              >
                Duplicate habit
              </h2>

              <p className="mt-1 text-sm leading-relaxed text-muted">
                Create a fresh habit using an existing
                configuration.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Cancel duplication"
            className="rounded-xl p-2 text-muted transition-colors hover:bg-current/5 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}

        <form onSubmit={handleSubmit}>
          <fieldset
            disabled={saving}
            className="space-y-6 p-5 sm:p-6"
          >
            {/* Source habit */}

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                Original habit
              </p>

              <div className="flex items-center gap-3 rounded-2xl border border-primary/10 bg-primary/5 p-4">
                <HabitVisual
                  color={habit.color}
                  icon={habit.icon}
                  size="md"
                />

                <div className="min-w-0 flex-1">
                  <p className="wrap-break-word font-semibold">
                    {habit.name}
                  </p>

                  <p className="mt-1 text-xs capitalize text-muted">
                    {habit.status}
                  </p>
                </div>
              </div>
            </div>

            {/* New name */}

            <div>
              <label
                htmlFor="duplicate-habit-name"
                className="field-label"
              >
                New habit name
              </label>

              <input
                id="duplicate-habit-name"
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
                maxLength={HABIT_LIMITS.NAME_LENGTH}
                required
                autoComplete="off"
                className="input-field mt-2 w-full"
              />

              <p className="mt-2 text-right text-xs text-muted">
                {name.length}/{HABIT_LIMITS.NAME_LENGTH}
              </p>
            </div>

            {/* Duplication information */}

            <div className="rounded-2xl border border-primary/10 bg-primary/5 p-4">
              <h3 className="text-sm font-semibold">
                A fresh start
              </h3>

              <p className="mt-2 text-sm leading-relaxed text-muted">
                Your new habit will inherit the latest saved
                configuration, including its appearance,
                tracking method, target, and recurrence.
              </p>

              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
                <li>Starts today in the habit&apos;s timezone.</li>
                <li>Begins with active status.</li>
                <li>Has no ending date.</li>
                <li>Has no previous check-ins or streaks.</li>
                <li>Leaves the original habit unchanged.</li>
              </ul>
            </div>

            {/* Error */}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

                <p className="wrap-break-word text-sm text-danger">
                  {error}
                </p>
              </div>
            )}
          </fieldset>

          {/* Actions */}

          <div className="flex flex-col-reverse gap-3 border-t border-primary/10 p-5 sm:flex-row sm:justify-end sm:p-6">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="rounded-xl border border-primary/15 px-5 py-3 text-sm font-medium transition-colors hover:bg-primary/5 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  Duplicating...
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Duplicate habit
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}