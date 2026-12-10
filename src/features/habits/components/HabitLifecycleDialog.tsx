"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  AlertCircle,
  Archive,
  CalendarClock,
  CirclePause,
  CirclePlay,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";

import { useRegionalClock } from "@/hooks/useRegionalClock";
import { getDateKey } from "@/lib/utils/datetime";

import {
  getHabitLifecycleEffectiveDate,
  type HabitLifecycleAction,
} from "../utils/lifecycle";

import type { Habit } from "@/types/habits";

import HabitVisual from "./HabitVisual";

/* =========================================================
   Component contracts
========================================================= */

interface HabitLifecycleDialogProps {
  habit: Habit;
  action: HabitLifecycleAction;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

/* =========================================================
   Action configuration
========================================================= */

const actionDefinitions = {
  pause: {
    title: "Pause habit?",
    buttonLabel: "Pause habit",
    loadingLabel: "Pausing habit...",
    icon: CirclePause,
    iconClassName: "bg-amber-500/10 text-amber-500",
    buttonClassName:
      "bg-amber-600 text-white hover:bg-amber-700",
    description:
      "Temporarily suspend this habit without losing your previous check-ins or progress. You can resume it when you are ready.",
    effectiveDescription:
      "This habit will stop appearing in your daily check-ins once the pause becomes effective.",
  },

  resume: {
    title: "Resume habit?",
    buttonLabel: "Resume habit",
    loadingLabel: "Resuming habit...",
    icon: CirclePlay,
    iconClassName:
      "bg-emerald-500/10 text-emerald-500",
    buttonClassName:
      "bg-primary text-on-primary hover:opacity-90",
    description:
      "Return this habit to your active routines and continue building on the progress you have already made.",
    effectiveDescription:
      "This habit will become eligible for check-ins again according to its recurrence and date range.",
  },

  archive: {
    title: "Archive habit?",
    buttonLabel: "Archive habit",
    loadingLabel: "Archiving habit...",
    icon: Archive,
    iconClassName: "bg-amber-500/10 text-amber-500",
    buttonClassName:
      "bg-amber-600 text-white hover:bg-amber-700",
    description:
      "Retire this habit from your active routines. It will remain in your collection under Archived, and you can restore it later.",
    effectiveDescription:
      "This habit will no longer be eligible for check-ins once the archive becomes effective.",
  },

  restore: {
    title: "Restore habit?",
    buttonLabel: "Restore habit",
    loadingLabel: "Restoring habit...",
    icon: RotateCcw,
    iconClassName:
      "bg-emerald-500/10 text-emerald-500",
    buttonClassName:
      "bg-primary text-on-primary hover:opacity-90",
    description:
      "Bring this archived habit back into your active collection while preserving its existing configuration and history.",
    effectiveDescription:
      "This habit will become eligible for check-ins again according to its recurrence and date range.",
  },
} as const;

/* =========================================================
   Lifecycle confirmation dialog
========================================================= */

export default function HabitLifecycleDialog({
  habit,
  action,
  onConfirm,
  onCancel,
}: HabitLifecycleDialogProps) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const cancelButtonRef =
    useRef<HTMLButtonElement>(null);

  const operationInProgress =
    useRef(false);

  const titleId = useId();
  const descriptionId = useId();

  const { locale } = useRegionalClock();

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const definition =
    actionDefinitions[action];

  const ActionIcon = definition.icon;

  /* -------------------------------------------------------
     Resolve estimated effective date
  ------------------------------------------------------- */

  const today = getDateKey(
    new Date(),
    habit.timezone
  );

  const effectiveFrom =
    getHabitLifecycleEffectiveDate(
      habit,
      today
    );

  const scheduled =
    effectiveFrom > today;

  const formattedEffectiveDate =
    new Intl.DateTimeFormat(locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(
      new Date(`${effectiveFrom}T12:00:00Z`)
    );

  /* -------------------------------------------------------
     Open native modal and restore focus on cleanup
  ------------------------------------------------------- */

  useEffect(() => {
    const dialog = dialogRef.current;

    const previousFocus =
      document.activeElement;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    cancelButtonRef.current?.focus();

    return () => {
      if (dialog?.open) {
        dialog.close();
      }

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus();
      }
    };
  }, []);

  /* -------------------------------------------------------
     Cancel operation
  ------------------------------------------------------- */

  function handleCancel() {
    if (operationInProgress.current) {
      return;
    }

    onCancel();
  }

  /* -------------------------------------------------------
     Confirm operation
  ------------------------------------------------------- */

  async function handleConfirm() {
    if (operationInProgress.current) {
      return;
    }

    operationInProgress.current = true;

    setSaving(true);
    setError(null);

    try {
      await onConfirm();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to update this habit."
      );
    } finally {
      operationInProgress.current = false;
      setSaving(false);
    }
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-busy={saving}
      onCancel={(event) => {
        event.preventDefault();
        handleCancel();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-primary/15 bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="space-y-6 p-5 sm:p-7">
        {/* Dialog heading */}

        <div className="flex items-start gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${definition.iconClassName}`}
          >
            <ActionIcon className="h-6 w-6" />
          </div>

          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-xl font-semibold"
            >
              {definition.title}
            </h2>

            <p
              id={descriptionId}
              className="mt-2 text-sm leading-relaxed text-muted"
            >
              {definition.description}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close confirmation dialog"
            disabled={saving}
            onClick={handleCancel}
            className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-current/5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Habit identity */}

        <div className="flex items-center gap-3 rounded-2xl border border-primary/10 bg-primary/[0.035] p-4">
          <HabitVisual
            color={habit.color}
            icon={habit.icon}
            size="md"
          />

          <div className="min-w-0 flex-1">
            <h3 className="wrap-break-word font-semibold">
              {habit.name}
            </h3>

            <p className="mt-1 text-xs capitalize text-muted">
              Current saved status: {habit.status}
            </p>
          </div>
        </div>

        {/* Effective date */}

        <div className="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/5 p-4">
          <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-primary" />

          <div className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold">
              {scheduled
                ? "Scheduled transition"
                : "Effective date"}
            </h3>

            <p className="text-sm font-medium text-primary">
              {formattedEffectiveDate}
            </p>

            <p className="text-xs leading-relaxed text-muted">
              {definition.effectiveDescription}
            </p>

            {scheduled && (
              <p className="text-xs leading-relaxed text-muted">
                Until then, your currently effective
                habit configuration remains in place.
              </p>
            )}

            <p className="text-xs leading-relaxed text-muted">
              The final effective date will be confirmed
              when the change is saved.
            </p>
          </div>
        </div>

        {/* History preservation */}

        <div className="flex items-start gap-3 rounded-xl bg-emerald-500/5 p-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />

          <div>
            <p className="text-sm font-medium">
              Your progress is preserved
            </p>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              This action does not delete your previous
              check-ins, habit revisions, or historical
              progress.
            </p>
          </div>
        </div>

        {/* Operation error */}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

            <p className="min-w-0 wrap-break-word text-sm leading-relaxed">
              {error}
            </p>
          </div>
        )}

        {/* Dialog actions */}

        <div className="flex flex-col-reverse gap-3 border-t border-current/10 pt-5 sm:flex-row sm:justify-end">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-current/15 px-5 py-3 text-sm font-medium transition-colors hover:bg-current/5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleConfirm()}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${definition.buttonClassName}`}
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <ActionIcon className="h-4 w-4" />
            )}

            {saving
              ? definition.loadingLabel
              : definition.buttonLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}