import {
  Route,
  Trophy,
  ListChecks,
  TrendingUp,
} from "lucide-react";

import type {
  PathStatistics as Statistics,
} from "../../shared/pathPresentation";

interface Props {
  statistics: Statistics;
}

export default function PathStatistics({
  statistics,
}: Props) {
  const cards = [
    {
      label: "Active paths",
      value: statistics.activePaths,
      description: "Currently pursuing",
      icon: Route,
    },
    {
      label: "Completed paths",
      value: statistics.completedPaths,
      description: "Development milestones",
      icon: Trophy,
    },
    {
      label: "Completed steps",
      value: statistics.completedSteps,
      description: `Of ${statistics.totalSteps} total steps`,
      icon: ListChecks,
    },
    {
      label: "Overall progress",
      value: `${Math.round(statistics.progressPercent)}%`,
      description: "Across unarchived paths",
      icon: TrendingUp,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map(({ label, value, description, icon: Icon }) => (
        <div
          key={label}
          className="min-w-0 space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>

          <div>
            <p className="text-xs font-medium text-muted">
              {label}
            </p>

            <p className="mt-1 break-words text-2xl font-semibold">
              {value}
            </p>

            <p className="mt-1 text-xs text-muted">
              {description}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
