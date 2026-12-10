import {
  Target,
  Activity,
  Trophy,
  TrendingUp,
} from "lucide-react";

import type {
  GoalCollectionSummary,
} from "../hooks";

import {
  formatGoalProgress,
} from "../utils/goalPresentation";

interface GoalSummaryCardsProps {
  summary: GoalCollectionSummary;
  averageProgress: number | null;
}

export default function GoalSummaryCards({
  summary,
  averageProgress,
}: GoalSummaryCardsProps) {
  const cards = [
    {
      title: "Total goals",
      value: summary.totalGoals,
      description: "All non-archived goals",
      icon: Target,
    },
    {
      title: "Active goals",
      value: summary.activeGoals,
      description: "Currently in progress",
      icon: Activity,
    },
    {
      title: "Completed goals",
      value: summary.completedGoals,
      description: "Achievements to celebrate",
      icon: Trophy,
    },
    {
      title: "Average progress",
      value:
        averageProgress === null
          ? "—"
          : formatGoalProgress(averageProgress),
      description: "Goals with measurable progress",
      icon: TrendingUp,
    },
  ];

  return (
    <section
      aria-label="Goals summary"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
    >
      {cards.map(({ title, value, description, icon: Icon }) => (
        <article
          key={title}
          className="relative min-w-0 overflow-hidden rounded-2xl border border-primary/10 bg-primary/5 p-4 sm:p-5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-primary/5 blur-2xl"
          />

          <div className="relative flex items-start justify-between gap-2">
            <h2 className="text-xs font-medium text-muted sm:text-sm">
              {title}
            </h2>

            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:h-11 sm:w-11">
              <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
          </div>

          <p className="relative mt-3 break-words text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
            {value}
          </p>

          <p className="relative mt-2 text-xs leading-relaxed text-muted">
            {description}
          </p>
        </article>
      ))}
    </section>
  );
}
