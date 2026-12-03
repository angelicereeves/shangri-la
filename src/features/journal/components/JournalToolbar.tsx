"use client";

import { useState } from "react";

import {
  Search,
  SlidersHorizontal,
  X,
  RotateCcw,
} from "lucide-react";

import {
  JOURNAL_CATEGORY_OPTIONS,
  JOURNAL_MOOD_OPTIONS,
} from "@/config/journal";

import {
  hasActiveJournalFilters,
} from "@/features/journal/utils/filtering";

import type {
  JournalFilters,
} from "@/types/journal";

interface JournalToolbarProps {
  filters: JournalFilters;
  totalEntries: number;
  favoriteEntries: number;
  matchingEntries: number;
  onChange: (filters: JournalFilters) => void;
  onReset: () => void;
}

export default function JournalToolbar({
  filters,
  matchingEntries,
  onChange,
  onReset,
}: JournalToolbarProps) {
  const [showFilters, setShowFilters] =
    useState(false);

  const hasFilters = hasActiveJournalFilters({
    ...filters,
    favoritesOnly: false,
  });

  function updateFilter<
    K extends keyof JournalFilters
  >(
    key: K,
    value: JournalFilters[K]
  ) {
    onChange({
      ...filters,
      [key]: value,
    });
  }

  return (
    <section className="space-y-4">
      {/* Search and sorting */}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

          <input
            type="search"
            aria-label="Search journal entries"
            value={filters.search}
            onChange={(event) =>
              updateFilter(
                "search",
                event.target.value
              )
            }
            placeholder="Search titles, thoughts, tags..."
            className="input-field w-full pl-11 pr-11"
          />

          {filters.search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() =>
                updateFilter("search", "")
              }
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          aria-label="Sort journal entries"
          value={filters.sortOrder}
          onChange={(event) =>
            updateFilter(
              "sortOrder",
              event.target.value as JournalFilters["sortOrder"]
            )
          }
          className="input-field sm:w-44"
        >
          <option value="newest">
            Newest first
          </option>

          <option value="oldest">
            Oldest first
          </option>

          <option value="recently-edited">
            Recently edited
          </option>
        </select>

        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls="journal-filter-panel"
          onClick={() =>
            setShowFilters((previous) => !previous)
          }
          className={`button-secondary inline-flex items-center justify-center gap-2 ${
            showFilters || hasFilters
              ? "border-primary text-primary"
              : ""
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />

          Filters

          {hasFilters && (
            <span className="h-2 w-2 rounded-full bg-primary" />
          )}
        </button>
      </div>

      {/* Expanded filters */}

      {showFilters && (
        <div
          id="journal-filter-panel"
          className="surface-card space-y-5 p-5 sm:p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-2">
              <span className="field-label">
                Category
              </span>

              <select
                value={filters.category}
                onChange={(event) =>
                  updateFilter(
                    "category",
                    event.target.value as JournalFilters["category"]
                  )
                }
                className="input-field w-full"
              >
                <option value="all">
                  All categories
                </option>

                {JOURNAL_CATEGORY_OPTIONS.map(
                  (category) => (
                    <option
                      key={category.value}
                      value={category.value}
                    >
                      {category.label}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="space-y-2">
              <span className="field-label">
                Mood
              </span>

              <select
                value={filters.mood}
                onChange={(event) =>
                  updateFilter(
                    "mood",
                    event.target.value as JournalFilters["mood"]
                  )
                }
                className="input-field w-full"
              >
                <option value="all">
                  All moods
                </option>

                {JOURNAL_MOOD_OPTIONS.map(
                  (mood) => (
                    <option
                      key={mood.value}
                      value={mood.value}
                    >
                      {mood.emoji} {mood.label}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="space-y-2">
              <span className="field-label">
                Status
              </span>

              <select
                value={filters.status}
                onChange={(event) =>
                  updateFilter(
                    "status",
                    event.target.value as JournalFilters["status"]
                  )
                }
                className="input-field w-full"
              >
                <option value="all">
                  All entries
                </option>

                <option value="published">
                  Completed
                </option>

                <option value="draft">
                  Drafts
                </option>
              </select>
            </label>

            <label className="space-y-2">
              <span className="field-label">
                From date
              </span>

              <input
                type="date"
                value={filters.startDate ?? ""}
                max={filters.endDate ?? undefined}
                onChange={(event) =>
                  updateFilter(
                    "startDate",
                    event.target.value || null
                  )
                }
                className="input-field w-full"
              />
            </label>

            <label className="space-y-2">
              <span className="field-label">
                To date
              </span>

              <input
                type="date"
                value={filters.endDate ?? ""}
                min={filters.startDate ?? undefined}
                onChange={(event) =>
                  updateFilter(
                    "endDate",
                    event.target.value || null
                  )
                }
                className="input-field w-full"
              />
            </label>
          </div>
        </div>
      )}

      {/* Search results and reset */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          aria-live="polite"
          className="text-sm text-muted"
        >
          {matchingEntries}{" "}
          {matchingEntries === 1
            ? "matching entry"
            : "matching entries"}
        </p>

        {hasFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" />

            Reset filters
          </button>
        )}
      </div>
    </section>
  );
}