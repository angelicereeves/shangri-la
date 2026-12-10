"use client";

import {
  useId,
  useState,
  type FormEvent,
} from "react";

import {
  CalendarDays,
  CalendarRange,
  AlertCircle,
  Check,
  X,
} from "lucide-react";

import type { DateKey } from "@/types/common";

import {
  HABIT_STATISTICS_PERIODS,
  createHabitStatisticsPreset,
  createCustomHabitStatisticsSelection,
  getHabitStatisticsPeriodLength,
  type HabitStatisticsSelection,
} from "../utils/statisticsFilters";

interface HabitStatisticsFiltersProps {
  selection: HabitStatisticsSelection;
  today: DateKey;
  locale: string;

  onChange: (
    selection: HabitStatisticsSelection
  ) => void;
}

function formatDate(
  date: DateKey,
  locale: string
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(
    new Date(`${date}T12:00:00Z`)
  );
}

export default function HabitStatisticsFilters({
  selection,
  today,
  locale,
  onChange,
}: HabitStatisticsFiltersProps) {
  const startDateId = useId();
  const endDateId = useId();

  const [customOpen, setCustomOpen] =
    useState(false);

  const [draftStartDate, setDraftStartDate] =
    useState(selection.startDate);

  const [draftEndDate, setDraftEndDate] =
    useState(selection.endDate);

  const [error, setError] =
    useState<string | null>(null);

  const periodLength =
    getHabitStatisticsPeriodLength(
      selection,
      today
    );

  function openCustomRange() {
    setDraftStartDate(selection.startDate);
    setDraftEndDate(selection.endDate);
    setError(null);
    setCustomOpen(true);
  }

  function closeCustomRange() {
    setCustomOpen(false);
    setError(null);
  }

  function applyCustomRange(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    try {
      const nextSelection =
        createCustomHabitStatisticsSelection(
          {
            startDate: draftStartDate,
            endDate: draftEndDate,
          },
          today
        );

      onChange(nextSelection);

      closeCustomRange();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Please select a valid date range."
      );
    }
  }

  return (
    <section
      aria-label="Statistics reporting period"
      className="min-w-0 space-y-5 rounded-2xl border border-primary/10 bg-primary/5 p-4 sm:p-6"
    >
      {/* Reporting period heading */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarDays className="h-5 w-5" />
          </div>

          <div>
            <h3 className="font-semibold">
              Reporting period
            </h3>

            <p className="mt-1 text-xs text-muted sm:text-sm">
              Choose the timeframe for your insights.
            </p>
          </div>
        </div>

        <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
          {periodLength}{" "}
          {periodLength === 1 ? "day" : "days"}
        </span>
      </div>

      {/* Preset buttons */}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {HABIT_STATISTICS_PERIODS.map(
          (period) => {
            const active =
              selection.period === period.value;

            return (
              <button
                key={period.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChange(
                    createHabitStatisticsPreset(
                      period.value,
                      today
                    )
                  );

                  closeCustomRange();
                }}
                className={[
                  "min-h-11 rounded-xl border px-4 py-2.5",
                  "text-sm font-medium transition-colors",
                  active
                    ? "border-primary/30 bg-primary/15 text-primary"
                    : "border-primary/10 text-muted hover:bg-primary/10 hover:text-primary",
                ].join(" ")}
              >
                {period.label}
              </button>
            );
          }
        )}

        <button
          type="button"
          aria-expanded={customOpen}
          aria-pressed={
            selection.period === "custom"
          }
          onClick={
            customOpen
              ? closeCustomRange
              : openCustomRange
          }
          className={[
            "col-span-2 flex min-h-11 items-center justify-center",
            "gap-2 rounded-xl border px-4 py-2.5",
            "text-sm font-medium transition-colors",
            selection.period === "custom" ||
            customOpen
              ? "border-primary/30 bg-primary/15 text-primary"
              : "border-primary/10 text-muted hover:bg-primary/10 hover:text-primary",
          ].join(" ")}
        >
          <CalendarRange className="h-4 w-4" />

          Custom range
        </button>
      </div>

      {/* Custom date form */}

      {customOpen && (
        <form
          onSubmit={applyCustomRange}
          className="space-y-4 rounded-xl border border-primary/10 p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-semibold">
              Select your date range
            </h4>

            <button
              type="button"
              aria-label="Close custom date range"
              onClick={closeCustomRange}
              className="rounded-lg p-1.5 text-muted transition-colors hover:bg-primary/10 hover:text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <label
                htmlFor={startDateId}
                className="text-sm font-medium"
              >
                Start date
              </label>

              <input
                id={startDateId}
                type="date"
                required
                max={draftEndDate || today}
                value={draftStartDate}
                onChange={(event) => {
                  setDraftStartDate(
                    event.target.value
                  );

                  setError(null);
                }}
                className="block min-h-11 w-full min-w-0 rounded-xl border border-primary/20 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>

            <div className="min-w-0 space-y-2">
              <label
                htmlFor={endDateId}
                className="text-sm font-medium"
              >
                End date
              </label>

              <input
                id={endDateId}
                type="date"
                required
                min={draftStartDate}
                max={today}
                value={draftEndDate}
                onChange={(event) => {
                  setDraftEndDate(
                    event.target.value
                  );

                  setError(null);
                }}
                className="block min-h-11 w-full min-w-0 rounded-xl border border-primary/20 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Select up to 366 days. Future dates
            cannot be included in your report.
          </p>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />

              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={closeCustomRange}
              className="rounded-xl border border-primary/10 px-4 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-primary/10"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition-opacity hover:opacity-90"
            >
              <Check className="h-4 w-4" />

              Apply range
            </button>
          </div>
        </form>
      )}

      {/* Applied reporting range */}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-primary/10 pt-4 text-sm">
        <span className="text-muted">
          Showing progress from
        </span>

        <span className="font-medium">
          {formatDate(
            selection.startDate,
            locale
          )}
        </span>

        <span className="text-muted">
          to
        </span>

        <span className="font-medium">
          {formatDate(
            selection.endDate,
            locale
          )}
        </span>
      </div>
    </section>
  );
}