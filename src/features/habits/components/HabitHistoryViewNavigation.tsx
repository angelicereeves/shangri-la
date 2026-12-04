"use client";

import {
  CalendarDays,
  List,
  Layers,
  type LucideIcon,
} from "lucide-react";

import type {
  HabitHistoryViewMode,
} from "../hooks/useHabitHistoryViewMode";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryViewNavigationProps {
  viewMode: HabitHistoryViewMode;

  disabled?: boolean;

  onChange: (
    viewMode: HabitHistoryViewMode
  ) => void;
}

interface HistoryViewOption {
  value: HabitHistoryViewMode;

  label: string;

  description: string;

  icon: LucideIcon;
}

/* =========================================================
   Available history views
========================================================= */

const HISTORY_VIEW_OPTIONS:
  readonly HistoryViewOption[] = [
    {
      value: "timeline",

      label: "Timeline",

      description:
        "Explore your recorded check-ins in chronological order.",

      icon: List,
    },
    {
      value: "calendar",

      label: "Calendar",

      description:
        "Browse your recorded check-ins by month and select individual dates.",

      icon: CalendarDays,
    },
    {
      value: "by-habit",

      label: "By Habit",

      description:
        "Explore historical check-ins grouped by individual habit.",

      icon: Layers,
    },
  ];

/* =========================================================
   History view navigation
========================================================= */

export default function HabitHistoryViewNavigation({
  viewMode,
  disabled = false,
  onChange,
}: HabitHistoryViewNavigationProps) {
  const activeOption =
    HISTORY_VIEW_OPTIONS.find(
      (option) =>
        option.value === viewMode
    ) ?? HISTORY_VIEW_OPTIONS[0];

  return (
    <section className="space-y-3 rounded-2xl border border-primary/15 bg-current/2.5 p-4 sm:p-5">
      {/* Section heading */}

      <div>
        <h3 className="text-sm font-semibold sm:text-base">
          History view
        </h3>

        <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
          Choose how you want to explore your
          habit history.
        </p>
      </div>

      {/* View navigation */}

      <div
        role="group"
        aria-label="History view"
        className="grid grid-cols-3 gap-1.5 rounded-xl border border-primary/10 bg-background p-1.5 sm:flex sm:flex-wrap sm:gap-2"
      >
        {HISTORY_VIEW_OPTIONS.map((option) => {
          const Icon = option.icon;

          const selected =
            option.value === viewMode;

          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              title={option.description}
              onClick={() => {
                if (
                  !disabled &&
                  !selected
                ) {
                  onChange(option.value);
                }
              }}
              className={`flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg border px-1.5 py-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-28 sm:flex-row sm:gap-2 sm:px-5 sm:text-sm ${
                selected
                  ? "border-primary/25 bg-primary/15 text-primary"
                  : "border-transparent text-muted hover:bg-primary/5 hover:text-foreground"
              }`}
            >
              <Icon
                aria-hidden="true"
                className="h-4 w-4 shrink-0"
              />

              <span className="whitespace-nowrap">
                {option.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active view explanation */}

      <p
        aria-live="polite"
        className="text-xs leading-relaxed text-muted"
      >
        {activeOption.description}
      </p>
    </section>
  );
}