import {
  Activity,
  CalendarDays,
  Clock,
  Timer,
} from "lucide-react";

import {
  formatPracticeDuration,
  type PracticeStatistics as Statistics,
} from "../../shared/practicePresentation";

interface PracticeStatisticsProps {
  statistics: Statistics;
}

export default function PracticeStatistics({
  statistics,
}: PracticeStatisticsProps) {
  const cards = [
    {
      label: "Total practice",
      value: formatPracticeDuration(
        statistics.totalDurationMs,
      ),
      description: "All recorded practice time",
      icon: Clock,
    },
    {
      label: "Sessions",
      value: String(statistics.totalSessions),
      description: "Recorded practice sessions",
      icon: Activity,
    },
    {
      label: "This week",
      value: formatPracticeDuration(
        statistics.weeklyDurationMs,
      ),
      description: `${statistics.weeklySessions} sessions`,
      icon: CalendarDays,
    },
    {
      label: "Average session",
      value: formatPracticeDuration(
        statistics.averageDurationMs,
      ),
      description: "Average practice duration",
      icon: Timer,
    },
  ];

  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map(({ label, value, description, icon: Icon }) => (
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

          <p className="text-xs font-medium text-muted sm:text-sm">
            {label}
          </p>

          <p className="mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl">
            {value}
          </p>

          <p className="mt-2 text-xs leading-relaxed text-muted">
            {description}
          </p>
        </article>
      ))}
    </div>
  );
}
