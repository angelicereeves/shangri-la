"use client";

import {
  BookOpen,
  Star,
  CalendarDays,
} from "lucide-react";

import type {
  JournalHistoryView,
} from "@/features/journal/hooks/useJournalHistory";

interface JournalHistoryTabsProps {
  view: JournalHistoryView;
  totalEntries: number;
  favoriteCount: number;
  onChange: (
    view: JournalHistoryView
  ) => void;
}

export default function JournalHistoryTabs({
  view,
  totalEntries,
  favoriteCount,
  onChange,
}: JournalHistoryTabsProps) {
  const tabs = [
    {
      id: "recent",
      label: "Recent",
      icon: BookOpen,
      count: totalEntries,
    },
    {
      id: "favorites",
      label: "Favorites",
      icon: Star,
      count: favoriteCount,
    },
    {
      id: "calendar",
      label: "Calendar",
      icon: CalendarDays,
      count: null,
    },
  ] as const;

  return (
    <div
      role="group"
      aria-label="Journal history views"
      className="flex flex-wrap items-center gap-1 border-b border-border sm:gap-3"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const selected = view === tab.id;

        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center justify-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors sm:px-5 ${
              selected
                ? "border-primary text-primary"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />

            {tab.label}

            {tab.count !== null && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  selected
                    ? "bg-primary/10 text-primary"
                    : "bg-surface-secondary text-muted"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}