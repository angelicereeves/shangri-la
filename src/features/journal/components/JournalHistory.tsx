"use client";

import {
  LoaderCircle,
  RefreshCw,
} from "lucide-react";

import JournalHistoryTabs from "./JournalHistoryTabs";
import JournalToolbar from "./JournalToolbar";
import JournalCalendar from "./JournalCalendar";
import JournalEntryList from "./JournalEntryList";

import {
  formatJournalCalendarDate,
} from "@/features/journal/utils/calendar";

import type {
  useJournalHistory,
} from "@/features/journal/hooks/useJournalHistory";

import type { DateKey } from "@/types/common";
import type { JournalEntry } from "@/types/journal";

interface JournalHistoryProps {
  history: ReturnType<typeof useJournalHistory>;

  entries: JournalEntry[];
  today: DateKey;
  locale?: string;

  loading?: boolean;
  disabled?: boolean;
  refreshDisabled?: boolean;
  collectionError?: string | null;

  onRefresh: () => void;
  onOpen: (entry: JournalEntry) => void;
  onFavorite: (entry: JournalEntry) => void;
  onDelete: (entry: JournalEntry) => void;
  onNewEntry: () => void;
}

export default function JournalHistory({
  history,
  entries,
  today,
  locale = "en-US",

  loading = false,
  disabled = false,
  refreshDisabled = false,
  collectionError = null,

  onRefresh,
  onOpen,
  onFavorite,
  onDelete,
  onNewEntry,
}: JournalHistoryProps) {
  const calendarView =
    history.view === "calendar";

  const selectedDateLabel =
    formatJournalCalendarDate(
      history.selectedDate,
      locale
    );

  function handleResetList() {
    if (history.view === "favorites") {
      history.resetHistory();
      return;
    }

    history.resetFilters();
  }

  return (
    <section className="space-y-5 sm:space-y-6">
      {/* History heading */}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Your journal
          </h2>

          <p className="mt-1 text-sm text-muted">
            Revisit your thoughts, memories and reflections.
          </p>
        </div>

        <button
          type="button"
          disabled={loading || refreshDisabled}
          onClick={onRefresh}
          className="inline-flex items-center gap-2 text-xs font-medium text-muted transition-colors hover:text-primary disabled:opacity-50"
        >
          {loading ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}

          {loading
            ? "Synchronizing..."
            : "Refresh journal"}
        </button>
      </div>

      {/* History navigation */}

      <JournalHistoryTabs
        view={history.view}
        totalEntries={history.totalEntries}
        favoriteCount={history.favoriteCount}
        onChange={history.changeView}
      />

      {/* Search and filters */}

      <JournalToolbar
        filters={history.filters}
        totalEntries={history.totalEntries}
        favoriteEntries={history.favoriteCount}
        matchingEntries={history.matchingCount}
        onChange={history.changeFilters}
        onReset={history.resetFilters}
      />

      {/* Calendar */}

      {calendarView && (
        <JournalCalendar
          entries={entries}
          summaries={history.calendarSummaries}
          today={today}
          selectedDate={history.selectedDate}
          visibleMonth={history.visibleMonth}
          locale={locale}
          loading={loading}
          onSelectDate={history.selectDate}
          onChangeMonth={history.changeMonth}
          onPreviousMonth={history.previousMonth}
          onNextMonth={history.nextMonth}
          onToday={history.goToToday}
        />
      )}

      {/* Entry cards */}

      {(!collectionError || entries.length > 0) && (
        <JournalEntryList
          entries={history.visibleEntries}
          filters={history.filters}
          totalEntries={history.totalEntries}
          locale={locale}
          loading={loading}
          disabled={disabled}
          matchingCount={history.currentCount}
          hasMore={history.hasMore}
          remainingEntries={history.remainingEntries}
          calendarView={calendarView}
          selectedDateLabel={
            calendarView
              ? selectedDateLabel
              : undefined
          }
          onLoadMore={history.loadMore}
          onOpen={onOpen}
          onFavorite={onFavorite}
          onDelete={onDelete}
          onNewEntry={onNewEntry}
          onResetFilters={handleResetList}
        />
      )}
    </section>
  );
}