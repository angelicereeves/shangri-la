import {
  Target,
  CalendarDays,
  Activity,
  CheckCircle2,
  Clock3,
  Timer,
  Info,
  type LucideIcon,
} from "lucide-react";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import type {
  ScheduleHistorySummary,
} from "@/features/schedule/hooks/useScheduleHistory";

/* =========================================================
   Component props
========================================================= */

interface Props {
  summary: ScheduleHistorySummary;
}

/* =========================================================
   Statistic card
========================================================= */

interface StatisticCardProps {
  icon: LucideIcon;

  label: string;

  value: string | number;

  description: string;
}

function StatisticCard({
  icon: Icon,
  label,
  value,
  description,
}: StatisticCardProps) {
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon
            size={20}
            aria-hidden="true"
          />
        </div>

        <h4 className="text-sm font-medium text-muted">
          {label}
        </h4>
      </div>

      <div className="space-y-1">
        <p className="break-words text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {value}
        </p>

        <p className="text-xs leading-relaxed text-muted">
          {description}
        </p>
      </div>
    </article>
  );
}

/* =========================================================
   Activity breakdown
========================================================= */

interface BreakdownItem {
  label: string;

  count: number;

  barClassName: string;

  indicatorClassName: string;
}

/* =========================================================
   History overview
========================================================= */

export default function HistoryOverview({
  summary,
}: Props) {
  const remainingActivities =
    Math.max(
      0,
      summary.totalActivities -
        summary.completedActivities -
        summary.partiallyCompletedActivities -
        summary.skippedActivities -
        summary.cancelledActivities
    );

  const breakdown: BreakdownItem[] = [
    {
      label: "Completed",

      count:
        summary.completedActivities,

      barClassName: "bg-success",

      indicatorClassName: "bg-success",
    },
    {
      label: "Partially completed",

      count:
        summary.partiallyCompletedActivities,

      barClassName: "bg-primary",

      indicatorClassName: "bg-primary",
    },
    {
      label: "Skipped",

      count:
        summary.skippedActivities,

      barClassName: "bg-warning",

      indicatorClassName: "bg-warning",
    },
    {
      label: "Cancelled",

      count:
        summary.cancelledActivities,

      barClassName: "bg-danger/60",

      indicatorClassName: "bg-danger/60",
    },
    {
      label: "Pending or in progress",

      count:
        remainingActivities,

      barClassName: "bg-muted/40",

      indicatorClassName: "bg-muted/40",
    },
  ];

  const completion =
    summary.completionPercentage;

  const recordedDayPercentage =
    summary.totalDays > 0
      ? Math.round(
          (
            summary.recordedDays /
            summary.totalDays
          ) * 100
        )
      : 0;

  return (
    <section
      aria-labelledby="history-overview-heading"
      className="min-w-0 space-y-5"
    >
      {/* =================================================
          Section heading
      ================================================= */}

      <div className="space-y-1">
        <h3
          id="history-overview-heading"
          className="text-xl font-semibold text-foreground"
        >
          Monthly overview
        </h3>

        <p className="text-sm text-muted">
          Your recorded schedule activity
          for the selected month.
        </p>
      </div>

      {/* =================================================
          Primary statistics
      ================================================= */}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatisticCard
          icon={Target}
          label="Overall completion"
          value={
            completion === null
              ? "—"
              : `${completion}%`
          }
          description={
            completion === null
              ? "No eligible required activities recorded"
              : "Based on eligible required activities"
          }
        />

        <StatisticCard
          icon={CalendarDays}
          label="Recorded days"
          value={`${summary.recordedDays} / ${summary.totalDays}`}
          description={`${summary.unrecordedDays} unrecorded ${
            summary.unrecordedDays === 1
              ? "day"
              : "days"
          } in this period`}
        />

        <StatisticCard
          icon={Activity}
          label="Active days"
          value={
            summary.daysWithProgress
          }
          description={`${summary.finalizedDays} finalized ${
            summary.finalizedDays === 1
              ? "day"
              : "days"
          }`}
        />

        <StatisticCard
          icon={CheckCircle2}
          label="Activities completed"
          value={
            summary.completedActivities
          }
          description={`${summary.totalActivities} total recorded activities`}
        />

        <StatisticCard
          icon={Clock3}
          label="Planned time"
          value={
            formatScheduleDuration(
              summary.plannedMinutes
            )
          }
          description="Planned duration across recorded days"
        />

        <StatisticCard
          icon={Timer}
          label="Actual time logged"
          value={
            formatScheduleDuration(
              summary.recordedActualMinutes
            )
          }
          description="Explicitly recorded activity duration"
        />
      </div>

      {/* =================================================
          Secondary statistics
      ================================================= */}

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        {/* ===============================================
            Recording consistency
        =============================================== */}

        <article className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-1">
            <h4 className="font-semibold text-foreground">
              Recording consistency
            </h4>

            <p className="text-xs leading-relaxed text-muted">
              How many elapsed days have
              a saved schedule record.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-end justify-between gap-3">
              <span className="text-3xl font-bold tracking-tight text-primary">
                {summary.totalDays > 0
                  ? `${recordedDayPercentage}%`
                  : "—"}
              </span>

              <span className="text-xs text-muted">
                {summary.recordedDays} of{" "}
                {summary.totalDays} days
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Recording consistency"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={
                recordedDayPercentage
              }
              className="h-3 overflow-hidden rounded-full bg-surface-secondary"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{
                  width: `${recordedDayPercentage}%`,
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface-secondary p-3">
              <p className="text-xs text-muted">
                Recorded
              </p>

              <p className="mt-1 text-xl font-semibold text-foreground">
                {summary.recordedDays}
              </p>
            </div>

            <div className="rounded-xl bg-surface-secondary p-3">
              <p className="text-xs text-muted">
                Unrecorded
              </p>

              <p className="mt-1 text-xl font-semibold text-foreground">
                {summary.unrecordedDays}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <Info
              size={15}
              className="mt-0.5 shrink-0 text-muted"
              aria-hidden="true"
            />

            <p className="text-xs leading-relaxed text-muted">
              An unrecorded day does not
              indicate failure. It simply
              means no schedule record
              was saved for that date.
            </p>
          </div>
        </article>

        {/* ===============================================
            Activity breakdown
        =============================================== */}

        <article className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-1">
            <h4 className="font-semibold text-foreground">
              Activity breakdown
            </h4>

            <p className="text-xs leading-relaxed text-muted">
              Recorded activities grouped
              by their saved status.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="flex h-3 overflow-hidden rounded-full bg-surface-secondary"
          >
            {summary.totalActivities > 0 &&
              breakdown
                .filter(
                  (item) =>
                    item.count > 0
                )
                .map((item) => (
                  <div
                    key={item.label}
                    className={[
                      "h-full transition-all duration-500",

                      item.barClassName,
                    ].join(" ")}
                    style={{
                      width: `${
                        (
                          item.count /
                          summary.totalActivities
                        ) * 100
                      }%`,
                    }}
                  />
                ))}
          </div>

          <div className="space-y-3">
            {breakdown.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={[
                      "size-2.5 shrink-0 rounded-full",

                      item.indicatorClassName,
                    ].join(" ")}
                  />

                  <span className="text-muted">
                    {item.label}
                  </span>
                </div>

                <span className="font-semibold tabular-nums text-foreground">
                  {item.count}
                </span>
              </div>
            ))}
          </div>

          <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted">
            This breakdown includes optional
            and cancelled activities. Overall
            completion uses only eligible
            required activities.
          </p>
        </article>
      </div>
    </section>
  );
}