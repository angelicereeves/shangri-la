import {
  BookOpen,
  PlayCircle,
  CheckCircle2,
  CalendarDays,
} from "lucide-react";

import type {
  getLearningStatistics,
} from "../../shared/learningPresentation";

interface LearningStatisticsProps {
  statistics: ReturnType<typeof getLearningStatistics>;
}

export default function LearningStatistics({
  statistics,
}: LearningStatisticsProps) {
  const cards = [
    {
      label: "Learning items",
      value: statistics.active,
      description: "Active in your library",
      icon: BookOpen,
    },
    {
      label: "In progress",
      value: statistics.inProgress,
      description: "Currently learning",
      icon: PlayCircle,
    },
    {
      label: "Completed",
      value: statistics.completed,
      description: `${statistics.completionRate}% completion rate`,
      icon: CheckCircle2,
    },
    {
      label: "Planned",
      value: statistics.planned,
      description: "Ready when you are",
      icon: CalendarDays,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;

        return (
          <article
            key={card.label}
            className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
          >
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon
                className="h-5 w-5"
                aria-hidden="true"
              />
            </div>

            <p className="text-sm text-muted">
              {card.label}
            </p>

            <p className="mt-1 text-2xl font-semibold">
              {card.value}
            </p>

            <p className="mt-1 text-xs text-muted">
              {card.description}
            </p>
          </article>
        );
      })}
    </div>
  );
}
