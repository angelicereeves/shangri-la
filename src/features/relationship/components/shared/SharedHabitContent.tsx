import {
  sharedHabitContentSchema,
} from "@/lib/validation/relationship/projections/habits";

import {
  formatSharedLabel,
  SharedSection,
  SharedMetric,
  SharedProgress,
  SharedEmpty,
} from "./SharedResourcePresentation";

export default function SharedHabitContent({
  content,
}: {
  content: unknown;
}) {
  const result = sharedHabitContentSchema.safeParse(content);

  if (!result.success) {
    return <SharedEmpty>Habit content unavailable.</SharedEmpty>;
  }

  const {
    habit,
    currentDay,
    currentWeek,
    statistics,
    recentHistory,
  } = result.data;

  return (
    <div className="space-y-4">
      <SharedSection title="Habit overview">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SharedMetric
            label="Status"
            value={formatSharedLabel(habit.status)}
          />

          <SharedMetric
            label="Tracking"
            value={formatSharedLabel(habit.tracking.type)}
          />

          <SharedMetric
            label="Recurrence"
            value={formatSharedLabel(habit.recurrence.type)}
          />

          <SharedMetric
            label="Category"
            value={
              habit.customCategory ??
              formatSharedLabel(habit.category)
            }
          />
        </div>
      </SharedSection>

      <SharedSection title="Current day">
        <p className="text-sm text-muted">
          {currentDay.dateKey} · {habit.timezone}
        </p>

        <SharedProgress
          label="Daily progress"
          percentage={currentDay.progressPercentage}
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <SharedMetric
            label="Status"
            value={formatSharedLabel(currentDay.status)}
          />

          <SharedMetric
            label="Recorded value"
            value={currentDay.value ?? "Not recorded"}
          />

          <SharedMetric
            label="Target"
            value={currentDay.target}
          />
        </div>
      </SharedSection>

      {currentWeek && (
        <SharedSection title="Current week">
          <p className="text-sm text-muted">
            {currentWeek.weekStart} – {currentWeek.weekEnd}
          </p>

          <SharedProgress
            label="Weekly progress"
            percentage={currentWeek.progressPercentage}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <SharedMetric
              label="Completed days"
              value={currentWeek.completedDays}
            />

            <SharedMetric
              label="Eligible days"
              value={currentWeek.eligibleDays}
            />

            <SharedMetric
              label="Total recorded"
              value={currentWeek.totalValue}
            />
          </div>
        </SharedSection>
      )}

      <SharedSection title="Shared statistics">
        <p className="text-sm text-muted">
          {statistics.historyStart} – {statistics.historyEnd}.
          Statistics cover the shared history window,
          not the owner&apos;s complete history.
        </p>

        <SharedProgress
          label="Completion rate"
          percentage={statistics.completionRate}
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SharedMetric
            label="Current streak"
            value={`${statistics.streaks.current} ${statistics.streaks.unit}`}
          />

          <SharedMetric
            label="Longest streak"
            value={`${statistics.streaks.longest} ${statistics.streaks.unit}`}
          />

          <SharedMetric
            label="Completed periods"
            value={statistics.completedPeriods}
          />

          <SharedMetric
            label="Missed periods"
            value={statistics.missedPeriods}
          />

          <SharedMetric
            label="Total records"
            value={statistics.totalRecords}
          />

          <SharedMetric
            label="Total value"
            value={statistics.totalValue}
          />

          <SharedMetric
            label="Average"
            value={statistics.averageValue === null
              ? null
              : Number(statistics.averageValue.toFixed(2))}
          />

          <SharedMetric
            label="Personal best"
            value={statistics.personalBest}
          />
        </div>
      </SharedSection>

      <SharedSection title="Recent history">
        {recentHistory.length === 0 ? (
          <SharedEmpty>No shared records yet.</SharedEmpty>
        ) : (
          <div className="divide-y divide-border">
            {[...recentHistory].reverse().map((record) => (
              <div
                key={record.dateKey}
                className="flex items-center justify-between gap-4 py-3"
              >
                <span>{record.dateKey}</span>

                <span className="font-semibold">
                  {record.value}
                </span>
              </div>
            ))}
          </div>
        )}
      </SharedSection>
    </div>
  );
}
