"use client";

import { Plus, Target } from "lucide-react";

interface HabitsHeaderProps {
  onCreate: () => void;
  disabled?: boolean;
}

export default function HabitsHeader({
  onCreate,
  disabled = false,
}: HabitsHeaderProps) {
  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Target className="h-7 w-7" />
        </div>

        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-primary">
            Small steps, lasting change
          </p>

          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Habits
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-muted">
            Build meaningful routines and become a little
            better every day.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onCreate}
        disabled={disabled}
        className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-medium text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        <Plus className="h-5 w-5" />
        New habit
      </button>
    </header>
  );
}