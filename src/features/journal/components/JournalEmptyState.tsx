"use client";

import {
  BookOpen,
  PenLine,
  SearchX,
  Star,
} from "lucide-react";

type JournalEmptyStateVariant =
  | "empty"
  | "filtered"
  | "favorites";

interface JournalEmptyStateProps {
  variant?: JournalEmptyStateVariant;
  onNewEntry: () => void;
  onResetFilters?: () => void;
}

const CONTENT = {
  empty: {
    icon: BookOpen,
    title: "Your story starts here",
    description:
      "This is your own space to reflect, explore your thoughts, celebrate small victories, and work through difficult moments.",
    action: "Write your first entry",
  },

  filtered: {
    icon: SearchX,
    title: "No matching entries",
    description:
      "Try adjusting your search or filters to find the journal entries you are looking for.",
    action: "Clear filters",
  },

  favorites: {
    icon: Star,
    title: "Keep meaningful moments close",
    description:
      "Mark an entry as a favorite to easily return to the thoughts and memories that matter most to you.",
    action: "View all entries",
  },
};

export default function JournalEmptyState({
  variant = "empty",
  onNewEntry,
  onResetFilters,
}: JournalEmptyStateProps) {
  const content = CONTENT[variant];

  const Icon = content.icon;

  const handleAction =
    variant === "empty"
      ? onNewEntry
      : onResetFilters;

  return (
    <div className="surface-card flex flex-col items-center px-6 py-14 text-center sm:px-10 sm:py-20">
      <div className="relative mb-7">
        <div
          aria-hidden="true"
          className="absolute inset-0 scale-150 rounded-full bg-primary/5 blur-xl"
        />

        <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl border border-primary/10 bg-primary/10 text-primary">
          <Icon
            className="h-9 w-9"
            strokeWidth={1.5}
          />
        </div>
      </div>

      <h3 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
        {content.title}
      </h3>

      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted sm:text-base">
        {content.description}
      </p>

      {handleAction && (
        <button
          type="button"
          onClick={handleAction}
          className="button-primary mt-7 inline-flex items-center gap-2"
        >
          {variant === "empty" && (
            <PenLine className="h-4 w-4" />
          )}

          {content.action}
        </button>
      )}
    </div>
  );
}