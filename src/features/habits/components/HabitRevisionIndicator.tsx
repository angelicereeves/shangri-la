"use client";

import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  RefreshCw,
} from "lucide-react";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import { getDateKey } from "@/lib/utils/datetime";

import { useHabitRevisionStatus } from "../hooks/useHabitRevisionStatus";

import type { Habit } from "@/types/habits";

interface HabitRevisionIndicatorProps {
  habit: Habit;
}

export default function HabitRevisionIndicator({
  habit,
}: HabitRevisionIndicatorProps) {
  const { now, locale } = useRegionalClock();

  const today = getDateKey(
    now ?? new Date(),
    habit.timezone
  );

  const {
    status,
    loading,
    error,
    refresh,
  } = useHabitRevisionStatus(
    habit,
    today
  );

  function formatDate(dateKey: string) {
    return new Intl.DateTimeFormat(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(
      new Date(`${dateKey}T12:00:00Z`)
    );
  }

  /* =======================================================
     Loading
  ======================================================= */

  if (loading) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 text-xs text-muted"
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />

        Checking configuration...
      </div>
    );
  }

  /* =======================================================
     Verification failure
  ======================================================= */

  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/15 bg-amber-500/5 p-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold">
            Configuration status unavailable
          </p>

          <p className="mt-1 wrap-break-word text-xs leading-relaxed text-muted">
            {error}
          </p>

          <button
            type="button"
            onClick={refresh}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <RefreshCw className="h-3 w-3" />

            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!status) {
    return null;
  }

  /* =======================================================
     Habit has not started
  ======================================================= */

  if (!status.hasStarted) {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-primary/15 bg-primary/5 p-3">
        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-primary" />

        <div className="min-w-0">
          <p className="text-xs font-semibold text-primary">
            Upcoming habit
          </p>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            Begins {formatDate(habit.startDate)}.
          </p>
        </div>
      </div>
    );
  }

  /* =======================================================
     No pending changes
  ======================================================= */

  if (!status.pendingRevision) {
    return null;
  }

  const pending = status.pendingRevision;
  const current = status.currentRevision;

  /* =======================================================
     Pending configuration or lifecycle changes
  ======================================================= */

  return (
    <div className="space-y-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
      <div className="flex items-start gap-2.5">
        <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />

        <div className="min-w-0">
          <p className="text-xs font-semibold text-amber-500">
            Changes scheduled
          </p>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            Effective {formatDate(pending.effectiveFrom)}.
          </p>
        </div>
      </div>

      {current && (
        <div className="space-y-2 border-t border-amber-500/15 pt-3">
          <p className="text-xs leading-relaxed text-muted">
            This card displays the latest saved
            configuration. Your check-ins continue
            using the currently effective configuration
            until the scheduled date.
          </p>

          {current.status !== pending.status && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-current/5 px-2 py-1 capitalize">
                {current.status}
              </span>

              <span
                aria-hidden="true"
                className="text-muted"
              >
                →
              </span>

              <span className="rounded-md bg-amber-500/10 px-2 py-1 capitalize text-amber-500">
                {pending.status}
              </span>
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted">
            Further configuration changes may be
            restricted until this revision becomes
            effective.
          </p>
        </div>
      )}
    </div>
  );
}