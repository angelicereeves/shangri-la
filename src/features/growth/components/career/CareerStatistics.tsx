import {
  Compass,
  BriefcaseBusiness,
  History,
  Target,
} from "lucide-react";

import type {
  getCareerStatistics,
} from "../../shared/careerPresentation";

interface Props {
  statistics: ReturnType<typeof getCareerStatistics>;
}

export default function CareerStatistics({
  statistics,
}: Props) {
  const cards = [
    {
      label: "Career directions",
      value: statistics.directions,
      icon: Compass,
    },
    {
      label: "Target roles",
      value: statistics.roles,
      icon: BriefcaseBusiness,
    },
    {
      label: "Recorded experiences",
      value: statistics.experiences,
      icon: History,
    },
    {
      label: "Required skills",
      value: statistics.requiredSkills,
      icon: Target,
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
