import type { DateKey } from "@/types/common";
import type { JournalEntry } from "@/types/journal";

export interface JournalCalendarDay {
  dateKey: DateKey;
  day: number;
  isCurrentMonth: boolean;
}

export interface JournalCalendarDaySummary {
  totalEntries: number;
  completedEntries: number;
  draftEntries: number;
  favoriteEntries: number;
}

export function getJournalMonthKey(
  dateKey: DateKey
): string {
  return dateKey.slice(0, 7);
}

export function shiftJournalMonth(
  monthKey: string,
  amount: number
): string {
  const date = new Date(
    `${monthKey}-01T00:00:00.000Z`
  );

  date.setUTCMonth(
    date.getUTCMonth() + amount
  );

  return date.toISOString().slice(0, 7);
}

export function formatJournalMonth(
  monthKey: string,
  locale = "en-US"
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    calendar: "gregory",
    timeZone: "UTC",
  }).format(
    new Date(`${monthKey}-01T00:00:00.000Z`)
  );
}

export function formatJournalCalendarDate(
  dateKey: DateKey,
  locale = "en-US"
): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    calendar: "gregory",
    timeZone: "UTC",
  }).format(
    new Date(`${dateKey}T00:00:00.000Z`)
  );
}

export function getJournalWeekdayLabels(
  locale = "en-US"
): string[] {
  const formatter = new Intl.DateTimeFormat(
    locale,
    {
      weekday: "short",
      timeZone: "UTC",
    }
  );

  // January 4, 2021 was a Monday.
  const monday = new Date(
    "2021-01-04T00:00:00.000Z"
  );

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);

    date.setUTCDate(
      monday.getUTCDate() + index
    );

    return formatter.format(date);
  });
}

export function getJournalCalendarDays(
  monthKey: string
): JournalCalendarDay[] {
  const firstDay = new Date(
    `${monthKey}-01T00:00:00.000Z`
  );

  // Convert Sunday-first indexing to Monday-first.
  const offset =
    (firstDay.getUTCDay() + 6) % 7;

  const calendarStart = new Date(firstDay);

  calendarStart.setUTCDate(
    firstDay.getUTCDate() - offset
  );

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarStart);

    date.setUTCDate(
      calendarStart.getUTCDate() + index
    );

    const dateKey = date
      .toISOString()
      .slice(0, 10);

    return {
      dateKey,
      day: date.getUTCDate(),
      isCurrentMonth:
        getJournalMonthKey(dateKey) === monthKey,
    };
  });
}

export function getJournalCalendarSummaries(
  entries: JournalEntry[]
): Map<DateKey, JournalCalendarDaySummary> {
  const summaries = new Map<
    DateKey,
    JournalCalendarDaySummary
  >();

  for (const entry of entries) {
    const summary =
      summaries.get(entry.dateKey) ?? {
        totalEntries: 0,
        completedEntries: 0,
        draftEntries: 0,
        favoriteEntries: 0,
      };

    summary.totalEntries += 1;

    if (entry.status === "published") {
      summary.completedEntries += 1;
    } else {
      summary.draftEntries += 1;
    }

    if (entry.favorite) {
      summary.favoriteEntries += 1;
    }

    summaries.set(entry.dateKey, summary);
  }

  return summaries;
}

export function getJournalCalendarYears(
  entries: JournalEntry[],
  today: DateKey,
  visibleMonth: string
): number[] {
  const years = [
    Number(today.slice(0, 4)),
    Number(visibleMonth.slice(0, 4)),
    ...entries.map((entry) =>
      Number(entry.dateKey.slice(0, 4))
    ),
  ];

  const firstYear = Math.min(...years);
  const lastYear = Math.max(...years);

  return Array.from(
    { length: lastYear - firstYear + 1 },
    (_, index) => firstYear + index
  ).reverse();
}