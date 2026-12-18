import {
  Heart,
  Sprout,
  Star,
  Archive,
} from "lucide-react";

import type {
  getPersonalStatistics,
} from "../../shared/personalPresentation";

interface Props {
  statistics: ReturnType<typeof getPersonalStatistics>;
}

export default function PersonalStatistics({
  statistics,
}: Props) {
  const cards = [
    {
      label: "Active interests",
      value: statistics.interests,
      icon: Heart,
    },
    {
      label: "Development areas",
      value: statistics.developmentAreas,
      icon: Sprout,
    },
    {
      label: "Favorites",
      value: statistics.favorites,
      icon: Star,
    },
    {
      label: "Archived",
      value: statistics.archived,
      icon: Archive,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ label, value, icon: Icon }) => (
        <article
          key={label}
          className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon
              className="h-5 w-5"
              aria-hidden="true"
            />
          </div>

          <p className="text-2xl font-semibold">
            {value}
          </p>

          <p className="mt-1 text-xs text-muted sm:text-sm">
            {label}
          </p>
        </article>
      ))}
    </div>
  );
}
