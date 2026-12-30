import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

export interface UpcomingRelationshipDate {
  id: string;
  relationshipId: string;
  relationshipName: string;
  label: string;
  date: string;
  daysUntil: number;
  color: string | null;
  kind: "anniversary" | "important-date";
}

const DAY_MS = 86_400_000;

function parseDateKey(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return date;
}

function annualOccurrence(
  original: Date,
  year: number,
): Date {
  const month = original.getUTCMonth();
  const day = original.getUTCDate();

  const result = new Date(
    Date.UTC(year, month, day),
  );

  // February 29 is observed on February 28
  // during non-leap years.
  if (result.getUTCMonth() !== month) {
    return new Date(
      Date.UTC(year, month + 1, 0),
    );
  }

  return result;
}

export function nextRelationshipDate(
  value: string,
  repeatsAnnually: boolean,
  todayKey: string,
): { date: string; daysUntil: number } | null {
  const original = parseDateKey(value);
  const today = parseDateKey(todayKey);

  if (!original || !today) return null;

  let occurrence = original;

  if (repeatsAnnually && original < today) {
    occurrence = annualOccurrence(
      original,
      today.getUTCFullYear(),
    );

    if (occurrence < today) {
      occurrence = annualOccurrence(
        original,
        today.getUTCFullYear() + 1,
      );
    }
  }

  if (occurrence < today) return null;

  return {
    date: occurrence.toISOString().slice(0, 10),
    daysUntil: Math.round(
      (occurrence.getTime() - today.getTime()) /
        DAY_MS,
    ),
  };
}

export function getUpcomingRelationshipDates(
  records: readonly RelationshipRecord[],
  todayKey: string,
): UpcomingRelationshipDate[] {
  const upcoming: UpcomingRelationshipDate[] = [];

  for (const record of records) {
    if (record.status !== "active") continue;

    if (record.startDate) {
      const occurrence = nextRelationshipDate(
        record.startDate,
        true,
        todayKey,
      );

      if (occurrence) {
        upcoming.push({
          id: `${record.id}:anniversary`,
          relationshipId: record.id,
          relationshipName: record.name,
          label: "Relationship anniversary",
          color: record.color,
          kind: "anniversary",
          ...occurrence,
        });
      }
    }

    for (const importantDate of record.importantDates) {
      const occurrence = nextRelationshipDate(
        importantDate.date,
        importantDate.repeatsAnnually,
        todayKey,
      );

      if (!occurrence) continue;

      upcoming.push({
        id: `${record.id}:date:${importantDate.id}`,
        relationshipId: record.id,
        relationshipName: record.name,
        label: importantDate.label,
        color: record.color,
        kind: "important-date",
        ...occurrence,
      });
    }
  }

  return upcoming.sort(
    (left, right) =>
      left.daysUntil - right.daysUntil ||
      left.label.localeCompare(right.label) ||
      left.id.localeCompare(right.id),
  );
}

export function formatDaysUntil(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

export function formatOverviewDate(
  date: string,
  locale?: string,
): string {
  const parsed = parseDateKey(date);

  if (!parsed) return date;

  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}
