import type {
  JournalEntry,
  JournalFilters,
  JournalSortOrder,
} from "@/types/journal";

/* =========================================================
   Search normalization
========================================================= */

function normalizeSearchText(
  value: string
): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/* =========================================================
   Search matching
========================================================= */

export function journalEntryMatchesSearch(
  entry: JournalEntry,
  search: string
): boolean {
  const normalizedSearch =
    normalizeSearchText(search);

  if (!normalizedSearch) {
    return true;
  }

  const searchableContent =
    normalizeSearchText(
      [
        entry.title,
        entry.content,
        entry.category ?? "",
        entry.mood ?? "",
        entry.promptText ?? "",
        ...entry.tags,
      ].join(" ")
    );

  const searchTerms =
    normalizedSearch.split(/\s+/);

  return searchTerms.every(
    (term) =>
      searchableContent.includes(term)
  );
}

/* =========================================================
   Sort journal entries
========================================================= */

export function sortJournalEntries(
  entries: JournalEntry[],
  sortOrder: JournalSortOrder
): JournalEntry[] {
  return [...entries].sort(
    (first, second) => {
      if (
        sortOrder === "recently-edited"
      ) {
        return (
          second.updatedAt.localeCompare(
            first.updatedAt
          ) ||
          second.id.localeCompare(first.id)
        );
      }

      if (sortOrder === "oldest") {
        return (
          first.dateKey.localeCompare(
            second.dateKey
          ) ||
          first.createdAt.localeCompare(
            second.createdAt
          ) ||
          first.id.localeCompare(second.id)
        );
      }

      return (
        second.dateKey.localeCompare(
          first.dateKey
        ) ||
        second.createdAt.localeCompare(
          first.createdAt
        ) ||
        second.id.localeCompare(first.id)
      );
    }
  );
}

/* =========================================================
   Filter journal entries
========================================================= */

export function filterJournalEntries(
  entries: JournalEntry[],
  filters: JournalFilters
): JournalEntry[] {
  const filteredEntries = entries.filter(
    (entry) => {
      if (
        filters.category !== "all" &&
        entry.category !== filters.category
      ) {
        return false;
      }

      if (
        filters.mood !== "all" &&
        entry.mood !== filters.mood
      ) {
        return false;
      }

      if (
        filters.status !== "all" &&
        entry.status !== filters.status
      ) {
        return false;
      }

      if (
        filters.favoritesOnly &&
        !entry.favorite
      ) {
        return false;
      }

      if (
        filters.startDate &&
        entry.dateKey < filters.startDate
      ) {
        return false;
      }

      if (
        filters.endDate &&
        entry.dateKey > filters.endDate
      ) {
        return false;
      }

      return journalEntryMatchesSearch(
        entry,
        filters.search
      );
    }
  );

  return sortJournalEntries(
    filteredEntries,
    filters.sortOrder
  );
}

/* =========================================================
   Active filter detection
========================================================= */

export function hasActiveJournalFilters(
  filters: JournalFilters
): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.category !== "all" ||
    filters.mood !== "all" ||
    filters.status !== "all" ||
    filters.favoritesOnly ||
    filters.startDate !== null ||
    filters.endDate !== null ||
    filters.sortOrder !== "newest"
  );
}

/* =========================================================
   Monthly entry groups
========================================================= */

export interface JournalMonthGroup {
  monthKey: string;
  label: string;
  entries: JournalEntry[];
}

export function groupJournalEntriesByMonth(
  entries: JournalEntry[],
  locale = "en-US"
): JournalMonthGroup[] {
  const groups = new Map<
    string,
    JournalMonthGroup
  >();

  const formatter = new Intl.DateTimeFormat(
    locale,
    {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }
  );

  for (const entry of entries) {
    const monthKey =
      entry.dateKey.slice(0, 7);

    const existingGroup =
      groups.get(monthKey);

    if (existingGroup) {
      existingGroup.entries.push(entry);

      continue;
    }

    const date = new Date(
      `${monthKey}-01T00:00:00.000Z`
    );

    groups.set(monthKey, {
      monthKey,

      label: formatter.format(date),

      entries: [entry],
    });
  }

  return Array.from(groups.values());
}