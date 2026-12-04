import {
  Archive,
  CirclePause,
  Sprout,
  Target,
} from "lucide-react";

import type { Habit } from "@/types/habits";

interface HabitsOverviewProps {
  habits: Habit[];
}

export default function HabitsOverview({
  habits,
}: HabitsOverviewProps) {
  const statistics = [
    {
      label: "Total habits",
      value: habits.length,
      icon: Target,
    },
    {
      label: "Active habits",
      value: habits.filter(
        (habit) => habit.status === "active"
      ).length,
      icon: Sprout,
    },
    {
      label: "Paused habits",
      value: habits.filter(
        (habit) => habit.status === "paused"
      ).length,
      icon: CirclePause,
    },
    {
      label: "Archived habits",
      value: habits.filter(
        (habit) => habit.status === "archived"
      ).length,
      icon: Archive,
    },
  ];

  return (
    <section
      aria-label="Habit overview"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      {statistics.map(({ label, value, icon: Icon }) => (
        <article
          key={label}
          className="rounded-2xl border border-primary/10 bg-primary/5 p-4 sm:p-5"
        >
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </div>

          <p className="text-3xl font-semibold tracking-tight">
            {value}
          </p>

          <p className="mt-1 text-sm text-muted">
            {label}
          </p>
        </article>
      ))}
    </section>
  );
}