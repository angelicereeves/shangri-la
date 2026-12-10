"use client";

import { useState } from "react";

import {
  Target,
  Activity,
  Trophy,
  TrendingUp,
  RefreshCw,
  ArrowUpRight,
  CalendarDays,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import { useGoalActivity } from "../hooks/useGoalActivity";

import {
  useGoalChildStatistics,
} from "../hooks/useGoalChildStatistics";

import {
  calculateGoalStatistics,
  getActivityTrend,
  countBy,
} from "../utils/goalStatistics";

import {
  getGoalDisplayProgress,
  formatGoalDate,
  goalStatusLabels,
  goalMeasurementLabels,
} from "../utils/goalPresentation";

import {
  StatisticsCard,
  StatisticsSection,
  StatisticsProgressBar,
  DistributionChart,
  formatStatisticPercentage,
} from "./GoalStatisticsElements";

interface GoalsStatisticsProps {
  goals: Goal[];
  onOpen: (goal: Goal) => void;
}

const inputClass =
  "min-h-11 rounded-xl border border-primary/20 bg-background px-3 py-2 text-sm text-foreground";

export default function GoalsStatistics({
  goals,
  onOpen,
}: GoalsStatisticsProps) {
  const { dateKey } = useRegionalClock();

  const activity = useGoalActivity();
  const children = useGoalChildStatistics();

  const [goalId, setGoalId] = useState("all");
  const [days, setDays] = useState(30);
  const [showAllProgress, setShowAllProgress] = useState(false);

  if (!dateKey) {
    return (
      <p className="py-10 text-center text-sm text-muted">
        Preparing regional date information...
      </p>
    );
  }

  const selectedGoals = goals.filter(
    (goal) => goalId === "all" || goal.id === goalId,
  );

  const statistics = calculateGoalStatistics(
    selectedGoals,
    dateKey,
  );

  const selectedActivity = (activity.data ?? []).filter(
    ({ goal }) => goalId === "all" || goal.id === goalId,
  );

  const trend = getActivityTrend(
    selectedActivity,
    dateKey,
    days,
  );

  const startDate = trend[0]?.dateKey ?? dateKey;

  const periodActivity = selectedActivity.filter(
    ({ event }) =>
      event.effectiveDateKey >= startDate &&
      event.effectiveDateKey <= dateKey,
  );

  const totalActivity = periodActivity.length;

  const activeDays = trend.filter(
    (item) => item.count > 0,
  ).length;

  const maximumActivity = Math.max(
    1,
    ...trend.map((item) => item.count),
  );

  const childTotals = (children.data ?? [])
    .filter(
      (item) => goalId === "all" || item.goalId === goalId,
    )
    .reduce(
      (totals, item) => ({
        totalMilestones:
          totals.totalMilestones + item.totalMilestones,
        completedMilestones:
          totals.completedMilestones + item.completedMilestones,
        totalActions:
          totals.totalActions + item.totalActions,
        completedActions:
          totals.completedActions + item.completedActions,
      }),
      {
        totalMilestones: 0,
        completedMilestones: 0,
        totalActions: 0,
        completedActions: 0,
      },
    );

  const progressGoals = selectedGoals
    .filter((goal) => !goal.archivedAt)
    .map((goal) => ({
      goal,
      progress: getGoalDisplayProgress(goal),
    }))
    .sort(
      (left, right) =>
        (right.progress ?? -1) - (left.progress ?? -1),
    );

  const visibleProgress = showAllProgress
    ? progressGoals
    : progressGoals.slice(0, 8);

  function refreshReports() {
    activity.refresh();
    children.refresh();
  }

  function renderDeadlines(items: Goal[]) {
    if (!items.length) {
      return (
        <p className="py-4 text-sm text-muted">
          No goals to display.
        </p>
      );
    }

    return (
      <div className="max-h-80 space-y-3 overflow-y-auto">
        {items.map((goal) => (
          <button
            key={goal.id}
            type="button"
            onClick={() => onOpen(goal)}
            className="flex w-full items-center justify-between gap-3 rounded-xl bg-primary/5 p-3 text-left hover:bg-primary/10"
          >
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">
                {goal.title}
              </p>

              <p className="mt-1 text-xs text-muted">
                {goal.planning.targetDate
                  ? formatGoalDate(goal.planning.targetDate)
                  : "No deadline"}
              </p>
            </div>

            <ArrowUpRight className="h-4 w-4 shrink-0 text-primary" />
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-primary/15 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">
              Goal statistics
            </h2>

            <p className="mt-1 text-sm text-muted">
              Understand your progress, consistency and achievements.
            </p>
          </div>

          <button
            type="button"
            onClick={refreshReports}
            disabled={activity.loading || children.loading}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/20 px-4 py-2 text-sm text-primary disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh reports
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            <span className="font-medium">Goal</span>

            <select
              className={inputClass}
              value={goalId}
              onChange={(event) => {
                setGoalId(event.target.value);
                setShowAllProgress(false);
              }}
            >
              <option value="all">All goals</option>

              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.archivedAt ? " (Archived)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2 text-sm">
            <span className="font-medium">
              Activity reporting period
            </span>

            <select
              className={inputClass}
              value={days}
              onChange={(event) =>
                setDays(Number(event.target.value))
              }
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 365 days</option>
            </select>
          </label>
        </div>

        <p className="mt-4 text-xs text-muted">
          Summary cards describe current, non-archived goals.
          The reporting period applies to historical activity.
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <StatisticsCard
          label="Total goals"
          value={statistics.total}
          description={`${statistics.archived} archived`}
          icon={<Target className="h-5 w-5" />}
        />

        <StatisticsCard
          label="Active"
          value={statistics.active}
          icon={<Activity className="h-5 w-5" />}
        />

        <StatisticsCard
          label="Completed"
          value={statistics.completed}
          icon={<Trophy className="h-5 w-5" />}
        />

        <StatisticsCard
          label="Completion rate"
          value={formatStatisticPercentage(
            statistics.completionRate,
          )}
        />

        <StatisticsCard
          label="Average progress"
          value={formatStatisticPercentage(
            statistics.averageProgress,
          )}
          description={`${statistics.measurableGoals} measurable ${statistics.measurableGoals === 1 ? "goal" : "goals"}`}
          icon={<TrendingUp className="h-5 w-5" />}
        />
      </div>

      <StatisticsSection
        title="Activity trends"
        description="Recorded goal activity over the selected period."
      >
        {activity.loading ? (
          <div className="flex justify-center gap-2 py-12 text-sm text-muted">
            <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
            Loading activity...
          </div>
        ) : activity.error ? (
          <div role="alert" className="text-sm text-danger">
            Unable to load activity: {activity.error}
          </div>
        ) : (
          <>
            <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted">
                  Total activities
                </p>
                <p className="mt-1 text-2xl font-semibold">
                  {totalActivity}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted">
                  Active days
                </p>
                <p className="mt-1 text-2xl font-semibold">
                  {activeDays} / {days}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted">
                  Activity consistency
                </p>
                <p className="mt-1 text-2xl font-semibold">
                  {formatStatisticPercentage(
                    activeDays / days * 100,
                  )}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto pb-2">
              <div
                role="img"
                aria-label={`Daily goal activity: ${totalActivity} events across ${days} days`}
                className="flex h-40 items-end gap-1 border-b border-primary/15"
                style={{
                  minWidth: Math.max(240, days * 8),
                }}
              >
                {trend.map((item) => (
                  <div
                    key={item.dateKey}
                    title={`${formatGoalDate(item.dateKey)}: ${item.count} activities`}
                    className="group relative flex h-full min-w-0 flex-1 items-end"
                  >
                    <div
                      className="w-full rounded-t-sm bg-primary transition-opacity hover:opacity-70"
                      style={{
                        height: item.count
                          ? `${item.count / maximumActivity * 100}%`
                          : "2px",
                        opacity: item.count ? 1 : 0.15,
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="mt-2 flex justify-between text-xs text-muted">
                <span>{formatGoalDate(startDate)}</span>
                <span>{formatGoalDate(dateKey)}</span>
              </div>
            </div>

            <div className="mt-6 border-t border-primary/15 pt-5">
              <h4 className="mb-4 text-sm font-semibold">
                Activity breakdown
              </h4>

              <DistributionChart
                values={countBy(
                  periodActivity,
                  ({ event }) => event.category,
                )}
              />
            </div>
          </>
        )}
      </StatisticsSection>

      <div className="grid gap-6 lg:grid-cols-3">
        <StatisticsSection title="Goal status">
          <DistributionChart
            values={statistics.statusDistribution}
            labels={goalStatusLabels}
          />
        </StatisticsSection>

        <StatisticsSection title="Measurement types">
          <DistributionChart
            values={statistics.measurementDistribution}
            labels={goalMeasurementLabels}
          />
        </StatisticsSection>

        <StatisticsSection title="Priorities">
          <DistributionChart
            values={statistics.priorityDistribution}
          />
        </StatisticsSection>
      </div>

      <StatisticsSection
        title="Milestones and actions"
        description="Completion of applicable milestones and actions."
      >
        {children.loading ? (
          <p className="py-6 text-sm text-muted">
            Loading milestone and action statistics...
          </p>
        ) : children.error ? (
          <p role="alert" className="text-sm text-danger">
            {children.error}
          </p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {[
              {
                label: "Milestones",
                completed: childTotals.completedMilestones,
                total: childTotals.totalMilestones,
              },
              {
                label: "Actions",
                completed: childTotals.completedActions,
                total: childTotals.totalActions,
              },
            ].map((item) => {
              const percentage = item.total
                ? item.completed / item.total * 100
                : null;

              return (
                <div
                  key={item.label}
                  className="space-y-3 rounded-xl bg-primary/5 p-4"
                >
                  <h4 className="font-medium">
                    {item.label}
                  </h4>

                  <div className="flex items-end justify-between gap-3">
                    <p className="text-2xl font-semibold">
                      {item.completed} / {item.total}
                    </p>

                    <span className="text-sm text-muted">
                      {formatStatisticPercentage(percentage)}
                    </span>
                  </div>

                  <StatisticsProgressBar
                    label={`${item.label} completion`}
                    value={percentage ?? 0}
                  />
                </div>
              );
            })}
          </div>
        )}
      </StatisticsSection>

      <StatisticsSection
        title="Goal progress comparison"
        description="Current calculated progress for individual goals."
      >
        {visibleProgress.length === 0 ? (
          <p className="py-4 text-sm text-muted">
            No current goals to compare.
          </p>
        ) : (
          <div className="space-y-5">
            {visibleProgress.map(({ goal, progress }) => (
              <div key={goal.id} className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpen(goal)}
                    className="min-w-0 break-words text-left text-sm font-medium hover:text-primary"
                  >
                    {goal.title}
                  </button>

                  <span className="shrink-0 text-sm text-muted">
                    {formatStatisticPercentage(progress)}
                  </span>
                </div>

                {progress !== null ? (
                  <StatisticsProgressBar
                    label={`${goal.title} progress`}
                    value={progress}
                  />
                ) : (
                  <p className="text-xs text-muted">
                    Progress unavailable
                  </p>
                )}
              </div>
            ))}

            {progressGoals.length > 8 && (
              <button
                type="button"
                onClick={() =>
                  setShowAllProgress(!showAllProgress)
                }
                className="text-sm font-medium text-primary"
              >
                {showAllProgress
                  ? "Show fewer goals"
                  : `Show all ${progressGoals.length} goals`}
              </button>
            )}
          </div>
        )}
      </StatisticsSection>

      <div className="grid gap-6 lg:grid-cols-2">
        <StatisticsSection
          title="Upcoming deadlines"
          description="Unfinished goals ordered by target date."
        >
          <div className="mb-4 flex items-center gap-3 text-primary">
            <CalendarDays className="h-6 w-6" />

            <span className="text-2xl font-semibold">
              {statistics.upcoming.length}
            </span>
          </div>

          {renderDeadlines(statistics.upcoming)}
        </StatisticsSection>

        <StatisticsSection
          title="Overdue goals"
          description="Unfinished goals past their target date."
        >
          <div className="mb-4 flex items-center gap-3 text-danger">
            <AlertCircle className="h-6 w-6" />

            <span className="text-2xl font-semibold">
              {statistics.overdue.length}
            </span>
          </div>

          {renderDeadlines(statistics.overdue)}
        </StatisticsSection>
      </div>
    </div>
  );
}
