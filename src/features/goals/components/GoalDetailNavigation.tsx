"use client";

import {
  LayoutDashboard,
  Flag,
  ListChecks,
  History,
  BookOpen,
} from "lucide-react";

export type GoalDetailView =
  | "overview"
  | "milestones"
  | "actions"
  | "writing"
  | "history";

const views = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "milestones",
    label: "Milestones",
    icon: Flag,
  },
  {
    id: "actions",
    label: "Actions",
    icon: ListChecks,
  },
  {
    id: "writing",
    label: "Personal writing",
    icon: BookOpen,
  },
  {
    id: "history",
    label: "History",
    icon: History,
  },
] as const;

interface GoalDetailNavigationProps {
  activeView: GoalDetailView;
  onChange: (view: GoalDetailView) => void;
}

export default function GoalDetailNavigation({
  activeView,
  onChange,
}: GoalDetailNavigationProps) {
  return (
    <nav
      aria-label="Goal workspace"
      className="grid grid-cols-2 gap-2 rounded-2xl border border-primary/15 p-2 lg:grid-cols-5"
    >
      {views.map(({ id, label, icon: Icon }) => {
        const active = activeView === id;

        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
              active
                ? "bg-primary/15 text-primary"
                : "text-muted hover:bg-primary/5"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
