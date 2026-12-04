"use client";

import {
  useId,
  useState,
} from "react";

import {
  TrendingUp,
  Info,
} from "lucide-react";

import type {
  HabitCompletionTrend,
  HabitCompletionTrendPoint,
} from "../utils/completionTrends";

interface HabitCompletionTrendChartProps {
  trend: HabitCompletionTrend;
  locale: string;
}

/* =========================================================
   Chart configuration
========================================================= */

const CHART_HEIGHT = 220;

const AXIS_VALUES = [
  100,
  75,
  50,
  25,
  0,
] as const;

const RESOLUTION_LABELS = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
} as const;

/* =========================================================
   Date formatting
========================================================= */

function formatDate(
  date: string,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: "UTC",
  }).format(
    new Date(`${date}T12:00:00Z`)
  );
}

function formatPointRange(
  point: HabitCompletionTrendPoint,
  locale: string
): string {
  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  };

  const start = formatDate(
    point.startDate,
    locale,
    options
  );

  if (point.startDate === point.endDate) {
    return start;
  }

  return `${start} – ${formatDate(
    point.endDate,
    locale,
    options
  )}`;
}

function formatAxisLabel(
  point: HabitCompletionTrendPoint,
  resolution: HabitCompletionTrend["resolution"],
  locale: string
): string {
  if (resolution === "monthly") {
    return formatDate(
      point.startDate,
      locale,
      {
        month: "short",
      }
    );
  }

  return formatDate(
    point.startDate,
    locale,
    {
      month: "short",
      day: "numeric",
    }
  );
}

/* =========================================================
   Chart component
========================================================= */

export default function HabitCompletionTrendChart({
  trend,
  locale,
}: HabitCompletionTrendChartProps) {
  const headingId = useId();
  const descriptionId = useId();

  const [selectedIndex, setSelectedIndex] =
    useState<number | null>(null);

  const [hoveredIndex, setHoveredIndex] =
    useState<number | null>(null);

  const [focusedIndex, setFocusedIndex] =
    useState<number | null>(null);

  const { points, resolution } = trend;

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const percentageFormatter =
    new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 1,
    });

  function formatPercentage(
    value: number | null
  ): string {
    return value === null
      ? "—"
      : percentageFormatter.format(
          value / 100
        );
  }

  /* -------------------------------------------------------
     Summary calculations
  ------------------------------------------------------- */

  const totals = points.reduce(
    (result, point) => ({
      completed:
        result.completed +
        point.completedPeriods,

      missed:
        result.missed +
        point.missedPeriods,

      eligible:
        result.eligible +
        point.eligiblePeriods,

      pending:
        result.pending +
        point.pendingPeriods,
    }),
    {
      completed: 0,
      missed: 0,
      eligible: 0,
      pending: 0,
    }
  );

  const overallRate =
    totals.eligible === 0
      ? null
      : (
          totals.completed /
          totals.eligible
        ) * 100;

  const hasEligiblePeriods =
    totals.eligible > 0;

  /* -------------------------------------------------------
     Active chart point
  ------------------------------------------------------- */

  const latestAvailableIndex =
    points.findLastIndex(
      (point) =>
        point.completionRate !== null
    );

  const requestedIndex =
    hoveredIndex ??
    focusedIndex ??
    selectedIndex ??
    (
      latestAvailableIndex >= 0
        ? latestAvailableIndex
        : points.length - 1
    );

  const activeIndex =
    points.length === 0
      ? -1
      : Math.max(
          0,
          Math.min(
            requestedIndex,
            points.length - 1
          )
        );

  const activePoint =
    points[activeIndex] ?? null;

  /* -------------------------------------------------------
     Chart sizing
  ------------------------------------------------------- */

  const minimumChartWidth =
    resolution === "daily"
      ? Math.max(320, points.length * 30)
      : Math.max(320, points.length * 48);

  const labelInterval =
    resolution === "daily"
      ? Math.max(
          1,
          Math.ceil(points.length / 8)
        )
      : 1;

  /* -------------------------------------------------------
     Render
  ------------------------------------------------------- */

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      className="min-w-0 overflow-hidden rounded-2xl border border-primary/15 bg-primary/5 p-4 sm:p-6"
    >
      {/* Header */}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <TrendingUp
              aria-hidden="true"
              className="h-5 w-5"
            />
          </div>

          <div className="min-w-0">
            <h3
              id={headingId}
              className="text-lg font-semibold tracking-tight sm:text-xl"
            >
              Completion trends
            </h3>

            <p
              id={descriptionId}
              className="mt-1 text-sm leading-relaxed text-muted"
            >
              Explore your consistency
              throughout the selected
              reporting period.
            </p>
          </div>
        </div>

        <span className="self-start rounded-full border border-primary/15 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
          {RESOLUTION_LABELS[resolution]} view
        </span>
      </div>

      {/* Overall period completion */}

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            Overall period completion
          </p>

          <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
            {formatPercentage(overallRate)}
          </p>

          <p className="mt-2 text-xs leading-relaxed text-muted">
            {numberFormatter.format(
              totals.completed
            )}{" "}
            of{" "}
            {numberFormatter.format(
              totals.eligible
            )}{" "}
            eligible periods completed
          </p>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-sm bg-primary"
            />

            Completion rate
          </div>

          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-sm border border-dashed border-current opacity-50"
            />

            No eligible periods
          </div>
        </div>
      </div>

      {/* Empty reporting notice */}

      {!hasEligiblePeriods && (
        <div className="mt-5 flex items-start gap-2 rounded-xl border border-primary/10 px-3 py-3 text-sm text-muted">
          <Info
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />

          <p>
            There are no completed or missed
            eligible periods in this range yet.
            Pending periods are not counted
            against your completion rate.
          </p>
        </div>
      )}

      {/* Chart */}

      {points.length > 0 && (
        <div className="mt-8 min-w-0">
          <div className="flex min-w-0 gap-3">
            {/* Fixed vertical axis */}

            <div
              aria-hidden="true"
              className="relative w-10 shrink-0 text-right text-[10px] tabular-nums text-muted sm:w-12 sm:text-xs"
              style={{
                height: CHART_HEIGHT,
              }}
            >
              {AXIS_VALUES.map((value) => (
                <span
                  key={value}
                  className="absolute right-0 -translate-y-1/2"
                  style={{
                    top: `${100 - value}%`,
                  }}
                >
                  {value}%
                </span>
              ))}
            </div>

            {/* Scrollable chart area */}

            <div className="min-w-0 flex-1 overflow-x-auto pb-2">
              <div
                className="min-w-full"
                style={{
                  minWidth: minimumChartWidth,
                }}
              >
                {/* Plot */}

                <div
                  className="relative"
                  style={{
                    height: CHART_HEIGHT,
                  }}
                >
                  {/* Horizontal grid lines */}

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                  >
                    {AXIS_VALUES.map((value) => (
                      <div
                        key={value}
                        className="absolute inset-x-0 border-t border-dashed border-primary/15"
                        style={{
                          top: `${100 - value}%`,
                        }}
                      />
                    ))}
                  </div>

                  {/* Interactive bars */}

                  <div
                    className="relative grid h-full"
                    style={{
                      gridTemplateColumns:
                        `repeat(${points.length}, minmax(0, 1fr))`,
                    }}
                    onMouseLeave={() =>
                      setHoveredIndex(null)
                    }
                  >
                    {points.map(
                      (point, index) => {
                        const isActive =
                          index === activeIndex;

                        const rate =
                          point.completionRate;

                        const available =
                          rate !== null;

                        const height =
                          available
                            ? Math.min(
                                100,
                                Math.max(0, rate)
                              )
                            : 0;

                        return (
                          <button
                            key={point.startDate}
                            type="button"
                            aria-label={[
                              formatPointRange(
                                point,
                                locale
                              ),
                              available
                                ? `${formatPercentage(
                                    rate
                                  )} completion`
                                : "No eligible periods",
                              `${point.completedPeriods} completed`,
                              `${point.missedPeriods} missed`,
                              `${point.pendingPeriods} pending`,
                            ].join(", ")}
                            aria-pressed={
                              selectedIndex === index
                            }
                            onMouseEnter={() =>
                              setHoveredIndex(index)
                            }
                            onFocus={() =>
                              setFocusedIndex(index)
                            }
                            onBlur={() =>
                              setFocusedIndex(null)
                            }
                            onClick={() =>
                              setSelectedIndex(index)
                            }
                            className={[
                              "relative flex h-full min-w-0 items-end justify-center rounded-t-lg px-1 outline-none transition-colors",
                              "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
                              isActive
                                ? "bg-primary/10"
                                : "hover:bg-primary/5",
                            ].join(" ")}
                          >
                            {available ? (
                              <span
                                aria-hidden="true"
                                className={[
                                  "w-full max-w-12 rounded-t-md bg-primary",
                                  "transition-[height,opacity] duration-300 motion-reduce:transition-none",
                                  isActive
                                    ? "opacity-100"
                                    : "opacity-65",
                                ].join(" ")}
                                style={{
                                  height:
                                    `${height}%`,
                                  minHeight: 3,
                                }}
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                className="mb-1 h-2 w-full max-w-12 rounded-sm border border-dashed border-current opacity-30"
                              />
                            )}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Horizontal axis */}

                <div
                  aria-hidden="true"
                  className="mt-3 grid"
                  style={{
                    gridTemplateColumns:
                      `repeat(${points.length}, minmax(0, 1fr))`,
                  }}
                >
                  {points.map(
                    (point, index) => (
                      <div
                        key={point.startDate}
                        className="min-w-0 text-center text-[10px] leading-tight text-muted sm:text-xs"
                      >
                        {index % labelInterval === 0
                          ? formatAxisLabel(
                              point,
                              resolution,
                              locale
                            )
                          : ""}
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          <p className="mt-2 text-center text-xs text-muted">
            Hover, tap, or focus a bar
            to explore its details.
          </p>
        </div>
      )}

      {/* Selected period details */}

      {activePoint && (
        <div className="mt-6 rounded-xl border border-primary/15 bg-primary/5 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-primary">
                Selected interval
              </p>

              <h4 className="mt-1 text-sm font-semibold sm:text-base">
                {formatPointRange(
                  activePoint,
                  locale
                )}
              </h4>
            </div>

            <p className="text-2xl font-bold tabular-nums text-primary">
              {formatPercentage(
                activePoint.completionRate
              )}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: "Completed",
                value:
                  activePoint.completedPeriods,
              },
              {
                label: "Missed",
                value:
                  activePoint.missedPeriods,
              },
              {
                label: "Pending",
                value:
                  activePoint.pendingPeriods,
              },
              {
                label: "Eligible",
                value:
                  activePoint.eligiblePeriods,
              },
            ].map(({ label, value }) => (
              <div
                key={label}
                className="min-w-0 rounded-lg border border-primary/10 px-3 py-3"
              >
                <p className="text-xs text-muted">
                  {label}
                </p>

                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {numberFormatter.format(value)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Calculation explanation */}

      <div className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-muted">
        <Info
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0"
        />

        <p>
          Completion trends measure completed
          periods as a percentage of completed
          and missed periods. Weekly habits
          contribute once per resolved week.
          Pending and excluded periods do not
          reduce your completion rate.
        </p>
      </div>
    </section>
  );
}