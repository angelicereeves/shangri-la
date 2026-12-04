"use client";

import {
  useMemo,
  useState,
  type KeyboardEvent,
} from "react";

import {
  CalendarDays,
  Check,
  Clock3,
  Info,
} from "lucide-react";

import type { DateKey } from "@/types/common";

import type {
  HabitCompletionHeatmap as HabitCompletionHeatmapData,
  HabitCompletionHeatmapDay,
  HabitHeatmapIntensity,
} from "../utils/completionHeatmap";

/* =========================================================
   Types
========================================================= */

interface HabitCompletionHeatmapProps {
  heatmap: HabitCompletionHeatmapData;
  locale: string;
}

interface CalendarMonth {
  key: string;
  label: string;
  days: (HabitCompletionHeatmapDay | null)[];
}

interface CalendarWeek {
  key: string;
  monthLabel: string | null;
  days: (HabitCompletionHeatmapDay | null)[];
}

interface CalendarLayoutProps {
  days: readonly HabitCompletionHeatmapDay[];
  locale: string;
  selectedDate: DateKey | null;
  onSelect: (date: DateKey) => void;
}

/* =========================================================
   Appearance
========================================================= */

const INTENSITY_CLASSES: Record<
  HabitHeatmapIntensity,
  string
> = {
  unavailable:
    "border-dashed border-current/30 bg-current/[0.05]",

  0:
    "border-current/20 bg-current/10",

  1:
    "border-primary/30 bg-primary/25",

  2:
    "border-primary/40 bg-primary/45",

  3:
    "border-primary/50 bg-primary/70",

  4:
    "border-primary bg-primary",
};

const LEGEND_LEVELS: HabitHeatmapIntensity[] = [
  0,
  1,
  2,
  3,
  4,
];

/* =========================================================
   Date helpers
========================================================= */

function parseDate(date: DateKey): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function formatDate(
  date: DateKey,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: "UTC",
  }).format(parseDate(date));
}

function formatPercentage(
  value: number | null,
  locale: string
): string {
  if (value === null) {
    return "—";
  }

  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value / 100);
}

function getMondayBasedWeekday(
  date: DateKey
): number {
  return (parseDate(date).getUTCDay() + 6) % 7;
}

function getWeekdayLabels(
  locale: string
): string[] {
  const formatter = new Intl.DateTimeFormat(
    locale,
    {
      weekday: "short",
      timeZone: "UTC",
    }
  );

  return Array.from(
    { length: 7 },
    (_, index) =>
      formatter.format(
        new Date(Date.UTC(2026, 10, 30 + index))
      )
  );
}

function getDayNumber(
  date: DateKey,
  locale: string
): string {
  return formatDate(date, locale, {
    day: "numeric",
  });
}

/* =========================================================
   Activity helpers
========================================================= */

function getActivityLabel(
  day: HabitCompletionHeatmapDay
): string {
  if (day.pendingPeriods > 0) {
    return "In progress";
  }

  if (day.completionRate === null) {
    return "No activity";
  }

  if (day.completionRate === 100) {
    return "Complete";
  }

  if (day.completionRate === 0) {
    return "Missed";
  }

  return "Partial";
}

function getAccessibleDayLabel(
  day: HabitCompletionHeatmapDay,
  locale: string
): string {
  return [
    formatDate(day.date, locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }),

    day.completionRate === null
      ? "No evaluated daily activity"
      : `${formatPercentage(
          day.completionRate,
          locale
        )} evaluated completion`,

    `${day.completedPeriods} completed`,
    `${day.missedPeriods} missed`,
    `${day.pendingPeriods} pending`,

    day.isToday ? "Today" : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/* =========================================================
   Calendar grouping
========================================================= */

function buildCalendarMonths(
  days: readonly HabitCompletionHeatmapDay[],
  locale: string
): CalendarMonth[] {
  const grouped = new Map<
    string,
    HabitCompletionHeatmapDay[]
  >();

  for (const day of days) {
    const key = day.date.slice(0, 7);

    const existing = grouped.get(key) ?? [];

    existing.push(day);

    grouped.set(key, existing);
  }

  return Array.from(grouped.entries()).map(
    ([key, monthDays]) => {
      const leadingDays =
        getMondayBasedWeekday(monthDays[0].date);

      const cells: (
        HabitCompletionHeatmapDay | null
      )[] = [
        ...Array.from(
          { length: leadingDays },
          () => null
        ),

        ...monthDays,
      ];

      while (cells.length % 7 !== 0) {
        cells.push(null);
      }

      return {
        key,

        label: formatDate(
          monthDays[0].date,
          locale,
          {
            month: "long",
            year: "numeric",
          }
        ),

        days: cells,
      };
    }
  );
}

function buildCalendarWeeks(
  days: readonly HabitCompletionHeatmapDay[],
  locale: string
): CalendarWeek[] {
  if (days.length === 0) {
    return [];
  }

  const leadingDays =
    getMondayBasedWeekday(days[0].date);

  const cells: (
    HabitCompletionHeatmapDay | null
  )[] = [
    ...Array.from(
      { length: leadingDays },
      () => null
    ),

    ...days,
  ];

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: CalendarWeek[] = [];

  let previousMonth: string | null = null;

  for (
    let index = 0;
    index < cells.length;
    index += 7
  ) {
    const weekDays = cells.slice(
      index,
      index + 7
    );

    const firstDay = weekDays.find(
      (day) => day !== null
    );

    if (!firstDay) {
      continue;
    }

    const monthKey = firstDay.date.slice(0, 7);

    const monthLabel =
      monthKey !== previousMonth
        ? formatDate(firstDay.date, locale, {
            month: "short",
          })
        : null;

    previousMonth = monthKey;

    weeks.push({
      key: firstDay.date,
      monthLabel,
      days: weekDays,
    });
  }

  return weeks;
}

/* =========================================================
   Keyboard navigation
========================================================= */

function handleCalendarKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  days: readonly HabitCompletionHeatmapDay[],
  selectedDate: DateKey | null,
  onSelect: (date: DateKey) => void,
  verticalStep: number
) {
  const currentIndex = days.findIndex(
    (day) => day.date === selectedDate
  );

  if (currentIndex < 0) {
    return;
  }

  let nextIndex = currentIndex;

  switch (event.key) {
    case "ArrowLeft":
      nextIndex -= 1;
      break;

    case "ArrowRight":
      nextIndex += 1;
      break;

    case "ArrowUp":
      nextIndex -= verticalStep;
      break;

    case "ArrowDown":
      nextIndex += verticalStep;
      break;

    case "Home":
      nextIndex = 0;
      break;

    case "End":
      nextIndex = days.length - 1;
      break;

    default:
      return;
  }

  event.preventDefault();

  nextIndex = Math.max(
    0,
    Math.min(days.length - 1, nextIndex)
  );

  const nextDate = days[nextIndex].date;

  onSelect(nextDate);

  const button =
    event.currentTarget.querySelector<HTMLButtonElement>(
      `[data-calendar-date="${nextDate}"]`
    );

  button?.focus();
}

/* =========================================================
   Calendar cell
========================================================= */

interface CalendarCellProps {
  day: HabitCompletionHeatmapDay;
  locale: string;
  selected: boolean;
  onSelect: () => void;
  variant: "tile" | "month" | "compact" | "annual";
}

function CalendarCell({
  day,
  locale,
  selected,
  onSelect,
  variant,
}: CalendarCellProps) {
  const annual = variant === "annual";
  const tile = variant === "tile";
  const compact = variant === "compact";

  const pending = day.pendingPeriods > 0;

  const complete =
    day.completionRate === 100 && !pending;

  const strongBackground =
    day.intensity === 3 ||
    day.intensity === 4;

  const sizeClasses = annual
    ? "h-4 w-4 rounded-[3px] sm:h-5 sm:w-5"
    : tile
      ? "min-h-28 rounded-xl px-2 py-3 sm:min-h-36 sm:px-3"
      : compact
        ? "aspect-square min-h-7 rounded-md p-1"
        : "min-h-14 rounded-lg p-1.5 sm:min-h-16 sm:p-2";

  const label = getAccessibleDayLabel(
    day,
    locale
  );

  return (
    <button
      type="button"
      data-calendar-date={day.date}
      tabIndex={selected ? 0 : -1}
      aria-label={label}
      aria-pressed={selected}
      aria-current={day.isToday ? "date" : undefined}
      title={label}
      onClick={onSelect}
      className={[
        "relative min-w-0 border",
        "transition-all duration-150",
        "hover:brightness-110",
        "focus-visible:outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-primary",
        "focus-visible:ring-offset-2",
        "focus-visible:ring-offset-background",

        sizeClasses,

        INTENSITY_CLASSES[day.intensity],

        strongBackground && !annual
          ? "text-white"
          : "",

        selected
          ? "ring-2 ring-current ring-offset-2 ring-offset-background"
          : "",

        day.isToday && !selected
          ? "outline-1 outline-offset-2 outline-primary"
          : "",

        annual
          ? ""
          : "flex flex-col items-center justify-center",
      ].join(" ")}
    >
      {annual ? (
        <>
          {pending && (
            <span
              aria-hidden="true"
              className="absolute bottom-0.5 right-0.5 h-1 w-1 rounded-full bg-amber-400"
            />
          )}
        </>
      ) : (
        <>
          {tile && (
            <span className="text-xs font-medium opacity-80">
              {formatDate(day.date, locale, {
                weekday: "short",
              })}
            </span>
          )}

          <span
            className={[
              "font-semibold tabular-nums",

              tile
                ? "mt-1 text-2xl sm:text-3xl"
                : compact
                  ? "text-xs"
                  : "text-sm sm:text-lg",
            ].join(" ")}
          >
            {getDayNumber(day.date, locale)}
          </span>

          {!compact && (
            <span
              className={[
                "mt-1 font-medium tabular-nums",

                tile
                  ? "text-sm sm:text-base"
                  : "text-xs",
              ].join(" ")}
            >
              {formatPercentage(
                day.completionRate,
                locale
              )}
            </span>
          )}

          {tile && (
            <span className="mt-2 text-[10px] opacity-80 sm:text-xs">
              {getActivityLabel(day)}
            </span>
          )}

          {pending && (
            <Clock3
              aria-hidden="true"
              className={[
                "absolute right-1 top-1",
                "h-3 w-3",
                strongBackground
                  ? "text-white"
                  : "text-amber-500",
              ].join(" ")}
            />
          )}

          {complete && !compact && (
            <Check
              aria-hidden="true"
              className="absolute right-1 top-1 h-3 w-3"
            />
          )}
        </>
      )}
    </button>
  );
}

/* =========================================================
   Short reporting range
========================================================= */

function ShortCalendar({
  days,
  locale,
  selectedDate,
  onSelect,
}: CalendarLayoutProps) {
  return (
    <div
      role="group"
      aria-label="Daily completion tiles"
      onKeyDown={(event) =>
        handleCalendarKeyDown(
          event,
          days,
          selectedDate,
          onSelect,
          1
        )
      }
      className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
    >
      {days.map((day) => (
        <CalendarCell
          key={day.date}
          day={day}
          locale={locale}
          selected={day.date === selectedDate}
          onSelect={() => onSelect(day.date)}
          variant="tile"
        />
      ))}
    </div>
  );
}

/* =========================================================
   Continuous rolling calendar
========================================================= */

function RollingCalendar({
  days,
  locale,
  selectedDate,
  onSelect,
}: CalendarLayoutProps) {
  const weekdayLabels = useMemo(
    () => getWeekdayLabels(locale),
    [locale]
  );

  const cells = useMemo(() => {
    if (days.length === 0) {
      return [];
    }

    const leadingDays =
      getMondayBasedWeekday(days[0].date);

    const result: (
      HabitCompletionHeatmapDay | null
    )[] = [
      ...Array.from(
        { length: leadingDays },
        () => null
      ),
      ...days,
    ];

    const minimumCells = 35;

    while (
      result.length < minimumCells ||
      result.length % 7 !== 0
    ) {
      result.push(null);
    }

    return result;
  }, [days]);

  const firstDay = days[0];
  const lastDay = days.at(-1);

  const rangeLabel =
    firstDay && lastDay
      ? [
          formatDate(firstDay.date, locale, {
            month: "long",
            day: "numeric",
            year: "numeric",
          }),
          formatDate(lastDay.date, locale, {
            month: "long",
            day: "numeric",
            year: "numeric",
          }),
        ].join(" – ")
      : "";

  return (
    <div
      role="group"
      aria-label="Rolling daily completion calendar"
      onKeyDown={(event) =>
        handleCalendarKeyDown(
          event,
          days,
          selectedDate,
          onSelect,
          7
        )
      }
      className="min-w-0"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 shrink-0 text-primary" />

          <h3 className="text-sm font-semibold sm:text-base">
            Daily consistency
          </h3>
        </div>

        <p className="text-xs text-muted-foreground sm:text-sm">
          {rangeLabel}
        </p>
      </div>

      <div
        aria-hidden="true"
        className="mb-2 grid grid-cols-7 gap-1.5 sm:gap-2"
      >
        {weekdayLabels.map((label, index) => (
          <span
            key={index}
            className="text-center text-[10px] font-medium text-muted-foreground sm:text-xs"
          >
            {label}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {cells.map((day, index) => {
          if (!day) {
            const leadingDays =
              getMondayBasedWeekday(days[0].date);

            const outsideDate = parseDate(
              days[0].date
            );

            outsideDate.setUTCDate(
              outsideDate.getUTCDate() +
                index -
                leadingDays
            );

            const outsideDayLabel =
              new Intl.DateTimeFormat(locale, {
                day: "numeric",
                timeZone: "UTC",
              }).format(outsideDate);

            return (
              <div
                key={`empty-${index}`}
                aria-hidden="true"
                className="flex min-h-14 min-w-0 items-center justify-center rounded-lg border border-current/10 bg-current/[0.025] text-sm font-medium opacity-30 sm:min-h-16 sm:text-lg"
              >
                {outsideDayLabel}
              </div>
            );
          }

          const previousDay = cells[index - 1];

          const startsMonth =
            !previousDay ||
            previousDay.date.slice(0, 7) !==
              day.date.slice(0, 7);

          return (
            <div
              key={day.date}
              className="relative min-w-0"
            >
              <div className="[&>button]:h-full [&>button]:w-full">
                <CalendarCell
                  day={day}
                  locale={locale}
                  selected={day.date === selectedDate}
                  onSelect={() => onSelect(day.date)}
                  variant="month"
                />
              </div>

              {startsMonth && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1 top-0.5 rounded bg-background/90 px-1 py-0.5 text-[8px] font-semibold uppercase leading-none text-primary sm:left-2 sm:top-1 sm:text-[10px]"
                >
                  {formatDate(day.date, locale, {
                    month: "short",
                  })}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* =========================================================
   Monthly calendar
========================================================= */

interface MonthlyCalendarProps
  extends CalendarLayoutProps {
  compact: boolean;
}

function MonthlyCalendar({
  days,
  locale,
  selectedDate,
  onSelect,
  compact,
}: MonthlyCalendarProps) {
  const months = useMemo(
    () => buildCalendarMonths(days, locale),
    [days, locale]
  );

  const weekdayLabels = useMemo(
    () => getWeekdayLabels(locale),
    [locale]
  );

  return (
    <div
      role="group"
      aria-label="Monthly completion calendars"
      onKeyDown={(event) =>
        handleCalendarKeyDown(
          event,
          days,
          selectedDate,
          onSelect,
          7
        )
      }
      className={[
        "grid min-w-0 gap-6",

        compact
          ? "grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3"
          : "grid-cols-1 xl:grid-cols-2",
      ].join(" ")}
    >
      {months.map((month) => (
        <div
          key={month.key}
          className="min-w-0"
        >
          <h3 className="mb-4 text-sm font-semibold sm:text-base">
            {month.label}
          </h3>

          <div
            aria-hidden="true"
            className="mb-2 grid grid-cols-7 gap-1.5 sm:gap-2"
          >
            {weekdayLabels.map(
              (label, index) => (
                <span
                  key={index}
                  className="text-center text-[10px] font-medium text-muted-foreground sm:text-xs"
                >
                  {label}
                </span>
              )
            )}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {month.days.map((day, index) =>
              day ? (
                <CalendarCell
                  key={day.date}
                  day={day}
                  locale={locale}
                  selected={
                    day.date === selectedDate
                  }
                  onSelect={() =>
                    onSelect(day.date)
                  }
                  variant={
                    compact ? "compact" : "month"
                  }
                />
              ) : (
                <div
                  key={`empty-${index}`}
                  aria-hidden="true"
                  className={
                    compact
                      ? "aspect-square"
                      : "min-h-14 sm:min-h-20"
                  }
                />
              )
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/* =========================================================
   Annual activity heatmap
========================================================= */

function AnnualCalendar({
  days,
  locale,
  selectedDate,
  onSelect,
}: CalendarLayoutProps) {
  const weeks = useMemo(
    () => buildCalendarWeeks(days, locale),
    [days, locale]
  );

  const weekdayLabels = useMemo(
    () => getWeekdayLabels(locale),
    [locale]
  );

  function handleAnnualKeyDown(
    event: KeyboardEvent<HTMLDivElement>
  ) {
    const currentIndex = days.findIndex(
      (day) => day.date === selectedDate
    );

    if (currentIndex < 0) {
      return;
    }

    let nextIndex = currentIndex;

    switch (event.key) {
      case "ArrowLeft":
        nextIndex -= 7;
        break;

      case "ArrowRight":
        nextIndex += 7;
        break;

      case "ArrowUp":
        nextIndex -= 1;
        break;

      case "ArrowDown":
        nextIndex += 1;
        break;

      case "Home":
        nextIndex = 0;
        break;

      case "End":
        nextIndex = days.length - 1;
        break;

      default:
        return;
    }

    event.preventDefault();

    nextIndex = Math.max(
      0,
      Math.min(days.length - 1, nextIndex)
    );

    const nextDate = days[nextIndex].date;

    onSelect(nextDate);

    event.currentTarget
      .querySelector<HTMLButtonElement>(
        `[data-calendar-date="${nextDate}"]`
      )
      ?.focus();
  }

  return (
    <div className="flex min-w-0 gap-3">
      <div
        aria-hidden="true"
        className="shrink-0 pt-8"
      >
        <div className="grid grid-rows-7 gap-1">
          {weekdayLabels.map(
            (label, index) => (
              <span
                key={index}
                className="flex h-4 items-center text-[10px] text-muted-foreground sm:h-5 sm:text-xs"
              >
                {label}
              </span>
            )
          )}
        </div>
      </div>

      <div
        role="group"
        aria-label="Annual daily completion heatmap"
        onKeyDown={handleAnnualKeyDown}
        className="min-w-0 flex-1 overflow-x-auto pb-4"
      >
        <div className="flex w-max gap-1 px-1 py-1">
          {weeks.map((week) => (
            <div
              key={week.key}
              className="shrink-0"
            >
              <div
                aria-hidden="true"
                className="relative mb-2 h-5"
              >
                {week.monthLabel && (
                  <span className="absolute left-0 top-0 whitespace-nowrap text-xs font-medium text-muted-foreground">
                    {week.monthLabel}
                  </span>
                )}
              </div>

              <div className="grid grid-rows-7 gap-1">
                {week.days.map((day, index) =>
                  day ? (
                    <CalendarCell
                      key={day.date}
                      day={day}
                      locale={locale}
                      selected={
                        day.date === selectedDate
                      }
                      onSelect={() =>
                        onSelect(day.date)
                      }
                      variant="annual"
                    />
                  ) : (
                    <div
                      key={`empty-${index}`}
                      aria-hidden="true"
                      className="h-4 w-4 sm:h-5 sm:w-5"
                    />
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Compact summary
========================================================= */

function HeatmapSummary({
  heatmap,
  locale,
}: HabitCompletionHeatmapProps) {
  const numberFormatter =
    new Intl.NumberFormat(locale);

  const fullyCompletedDays =
    heatmap.days.filter(
      (day) =>
        day.completionRate === 100 &&
        day.pendingPeriods === 0
    ).length;

  const metrics = [
    {
      label: "Evaluated completion",

      value: formatPercentage(
        heatmap.completionRate,
        locale
      ),
    },

    {
      label: "Days with progress",

      value: numberFormatter.format(
        heatmap.completedDays
      ),
    },

    {
      label: "Fully completed days",

      value: numberFormatter.format(
        fullyCompletedDays
      ),
    },

    {
      label: "Evaluated days",

      value: `${numberFormatter.format(
        heatmap.eligibleDays
      )} / ${numberFormatter.format(
        heatmap.totalDays
      )}`,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5 border-b border-primary/15 pb-5 lg:grid-cols-4">
      {metrics.map((metric) => (
        <div
          key={metric.label}
          className="min-w-0"
        >
          <p className="text-2xl font-semibold tabular-nums text-primary sm:text-3xl">
            {metric.value}
          </p>

          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {metric.label}
          </p>
        </div>
      ))}
    </div>
  );
}

/* =========================================================
   Legend
========================================================= */

function HeatmapLegend() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={[
              "h-4 w-4 rounded border",
              INTENSITY_CLASSES.unavailable,
            ].join(" ")}
          />

          <span className="text-xs text-muted-foreground">
            Not evaluated
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Clock3 className="h-4 w-4 text-amber-500" />

          <span className="text-xs text-muted-foreground">
            In progress
          </span>
        </div>
      </div>

      <div
        role="group"
        aria-label="Completion intensity"
        className="flex items-center gap-1.5"
      >
        <span className="mr-1 text-xs text-muted-foreground">
          0%
        </span>

        {LEGEND_LEVELS.map((level) => (
          <span
            key={level}
            aria-hidden="true"
            className={[
              "h-4 w-4 rounded border",
              INTENSITY_CLASSES[level],
            ].join(" ")}
          />
        ))}

        <span className="ml-1 text-xs text-muted-foreground">
          100%
        </span>
      </div>
    </div>
  );
}

/* =========================================================
   Selected date details
========================================================= */

interface SelectedDayProps {
  day: HabitCompletionHeatmapDay;
  locale: string;
}

function SelectedDay({
  day,
  locale,
}: SelectedDayProps) {
  const numberFormatter =
    new Intl.NumberFormat(locale);

  const metrics = [
    {
      label: "Completed",
      value: day.completedPeriods,
      className: "text-primary",
    },

    {
      label: "Missed",
      value: day.missedPeriods,
      className: "",
    },

    {
      label: "Pending",
      value: day.pendingPeriods,
      className:
        day.pendingPeriods > 0
          ? "text-amber-500"
          : "",
    },

    {
      label: "Excluded",
      value: day.excludedPeriods,
      className: "text-muted-foreground",
    },
  ];

  return (
    <div
      aria-live="polite"
      className="rounded-xl bg-primary/[0.06] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-primary" />

            <h3 className="font-semibold">
              {formatDate(day.date, locale, {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </h3>

            {day.isToday && (
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                Today
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {getActivityLabel(day)}
          </p>
        </div>

        <div className="text-right">
          <p className="text-2xl font-semibold tabular-nums text-primary">
            {formatPercentage(
              day.completionRate,
              locale
            )}
          </p>

          <p className="text-xs text-muted-foreground">
            Evaluated completion
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="min-w-0"
          >
            <p
              className={[
                "text-xl font-semibold tabular-nums",
                metric.className,
              ].join(" ")}
            >
              {numberFormatter.format(
                metric.value
              )}
            </p>

            <p className="mt-0.5 text-xs text-muted-foreground">
              {metric.label}
            </p>
          </div>
        ))}
      </div>

      {day.pendingPeriods > 0 && (
        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />

          This day is still in progress.
          Pending habits are not included in
          the completion percentage.
        </p>
      )}
    </div>
  );
}

/* =========================================================
   Main component
========================================================= */

export default function HabitCompletionHeatmap({
  heatmap,
  locale,
}: HabitCompletionHeatmapProps) {
  const [selectedDate, setSelectedDate] =
    useState<DateKey | null>(null);

  const activeDay =
    heatmap.days.find(
      (day) => day.date === selectedDate
    ) ??
    heatmap.days.find(
      (day) => day.isToday
    ) ??
    heatmap.days.at(-1) ??
    null;

  const calendarProps: CalendarLayoutProps = {
    days: heatmap.days,
    locale,
    selectedDate: activeDay?.date ?? null,
    onSelect: setSelectedDate,
  };

  const shortRange = heatmap.totalDays <= 7;

  const rollingRange =
    heatmap.totalDays > 7 &&
    heatmap.totalDays <= 31;

  const monthlyRange =
    heatmap.totalDays > 31 &&
    heatmap.totalDays <= 92;

  return (
    <div className="min-w-0 space-y-5">
      <HeatmapSummary
        heatmap={heatmap}
        locale={locale}
      />

      <div className="min-w-0 space-y-5">
        {shortRange ? (
          <ShortCalendar {...calendarProps} />
        ) : rollingRange ? (
          <RollingCalendar {...calendarProps} />
        ) : monthlyRange ? (
          <MonthlyCalendar
            {...calendarProps}
            compact={true}
          />
        ) : (
          <AnnualCalendar {...calendarProps} />
        )}

        <HeatmapLegend />
      </div>

      {activeDay && (
        <SelectedDay
          day={activeDay}
          locale={locale}
        />
      )}

      {heatmap.eligibleDays === 0 && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Your calendar will fill in as your
          daily habit activity is evaluated.
        </p>
      )}

      <div className="flex items-start gap-2 border-t border-primary/10 pt-4">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />

        <p className="text-xs leading-relaxed text-muted-foreground">
          This calendar reflects daily habits.
          Weekly targets are included in your
          completion trends and streak statistics.
          Pending and excluded periods do not
          reduce completion percentages.
          Select a date to explore its activity.
        </p>
      </div>
    </div>
  );
}