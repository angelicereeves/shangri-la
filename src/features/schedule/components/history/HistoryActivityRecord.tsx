import {
  Clock3,
  Timer,
  NotebookPen,
  FileText,
} from "lucide-react";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
  getActivityCategoryLabel,
  formatActivityPriority,
} from "@/features/schedule/utils/activityAppearance";

import {
  getActivityDuration,
} from "@/features/schedule/utils/activities";

import {
  getActivityCompletionPercentage,
} from "@/features/schedule/utils/progress";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import type {
  DailyActivityRecord,
} from "@/types/schedule";

import ActivityStatusBadge from "../activities/ActivityStatusBadge";

/* =========================================================
   Component props
========================================================= */

interface Props {
  item: DailyActivityRecord;
}

/* =========================================================
   Format activity timing
========================================================= */

function formatActivityTiming(
  timing: DailyActivityRecord["activity"]["timing"]
): string {
  switch (timing.mode) {
    case "all-day":
      return "All day";

    case "flexible":
      return "Flexible timing";

    case "fixed": {
      if (!timing.startTime) {
        return "Scheduled activity";
      }

      if (!timing.endTime) {
        return timing.startTime;
      }

      return (
        `${timing.startTime} – ${timing.endTime}` +
        (timing.endsNextDay
          ? " (+1 day)"
          : "")
      );
    }

    default:
      return "Scheduled activity";
  }
}

/* =========================================================
   Historical activity record
========================================================= */

export default function HistoryActivityRecord({
  item,
}: Props) {
  const {
    activity,
    progress,
  } = item;

  /* =======================================================
     Activity appearance
  ======================================================= */

  const Icon = (
    ACTIVITY_ICONS[activity.icon] ??
    ACTIVITY_ICONS.activity
  ).icon;

  const color =
    getActivityColorAppearance(
      activity.color
    );

  const category =
    getActivityCategoryLabel(
      activity.category
    );

  const priority =
    formatActivityPriority(
      activity.priority
    );

  /* =======================================================
     Recorded statistics
  ======================================================= */

  const plannedMinutes =
    getActivityDuration(
      activity.timing
    );

  const completion =
    getActivityCompletionPercentage(
      progress
    );

  const showProgress =
    progress.status !== "cancelled" &&
    progress.status !== "skipped";

  const progressColor =
    progress.status === "completed"
      ? "bg-success"
      : progress.status === "partially-completed"
        ? "bg-warning"
        : "bg-primary";

  /* =======================================================
     Render
  ======================================================= */

  return (
    <article
      className={[
        "min-w-0 overflow-hidden rounded-2xl border border-l-4 border-border bg-surface",

        color.border,
      ].join(" ")}
    >
      <div className="space-y-4 p-4 sm:p-5">

        {/* ===============================================
            Activity heading
        =============================================== */}

        <header className="flex flex-wrap items-start gap-3">
          <div
            className={[
              "flex size-12 shrink-0 items-center justify-center rounded-xl",

              color.background,

              color.foreground,
            ].join(" ")}
          >
            <Icon
              size={23}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <h4 className="break-words font-semibold leading-snug text-foreground">
              {activity.title}
            </h4>

            <p className="text-xs text-muted">
              {category}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <Clock3
                size={13}
                aria-hidden="true"
              />

              <span>
                {formatActivityTiming(
                  activity.timing
                )}
              </span>
            </div>
          </div>

          <ActivityStatusBadge
            status={progress.status}
            size="md"
          />
        </header>

        {/* ===============================================
            Activity metadata
        =============================================== */}

        <div className="flex flex-wrap items-center gap-2">
          {activity.optional && (
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary">
              Optional
            </span>
          )}

          {priority && (
            <span className="rounded-md border border-border px-2 py-1 text-[10px] font-medium text-muted">
              {priority} priority
            </span>
          )}

          {activity.isOverride && (
            <span className="rounded-md bg-primary/5 px-2 py-1 text-[10px] font-medium text-primary">
              Customized
            </span>
          )}
        </div>

        {/* ===============================================
            Original description
        =============================================== */}

        {activity.description?.trim() && (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
            {activity.description}
          </p>
        )}

        {/* ===============================================
            Completion progress
        =============================================== */}

        {showProgress && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-muted">
                Recorded completion
              </span>

              <span className="font-semibold tabular-nums text-foreground">
                {completion}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-label={`${activity.title} recorded completion`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={completion}
              className="h-2 overflow-hidden rounded-full bg-surface-secondary"
            >
              <div
                className={[
                  "h-full rounded-full",

                  progressColor,
                ].join(" ")}
                style={{
                  width: `${completion}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* ===============================================
            Duration information
        =============================================== */}

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-xl bg-surface-secondary p-3">
            <div className="flex items-center gap-1.5 text-muted">
              <Clock3
                size={14}
                aria-hidden="true"
              />

              <span className="text-xs">
                Planned duration
              </span>
            </div>

            <p className="mt-2 text-sm font-semibold text-foreground">
              {plannedMinutes > 0
                ? formatScheduleDuration(
                    plannedMinutes
                  )
                : "Not specified"}
            </p>
          </div>

          <div className="min-w-0 rounded-xl bg-surface-secondary p-3">
            <div className="flex items-center gap-1.5 text-muted">
              <Timer
                size={14}
                aria-hidden="true"
              />

              <span className="text-xs">
                Actual duration
              </span>
            </div>

            <p className="mt-2 text-sm font-semibold text-foreground">
              {progress.actualDurationMinutes !==
              undefined
                ? formatScheduleDuration(
                    progress.actualDurationMinutes
                  )
                : "Not recorded"}
            </p>
          </div>
        </div>

        {/* ===============================================
            Original activity instructions
        =============================================== */}

        {activity.notes?.trim() && (
          <section className="space-y-2 rounded-xl border border-border bg-background p-3">
            <div className="flex items-center gap-2">
              <FileText
                size={15}
                className="text-muted"
                aria-hidden="true"
              />

              <h5 className="text-xs font-semibold text-foreground">
                Activity instructions
              </h5>
            </div>

            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
              {activity.notes}
            </p>
          </section>
        )}

        {/* ===============================================
            Recorded progress notes
        =============================================== */}

        {progress.notes?.trim() && (
          <section className="space-y-2 rounded-xl border border-primary/15 bg-primary/5 p-3">
            <div className="flex items-center gap-2">
              <NotebookPen
                size={15}
                className="text-primary"
                aria-hidden="true"
              />

              <h5 className="text-xs font-semibold text-primary">
                Recorded notes
              </h5>
            </div>

            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
              {progress.notes}
            </p>
          </section>
        )}
      </div>
    </article>
  );
}