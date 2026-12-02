"use client";

import { useId } from "react";

import {
  Search,
  X,
  SlidersHorizontal,
  ArrowDownUp,
} from "lucide-react";

import type {
  ScheduleTemplateType,
} from "@/types/schedule";

import type {
  ScheduleTemplateArchiveFilter,
  ScheduleTemplateSort,
} from "@/features/schedule/hooks/useScheduleTemplates";

import {
  TEMPLATE_TYPE_OPTIONS,
  TEMPLATE_ARCHIVE_OPTIONS,
  TEMPLATE_SORT_OPTIONS,
} from "@/features/schedule/utils/templateOptions";

/* =========================================================
   Component types
========================================================= */

interface TemplateToolbarProps {
  search: string;

  type: ScheduleTemplateType | "all";

  archiveFilter: ScheduleTemplateArchiveFilter;

  sort: ScheduleTemplateSort;

  resultCount: number;

  onSearchChange: (search: string) => void;

  onTypeChange: (
    type: ScheduleTemplateType | "all"
  ) => void;

  onArchiveFilterChange: (
    filter: ScheduleTemplateArchiveFilter
  ) => void;

  onSortChange: (
    sort: ScheduleTemplateSort
  ) => void;

  onClearFilters: () => void;
}

/* =========================================================
   Shared styles
========================================================= */

const SELECT_CLASS_NAME =
  "min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";

/* =========================================================
   Template toolbar
========================================================= */

export default function TemplateToolbar({
  search,
  type,
  archiveFilter,
  sort,
  resultCount,
  onSearchChange,
  onTypeChange,
  onArchiveFilterChange,
  onSortChange,
  onClearFilters,
}: TemplateToolbarProps) {
  const id = useId();

  const hasFilters =
    Boolean(search.trim()) ||
    type !== "all" ||
    archiveFilter !== "active" ||
    sort !== "recent";

  return (
    <section
      aria-label="Template filters"
      className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5"
    >
      {/* Search and archive filters */}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-center">

        {/* Search */}

        <div className="relative min-w-0 flex-1">
          <Search
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          />

          <input
            type="search"
            value={search}
            onChange={(event) =>
              onSearchChange(event.target.value)
            }
            aria-label="Search schedule templates"
            placeholder="Search your templates..."
            className="min-h-12 w-full rounded-xl border border-border bg-background py-3 pl-11 pr-11 text-sm text-foreground placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
          />

          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground"
            >
              <X
                size={17}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {/* Archive filters */}

        <div
          role="group"
          aria-label="Template archive status"
          className="grid grid-cols-3 gap-1 rounded-xl bg-surface-secondary p-1"
        >
          {TEMPLATE_ARCHIVE_OPTIONS.map((option) => {
            const selected =
              archiveFilter === option.value;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  onArchiveFilterChange(option.value)
                }
                className={`min-h-11 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${
                  selected
                    ? "bg-surface text-primary shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Additional filters */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">

        {/* Template type */}

        <div className="min-w-0 space-y-2">
          <label
            htmlFor={`${id}-type`}
            className="flex items-center gap-2 text-xs font-semibold text-muted"
          >
            <SlidersHorizontal
              size={14}
              aria-hidden="true"
            />

            Template type
          </label>

          <select
            id={`${id}-type`}
            value={type}
            onChange={(event) =>
              onTypeChange(
                event.target.value as
                  | ScheduleTemplateType
                  | "all"
              )
            }
            className={SELECT_CLASS_NAME}
          >
            <option value="all">
              All template types
            </option>

            {TEMPLATE_TYPE_OPTIONS.map((option) => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {/* Sorting */}

        <div className="min-w-0 space-y-2">
          <label
            htmlFor={`${id}-sort`}
            className="flex items-center gap-2 text-xs font-semibold text-muted"
          >
            <ArrowDownUp
              size={14}
              aria-hidden="true"
            />

            Sort by
          </label>

          <select
            id={`${id}-sort`}
            value={sort}
            onChange={(event) =>
              onSortChange(
                event.target.value as ScheduleTemplateSort
              )
            }
            className={SELECT_CLASS_NAME}
          >
            {TEMPLATE_SORT_OPTIONS.map((option) => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results and reset */}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-muted"
        >
          Showing{" "}
          <span className="font-semibold text-foreground">
            {resultCount}
          </span>{" "}
          {resultCount === 1
            ? "template"
            : "templates"}
        </p>

        {hasFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
          >
            <X
              size={14}
              aria-hidden="true"
            />

            Reset filters
          </button>
        )}
      </div>
    </section>
  );
}