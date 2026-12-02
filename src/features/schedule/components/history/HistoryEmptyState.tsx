"use client";

import {
  History,
  CalendarClock,
  CalendarDays,
  ArrowRight,
} from "lucide-react";

/* =========================================================
   Component props
========================================================= */

interface Props {
  futureMonth?: boolean;

  onGoToCurrentMonth: () => void;

  onOpenToday: () => void;
}

/* =========================================================
   History empty state
========================================================= */

export default function HistoryEmptyState({
  futureMonth = false,
  onGoToCurrentMonth,
  onOpenToday,
}: Props) {
  const Icon =
    futureMonth
      ? CalendarClock
      : History;

  return (
    <section className="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-surface p-6 text-center sm:p-10">
      <div className="flex size-20 items-center justify-center rounded-3xl bg-primary/10 text-primary">
        <Icon
          size={36}
          strokeWidth={1.7}
          aria-hidden="true"
        />
      </div>

      <h3 className="mt-6 text-xl font-semibold text-foreground sm:text-2xl">
        {futureMonth
          ? "Your journey continues"
          : "Every day is part of your journey"}
      </h3>

      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        {futureMonth
          ? "This month has not started yet. Your historical records will appear here as you complete and record your daily activities."
          : "There are no saved schedule records for this month. As you record your daily activities, this space will become a reflection of your progress, accomplishments and personal growth."}
      </p>

      <div className="mt-6 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
        <button
          type="button"
          onClick={onGoToCurrentMonth}
          className="button-secondary inline-flex items-center justify-center gap-2"
        >
          <CalendarDays
            size={17}
            aria-hidden="true"
          />

          Current month
        </button>

        <button
          type="button"
          onClick={onOpenToday}
          className="button-primary inline-flex items-center justify-center gap-2"
        >
          Open today&apos;s schedule

          <ArrowRight
            size={17}
            aria-hidden="true"
          />
        </button>
      </div>

      <p className="mt-5 max-w-sm text-xs leading-relaxed text-muted">
        Unrecorded days are not counted as
        unsuccessful days. Your history reflects
        what you have actually recorded.
      </p>
    </section>
  );
}