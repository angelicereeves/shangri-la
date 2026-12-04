"use client";

import {
  CalendarDays,
  ChartNoAxesCombined,
  LayoutGrid,
  Sun,
} from "lucide-react";

export type HabitsView =
  | "today"
  | "manage"
  | "history"
  | "statistics";

const views = [
  {
    id: "today",
    label: "Today",
    icon: Sun,
  },
  {
    id: "manage",
    label: "My Habits",
    icon: LayoutGrid,
  },
  {
    id: "history",
    label: "History",
    icon: CalendarDays,
  },
  {
    id: "statistics",
    label: "Statistics",
    icon: ChartNoAxesCombined,
  },
] as const;

interface HabitsNavigationProps {
  activeView: HabitsView;
  disabled?: boolean;
  onChange: (view: HabitsView) => void;
}

export default function HabitsNavigation({
  activeView,
  disabled = false,
  onChange,
}: HabitsNavigationProps) {
  return (
    <nav
      aria-label="Habit views"
      className="grid grid-cols-2 gap-2 rounded-2xl border border-primary/10 bg-primary/5 p-2 sm:grid-cols-4"
    >
      {views.map(({ id, label, icon: Icon }) => {
        const active = activeView === id;

        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(id)}
            className={[
              "flex min-h-12 items-center justify-center",
              "gap-2 rounded-xl px-3 py-3 text-sm",
              "font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              active
                ? "bg-primary/15 text-primary"
                : "text-muted hover:bg-primary/5 hover:text-primary",
            ].join(" ")}
          >
            <Icon className="h-4 w-4 shrink-0" />

            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}