"use client";

import {
  CalendarDays,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";

import JournalEntryCard from "./JournalEntryCard";
import JournalEmptyState from "./JournalEmptyState";

import {
  hasActiveJournalFilters,
} from "@/features/journal/utils/filtering";

import type {
  JournalEntry,
  JournalFilters,
} from "@/types/journal";

interface JournalEntryListProps {
  entries: JournalEntry[];
  filters: JournalFilters;
  totalEntries: number;

  locale?: string;
  loading?: boolean;
  disabled?: boolean;

  matchingCount?: number;
  hasMore?: boolean;
  remainingEntries?: number;
  calendarView?: boolean;
  selectedDateLabel?: string;

  onLoadMore?: () => void;

  onOpen: (entry: JournalEntry) => void;
  onFavorite: (entry: JournalEntry) => void;
  onDelete: (entry: JournalEntry) => void;
  onNewEntry: () => void;
  onResetFilters: () => void;
}

function JournalLoadingCard() {
  return (
    <div
      aria-hidden="true"
      className="surface-card animate-pulse space-y-4 p-6"
    >
      <div className="flex justify-between">
        <div className="h-6 w-28 rounded-full bg-surface-secondary" />

        <div className="h-6 w-12 rounded-lg bg-surface-secondary" />
      </div>

      <div className="h-6 w-3/4 rounded-lg bg-surface-secondary" />

      <div className="space-y-2">
        <div className="h-4 w-full rounded bg-surface-secondary" />

        <div className="h-4 w-5/6 rounded bg-surface-secondary" />

        <div className="h-4 w-2/3 rounded bg-surface-secondary" />
      </div>

      <div className="border-t border-border pt-4">
        <div className="h-4 w-1/2 rounded bg-surface-secondary" />
      </div>
    </div>
  );
}

export default function JournalEntryList({
  entries,
  filters,
  totalEntries,

  locale = "en-US",
  loading = false,
  disabled = false,

  matchingCount = entries.length,
  hasMore = false,
  remainingEntries = 0,
  calendarView = false,
  selectedDateLabel,

  onLoadMore,

  onOpen,
  onFavorite,
  onDelete,
  onNewEntry,
  onResetFilters,
}: JournalEntryListProps) {
  /* -------------------------------------------------------
     Loading state
  ------------------------------------------------------- */

  if (loading && entries.length === 0) {
    return (
      <section
        aria-label="Loading journal entries"
        aria-busy="true"
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        {Array.from({ length: 6 }).map(
          (_, index) => (
            <JournalLoadingCard key={index} />
          )
        )}
      </section>
    );
  }

  /* -------------------------------------------------------
     Empty calendar date
  ------------------------------------------------------- */

  if (calendarView && entries.length === 0) {
    return (
      <div className="surface-card flex flex-col items-center px-6 py-12 text-center">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <CalendarDays className="h-8 w-8" />
        </div>

        <h3 className="text-lg font-semibold text-foreground">
          No matching entries for this day
        </h3>

        {selectedDateLabel && (
          <p className="mt-2 text-sm font-medium text-primary">
            {selectedDateLabel}
          </p>
        )}

        <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
          Select another date on the calendar
          or adjust your search filters.
        </p>

        {hasActiveJournalFilters(filters) && (
          <button
            type="button"
            onClick={onResetFilters}
            className="button-secondary mt-5"
          >
            Clear filters
          </button>
        )}
      </div>
    );
  }

  /* -------------------------------------------------------
     Empty history
  ------------------------------------------------------- */

  if (entries.length === 0) {
    const hasSearchFilters =
      hasActiveJournalFilters({
        ...filters,
        favoritesOnly: false,
      });

    const variant =
      totalEntries === 0
        ? "empty"
        : hasSearchFilters
          ? "filtered"
          : filters.favoritesOnly
            ? "favorites"
            : "empty";

    return (
      <JournalEmptyState
        variant={variant}
        onNewEntry={onNewEntry}
        onResetFilters={onResetFilters}
      />
    );
  }

  /* -------------------------------------------------------
     Entry cards
  ------------------------------------------------------- */

  return (
    <section
      aria-label="Journal history"
      aria-busy={loading}
      className="space-y-5"
    >
      {calendarView && selectedDateLabel && (
        <div className="flex flex-wrap items-center gap-3">
          <CalendarDays className="h-5 w-5 shrink-0 text-primary" />

          <h3 className="font-semibold text-foreground">
            {selectedDateLabel}
          </h3>

          <span className="text-sm text-muted">
            {matchingCount}{" "}
            {matchingCount === 1
              ? "entry"
              : "entries"}
          </span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {entries.map((entry) => (
          <JournalEntryCard
            key={entry.id}
            entry={entry}
            locale={locale}
            disabled={disabled || loading}
            onOpen={onOpen}
            onFavorite={onFavorite}
            onDelete={onDelete}
          />
        ))}
      </div>

      {/* History count and incremental loading */}

      <div className="flex flex-col items-center gap-4 border-t border-border pt-5">
        <p
          aria-live="polite"
          className="text-sm text-muted"
        >
          Showing{" "}
          <span className="font-medium text-foreground">
            {entries.length}
          </span>{" "}
          of{" "}
          <span className="font-medium text-foreground">
            {matchingCount}
          </span>{" "}
          {matchingCount === 1
            ? "entry"
            : "entries"}
        </p>

        {hasMore && onLoadMore && (
          <button
            type="button"
            disabled={loading}
            onClick={onLoadMore}
            className="button-secondary inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            Load more

            <span className="text-xs text-muted">
              ({Math.min(6, remainingEntries)})
            </span>

            <ChevronDown className="h-4 w-4" />
          </button>
        )}

        {loading && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 text-sm text-muted"
          >
            <LoaderCircle className="h-4 w-4 animate-spin" />

            Synchronizing journal...
          </div>
        )}
      </div>
    </section>
  );
}