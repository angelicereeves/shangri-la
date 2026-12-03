import type { DateKey } from "@/types/common";

import type {
  JournalEntry,
  JournalStatistics,
} from "@/types/journal";

/* =========================================================
   Word counting
========================================================= */

export function countJournalWords(
  content: string
): number {
  const normalized = content.trim();

  if (!normalized) {
    return 0;
  }

  return normalized.split(/\s+/u).length;
}

/* =========================================================
   Calendar date arithmetic
========================================================= */

export function shiftJournalDate(
  dateKey: DateKey,
  days: number
): DateKey {
  const date = new Date(
    `${dateKey}T00:00:00.000Z`
  );

  date.setUTCDate(
    date.getUTCDate() + days
  );

  return date.toISOString().slice(0, 10);
}

/* =========================================================
   Unique writing dates
========================================================= */

export function getJournalWritingDates(
  entries: JournalEntry[]
): DateKey[] {
  return Array.from(
    new Set(
      entries
        .filter(
          (entry) =>
            entry.status === "published" &&
            entry.content.trim().length > 0
        )
        .map((entry) => entry.dateKey)
    )
  ).sort();
}

/* =========================================================
   Current writing streak
========================================================= */

export function calculateCurrentJournalStreak(
  writingDates: DateKey[],
  today: DateKey
): number {
  const dates = new Set(writingDates);

  let currentDate = today;

  if (!dates.has(currentDate)) {
    currentDate = shiftJournalDate(
      currentDate,
      -1
    );
  }

  let streak = 0;

  while (dates.has(currentDate)) {
    streak += 1;

    currentDate = shiftJournalDate(
      currentDate,
      -1
    );
  }

  return streak;
}

/* =========================================================
   Longest writing streak
========================================================= */

export function calculateLongestJournalStreak(
  writingDates: DateKey[]
): number {
  const sortedDates = Array.from(
    new Set(writingDates)
  ).sort();

  let longestStreak = 0;
  let currentStreak = 0;

  let previousDate: DateKey | null = null;

  for (const date of sortedDates) {
    const consecutive =
      previousDate !== null &&
      shiftJournalDate(previousDate, 1) === date;

    currentStreak = consecutive
      ? currentStreak + 1
      : 1;

    longestStreak = Math.max(
      longestStreak,
      currentStreak
    );

    previousDate = date;
  }

  return longestStreak;
}

/* =========================================================
   Complete journal statistics
========================================================= */

export function calculateJournalStatistics(
  entries: JournalEntry[],
  today: DateKey
): JournalStatistics {
  const publishedEntries = entries.filter(
    (entry) => entry.status === "published"
  );

  const draftEntries = entries.filter(
    (entry) => entry.status === "draft"
  );

  const favoriteEntries = entries.filter(
    (entry) => entry.favorite
  );

  const totalWords = publishedEntries.reduce(
    (total, entry) =>
      total + countJournalWords(entry.content),
    0
  );

  const writingDates =
    getJournalWritingDates(
      publishedEntries
    ).filter((date) => date <= today);

  return {
    totalEntries: entries.length,

    publishedEntries:
      publishedEntries.length,

    draftEntries:
      draftEntries.length,

    favoriteEntries:
      favoriteEntries.length,

    totalWords,

    averageWords:
      publishedEntries.length > 0
        ? Math.round(
            totalWords /
              publishedEntries.length
          )
        : 0,

    currentStreak:
      calculateCurrentJournalStreak(
        writingDates,
        today
      ),

    longestStreak:
      calculateLongestJournalStreak(
        writingDates
      ),

    lastEntryDate:
      writingDates.length > 0
        ? writingDates[
            writingDates.length - 1
          ]
        : null,
  };
}