import {
  Brain,
  ChartNoAxesColumnIncreasing,
  Target,
  Star,
} from "lucide-react";

import type {
  getSkillStatistics,
} from "../../shared/skillPresentation";

export default function SkillStatistics({
  statistics,
}: {
  statistics: ReturnType<typeof getSkillStatistics>;
}) {
  const cards = [
    {
      label: "Active skills",
      value: statistics.active,
      description: "Your skill catalog",
      icon: Brain,
    },
    {
      label: "Assessed skills",
      value: statistics.assessed,
      description: `${statistics.unassessed} awaiting assessment`,
      icon: ChartNoAxesColumnIncreasing,
    },
    {
      label: "Targets reached",
      value: `${statistics.targetsReached}/${statistics.withTargets}`,
      description: "Proficiency milestones",
      icon: Target,
    },
    {
      label: "Favorites",
      value: statistics.favorites,
      description: "Your priority skills",
      icon: Star,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;

        return (
          <article
            key={card.label}
            className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5"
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

            <p className="mt-1 text-2xl font-bold sm:text-3xl">
              {card.value}
            </p>

            <p className="mt-2 text-xs text-muted">
              {card.description}
            </p>
          </article>
        );
      })}
    </div>
  );
}
