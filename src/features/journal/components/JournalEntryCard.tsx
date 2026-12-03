"use client";

import {
  ArrowUpRight,
  CalendarDays,
  FileText,
  Star,
  Trash2,
} from "lucide-react";

import {
  getJournalEntryTitle,
  getJournalEntryPreview,
  getJournalCategoryLabel,
  getJournalMoodEmoji,
  getJournalMoodLabel,
} from "@/features/journal/utils/entries";

import {
  countJournalWords,
} from "@/features/journal/utils/statistics";

import type {
  JournalEntry,
} from "@/types/journal";

interface JournalEntryCardProps {
  entry: JournalEntry;
  locale?: string;
  disabled?: boolean;
  onOpen: (entry: JournalEntry) => void;
  onFavorite: (entry: JournalEntry) => void;
  onDelete: (entry: JournalEntry) => void;
}

export default function JournalEntryCard({
  entry,
  locale = "en-US",
  disabled = false,
  onOpen,
  onFavorite,
  onDelete,
}: JournalEntryCardProps) {
  const title = getJournalEntryTitle(entry);

  const preview = getJournalEntryPreview(
    entry.content
  );

  const wordCount = countJournalWords(
    entry.content
  );

  const formattedDate =
    new Intl.DateTimeFormat(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(
      new Date(
        `${entry.dateKey}T00:00:00.000Z`
      )
    );

  return (
    <article className="surface-card group relative flex min-w-0 flex-col p-5 transition-all duration-200 hover:border-primary/30 hover:shadow-md sm:p-6">
      {/* Metadata and actions */}

      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {entry.category && (
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              {getJournalCategoryLabel(
                entry.category
              )}
            </span>
          )}

          {entry.status === "draft" && (
            <span className="rounded-full bg-warning/10 px-3 py-1 text-xs font-medium text-warning">
              Draft
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={disabled}
            aria-label={
              entry.favorite
                ? "Remove from favorites"
                : "Add to favorites"
            }
            aria-pressed={entry.favorite}
            title={
              entry.favorite
                ? "Remove from favorites"
                : "Add to favorites"
            }
            onClick={() => onFavorite(entry)}
            className={`rounded-lg p-2 transition-colors disabled:opacity-50 ${
              entry.favorite
                ? "text-warning"
                : "text-muted hover:bg-surface-secondary hover:text-warning"
            }`}
          >
            <Star
              className="h-4 w-4"
              fill={
                entry.favorite
                  ? "currentColor"
                  : "none"
              }
            />
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-label={`Delete ${title}`}
            title="Delete entry"
            onClick={() => onDelete(entry)}
            className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Entry content */}

      <button
        type="button"
        disabled={disabled}
        onClick={() => onOpen(entry)}
        className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 break-words text-lg font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary sm:text-xl">
            {title}
          </h3>

          <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-primary" />
        </div>

        <p className="mt-3 line-clamp-3 break-words text-sm leading-relaxed text-muted">
          {preview}
        </p>
      </button>

      {/* Tags */}

      {entry.tags.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {entry.tags.slice(0, 4).map((tag) => (
            <span
              key={tag}
              className="max-w-full truncate rounded-md bg-surface-secondary px-2 py-1 text-xs text-muted"
            >
              #{tag}
            </span>
          ))}

          {entry.tags.length > 4 && (
            <span className="px-1 py-1 text-xs text-muted">
              +{entry.tags.length - 4}
            </span>
          )}
        </div>
      )}

      {/* Footer */}

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />

          {formattedDate}
        </span>

        <span className="inline-flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5" />

          {new Intl.NumberFormat(locale).format(
            wordCount
          )}{" "}
          {wordCount === 1 ? "word" : "words"}
        </span>

        {entry.mood && (
          <span
            className="inline-flex items-center gap-1.5"
            title={getJournalMoodLabel(entry.mood)}
          >
            <span className="text-base">
              {getJournalMoodEmoji(entry.mood)}
            </span>

            {getJournalMoodLabel(entry.mood)}
          </span>
        )}
      </div>
    </article>
  );
}