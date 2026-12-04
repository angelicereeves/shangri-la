"use client";

import {
  AlertCircle,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  RefreshCw,
  Sun,
  X,
} from "lucide-react";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  useHabitDailyProgress,
} from "../hooks/useHabitDailyProgress";

import HabitDailySummary from "./HabitDailySummary";
import HabitCheckInCard from "./HabitCheckInCard";
import HabitsEmptyState from "./HabitsEmptyState";

interface HabitsTodayProps {
  hasHabits: boolean;
  onCreate: () => void;
}

export default function HabitsToday({
  hasHabits,
  onCreate,
}: HabitsTodayProps) {
  const { locale } = useRegionalClock();

  const {
    dateKey,
    items,
    dailyItems,
    weeklyItems,
    summary,
    loading,
    error,
    mutationError,
    savingHabitId,
    isSaving,
    refresh,
    saveCheckIn,
    undoCheckIn,
    toggleBooleanHabit,
    clearMutationError,
  } = useHabitDailyProgress();

  const formattedDate = dateKey
    ? new Intl.DateTimeFormat(locale, {
        weekday: "long",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${dateKey}T12:00:00Z`))
    : null;

  const allDailyCompleted =
    summary.dailyHabits > 0 &&
    summary.remainingHabits === 0;

  return (
    <section className="space-y-6">
      {/* Today heading */}

      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            Today&apos;s habits
          </h2>

          {formattedDate && (
            <p className="mt-1 flex items-center gap-2 text-sm text-muted">
              <CalendarDays className="h-4 w-4" />

              {formattedDate}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={refresh}
          disabled={loading || isSaving || !dateKey}
          aria-label="Refresh habit progress"
          title="Refresh habit progress"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RefreshCw
            className={`h-4 w-4 ${
              loading
                ? "animate-spin motion-reduce:animate-none"
                : ""
            }`}
          />
        </button>
      </div>

      {/* Mutation feedback */}

      {mutationError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-500/5 p-4"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              Unable to confirm your check-in
            </p>

            <p className="mt-1 wrap-break-word text-sm text-muted">
              {mutationError}
            </p>

            <p className="mt-2 text-xs text-muted">
              Your progress will be refreshed so you
              can check the saved result before trying
              again.
            </p>
          </div>

          <button
            type="button"
            aria-label="Dismiss check-in error"
            onClick={clearMutationError}
            className="shrink-0 rounded-lg p-1 text-muted hover:bg-current/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Loading state */}

      {!dateKey || loading ? (
        <div
          role="status"
          className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-primary/10 bg-primary/5 p-6 text-muted"
        >
          <RefreshCw className="h-6 w-6 animate-spin text-primary motion-reduce:animate-none" />

          <p className="text-sm">
            Loading today&apos;s progress...
          </p>
        </div>
      ) : error ? (
        /* Loading failure */

        <div
          role="alert"
          className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />

            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">
                Unable to load today&apos;s habits
              </h3>

              <p className="mt-2 wrap-break-word text-sm text-muted">
                {error}
              </p>

              <button
                type="button"
                onClick={refresh}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-primary/15 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
              >
                <RefreshCw className="h-4 w-4" />

                Try again
              </button>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        /* Empty state */

        hasHabits ? (
          <HabitsEmptyState
            title="Nothing scheduled for today"
            description="None of your existing habits are scheduled for today. Enjoy a little breathing room, or start building another routine."
            onCreate={onCreate}
          />
        ) : (
          <HabitsEmptyState
            title="Every great habit starts somewhere"
            description="Start building routines that support your goals, your wellbeing, and the life you want to create."
            onCreate={onCreate}
          />
        )
      ) : (
        <>
          {/* Daily overview */}

          <HabitDailySummary summary={summary} />

          {/* Completion celebration */}

          {allDailyCompleted && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 sm:items-center sm:p-5"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="h-6 w-6" />
              </div>

              <div>
                <h3 className="font-semibold">
                  You did it!
                </h3>

                <p className="mt-1 text-sm text-muted">
                  Every daily habit is complete.
                  Take a moment to appreciate the
                  progress you made today.
                </p>
              </div>
            </div>
          )}

          {/* Daily habits */}

          {dailyItems.length > 0 && (
            <section
              aria-label="Daily habits"
              className="space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Sun className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold">
                    Daily habits
                  </h3>

                  <p className="text-xs text-muted">
                    Focus on what you can do today.
                  </p>
                </div>

                <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium tabular-nums text-primary">
                  {summary.completedHabits}/
                  {summary.dailyHabits}
                </span>
              </div>

              <div className="grid items-start gap-4 xl:grid-cols-2">
                {dailyItems.map((item) => (
                  <HabitCheckInCard
                    key={[
                      item.habit.id,
                      item.revision.id,
                      item.progress.dateKey,
                      item.progress.record?.createdAt ??
                        "unrecorded",
                      item.progress.record?.version ?? 0,
                    ].join(":")}
                    item={item}
                    disabled={isSaving}
                    saving={
                      savingHabitId === item.habit.id
                    }
                    onSave={saveCheckIn}
                    onUndo={undoCheckIn}
                    onToggle={toggleBooleanHabit}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Weekly habits */}

          {weeklyItems.length > 0 && (
            <section
              aria-label="Weekly habits"
              className="space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CalendarRange className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold">
                    Weekly habits
                  </h3>

                  <p className="text-xs text-muted">
                    Build progress throughout the week.
                  </p>
                </div>

                <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium tabular-nums text-primary">
                  {summary.completedWeeklyHabits}/
                  {summary.weeklyHabits}
                </span>
              </div>

              <div className="grid items-start gap-4 xl:grid-cols-2">
                {weeklyItems.map((item) => (
                  <HabitCheckInCard
                    key={[
                      item.habit.id,
                      item.revision.id,
                      item.progress.dateKey,
                      item.progress.record?.createdAt ??
                        "unrecorded",
                      item.progress.record?.version ?? 0,
                    ].join(":")}
                    item={item}
                    disabled={isSaving}
                    saving={
                      savingHabitId === item.habit.id
                    }
                    onSave={saveCheckIn}
                    onUndo={undoCheckIn}
                    onToggle={toggleBooleanHabit}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Closing encouragement */}

          <p className="px-4 py-3 text-center text-xs leading-relaxed text-muted">
            Consistency matters more than perfection.
            Every small step counts.
          </p>
        </>
      )}
    </section>
  );
}