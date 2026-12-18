"use client";

import { useId, useState } from "react";

import {
  Check,
  ChevronDown,
  Clock3,
  Ellipsis,
  LoaderCircle,
  Pencil,
  Play,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import type {
  DailyActivityRecord,
  ResolvedScheduleActivity,
} from "@/types/schedule";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import type {
  TimelineActivityAction,
} from "../daily/DailyTimeline";

import {
  useActivityProgressActions,
} from "@/features/schedule/hooks/useActivityProgressActions";

import {
  getActivityDuration,
} from "@/features/schedule/utils/activities";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import {
  getActivityCompletionPercentage,
  isActivityFinished,
} from "@/features/schedule/utils/progress";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
  getActivityCategoryLabel,
  formatActivityPriority,
} from "@/features/schedule/utils/activityAppearance";

import ActivityStatusBadge from "./ActivityStatusBadge";
import ActivityProgressControls from "./ActivityProgressControls";

/* =========================================================
   Component types
========================================================= */

interface ScheduleActivityCardProps {
  daily: UseDailyScheduleResult;

  item: DailyActivityRecord;

  canEditStructure: boolean;

  canEditProgress: boolean;

  onActivityAction?: (
    action: TimelineActivityAction,
    activity: ResolvedScheduleActivity
  ) => void;
}

type QuickAction =
  | "start"
  | "complete";

interface ManagementButtonProps {
  icon: LucideIcon;

  label: string;

  destructive?: boolean;

  disabled?: boolean;

  onClick: () => void;
}

/* =========================================================
   Shared styles
========================================================= */

const SECONDARY_BUTTON_CLASS_NAME =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";

const COMPLETE_BUTTON_CLASS_NAME =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-xs font-semibold text-success transition-colors hover:bg-success/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success disabled:cursor-not-allowed disabled:opacity-50";

/* =========================================================
   Activity card wrapper

   Local interface state is isolated by date and occurrence.
========================================================= */

export default function ScheduleActivityCard(
  props: ScheduleActivityCardProps
) {
  const { daily, item } = props;

  return (
    <ScheduleActivityCardContent
      key={JSON.stringify([
        daily.dateKey,
        item.activity.occurrenceId,
      ])}
      {...props}
    />
  );
}

/* =========================================================
   Activity card content
========================================================= */

function ScheduleActivityCardContent({
  daily,
  item,
  canEditStructure,
  canEditProgress,
  onActivityAction,
}: ScheduleActivityCardProps) {
  const { activity, progress } = item;

  const {
    start,
    complete,
    isActivitySaving,
  } = useActivityProgressActions();

  const [expanded, setExpanded] =
    useState(false);

  const [showManagement, setShowManagement] =
    useState(false);

  const [pendingAction, setPendingAction] =
    useState<QuickAction | null>(null);

  const [actionError, setActionError] =
    useState<string | null>(null);

  const progressId = useId();

  const managementId = useId();

  const titleId = useId();

  /* -------------------------------------------------------
     Shared activity appearance
  ------------------------------------------------------- */

  const Icon = (ACTIVITY_ICONS[activity.icon] ?? ACTIVITY_ICONS.activity).icon;

  const color = getActivityColorAppearance(
    activity.color
  );

  const categoryLabel = getActivityCategoryLabel(
    activity.category
  );

  const priorityLabel = formatActivityPriority(
    activity.priority
  );

  const plannedMinutes = getActivityDuration(
    activity.timing
  );

  const completionPercentage =
    getActivityCompletionPercentage(progress);

  /* -------------------------------------------------------
     Activity state
  ------------------------------------------------------- */

  const completed =
    progress.status === "completed";

  const inProgress =
    progress.status === "in-progress";

  const partiallyCompleted =
    progress.status === "partially-completed";

  const cancelled =
    progress.status === "cancelled";

  const skipped =
    progress.status === "skipped";

  const finished =
    isActivityFinished(progress.status);

  const activitySaving =
    isActivitySaving(activity.occurrenceId);

  const busy =
    daily.saving ||
    daily.refreshing ||
    activitySaving ||
    pendingAction !== null;

  const progressEditable =
    canEditProgress &&
    daily.enabled &&
    !daily.isFinalized &&
    !daily.isFuture &&
    Boolean(daily.schedule);

  const canStart =
    progressEditable &&
    (
      progress.status === "pending" ||
      partiallyCompleted
    );

  const canComplete =
    progressEditable &&
    !completed &&
    !cancelled &&
    !skipped;

  const canManage =
    canEditStructure &&
    !daily.isFinalized &&
    !daily.isPast &&
    daily.override?.mode !== "replace-template" &&
    typeof onActivityAction === "function";

  const hasOriginalOverride =
    daily.override?.mode === "modify" &&
    Boolean(activity.sourceActivityId) &&
    daily.override.activityOverrides.some(
      (activityOverride) =>
        activityOverride.activityId ===
          activity.sourceActivityId &&
        activityOverride.action === "update"
    );

  const showProgressBar =
    inProgress ||
    partiallyCompleted ||
    completed;

  /* -------------------------------------------------------
     Quick progress mutations

     Existing services handle automatic initialization,
     validation, persistence, and provider cache updates.
  ------------------------------------------------------- */

  async function handleQuickAction(
    action: QuickAction
  ): Promise<void> {
    if (
      busy ||
      expanded ||
      !progressEditable ||
      !daily.schedule
    ) {
      return;
    }

    if (action === "start" && !canStart) {
      return;
    }

    if (action === "complete" && !canComplete) {
      return;
    }

    setActionError(null);

    setPendingAction(action);

    try {
      const initialSchedule =
        daily.record
          ? undefined
          : daily.schedule;

      if (action === "start") {
        await start(
          daily.dateKey,
          activity.occurrenceId,
          initialSchedule
        );
      } else {
        await complete(
          daily.dateKey,
          activity.occurrenceId,
          initialSchedule
        );
      }
    } catch {
      setActionError(
        action === "start"
          ? "Unable to start this activity. Please try again."
          : "Unable to complete this activity. Please try again."
      );
    } finally {
      setPendingAction(null);
    }
  }

  /* -------------------------------------------------------
     Structural management

     Structural operations are delegated to the parent.
     No direct override mutations are performed here.
  ------------------------------------------------------- */

  function handleManagementAction(
    action: TimelineActivityAction
  ): void {
    if (
      busy ||
      expanded ||
      !canManage ||
      !onActivityAction
    ) {
      return;
    }

    if (
      action === "restore" &&
      !hasOriginalOverride
    ) {
      return;
    }

    setShowManagement(false);

    onActivityAction(
      action,
      activity
    );
  }

  /* -------------------------------------------------------
     Interface controls
  ------------------------------------------------------- */

  function toggleProgressControls(): void {
    if (busy || !progressEditable) {
      return;
    }

    setShowManagement(false);

    setExpanded(
      (previous) => !previous
    );
  }

  function toggleManagement(): void {
    if (
      busy ||
      expanded ||
      !canManage
    ) {
      return;
    }

    setShowManagement(
      (previous) => !previous
    );
  }

  /* -------------------------------------------------------
     Main activity card
  ------------------------------------------------------- */

  return (
    <article
      aria-labelledby={titleId}
      aria-busy={
        activitySaving ||
        pendingAction !== null
      }
      className={[
        "min-w-0 overflow-hidden rounded-xl",
        "border border-l-4 border-border",
        "bg-surface transition-colors",
        color.border,
      ].join(" ")}
    >
      <div className="space-y-4 p-4">
        {/* Activity heading */}

        <div className="flex items-start gap-3">
          <div
            style={color.style}
            className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${color.background} ${color.foreground}`}
          >
            <Icon
              size={22}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4
                id={titleId}
                className="break-words text-sm font-semibold leading-snug text-foreground sm:text-base"
              >
                {activity.title}
              </h4>

              {activity.optional && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  Optional
                </span>
              )}
            </div>

            {/* Category and timing */}

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>{categoryLabel}</span>

              {plannedMinutes > 0 && (
                <>
                  <span aria-hidden="true">
                    ·
                  </span>

                  <span className="inline-flex items-center gap-1">
                    <Clock3
                      size={12}
                      aria-hidden="true"
                    />

                    {formatScheduleDuration(
                      plannedMinutes
                    )}
                  </span>
                </>
              )}

              {activity.timing.mode ===
                "all-day" && (
                <>
                  <span aria-hidden="true">
                    ·
                  </span>

                  <span>All day</span>
                </>
              )}
            </div>
          </div>

          {/* Management toggle */}

          {canManage && (
            <button
              type="button"
              disabled={busy || expanded}
              aria-label={`Manage ${activity.title}`}
              aria-expanded={showManagement}
              aria-controls={managementId}
              onClick={toggleManagement}
              className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Ellipsis
                size={20}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {/* Activity metadata */}

        <div className="flex flex-wrap items-center gap-2">
          <ActivityStatusBadge
            status={progress.status}
          />

          {priorityLabel && (
            <span className="rounded-md border border-border px-2 py-1 text-[10px] font-medium text-muted">
              {priorityLabel} priority
            </span>
          )}

          {activity.isOverride && (
            <span className="rounded-md bg-primary/5 px-2 py-1 text-[10px] font-medium text-primary">
              Customized
            </span>
          )}

          {activitySaving && (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <LoaderCircle
                size={12}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />

              Saving
            </span>
          )}
        </div>

        {/* Activity description */}

        {activity.description?.trim() && (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
            {activity.description}
          </p>
        )}

        {/* Activity completion */}

        {showProgressBar && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-muted">
                Activity progress
              </span>

              <span className="font-semibold tabular-nums text-foreground">
                {completionPercentage}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-label={`${activity.title} completion`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={completionPercentage}
              className="h-2 overflow-hidden rounded-full bg-surface-secondary"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${
                  completed
                    ? "bg-success"
                    : partiallyCompleted
                      ? "bg-warning"
                      : "bg-primary"
                }`}
                style={{
                  width: `${completionPercentage}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Recorded duration */}

        {progress.actualDurationMinutes !==
          undefined && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Timer
              size={14}
              aria-hidden="true"
            />

            <span>Actual duration:</span>

            <span className="font-medium text-foreground">
              {formatScheduleDuration(
                progress.actualDurationMinutes
              )}
            </span>
          </div>
        )}

        {/* Structural management panel */}

        {canManage && (
          <div
            id={managementId}
            hidden={!showManagement}
          >
            {showManagement && (
              <div className="space-y-1 rounded-xl border border-border bg-background p-2">
                <ManagementButton
                  icon={Pencil}
                  label="Edit activity"
                  disabled={busy}
                  onClick={() =>
                    handleManagementAction("edit")
                  }
                />

                {hasOriginalOverride && (
                  <ManagementButton
                    icon={RotateCcw}
                    label="Restore original activity"
                    disabled={busy}
                    onClick={() =>
                      handleManagementAction("restore")
                    }
                  />
                )}

                <ManagementButton
                  icon={Trash2}
                  label="Remove from this day"
                  destructive
                  disabled={busy}
                  onClick={() =>
                    handleManagementAction("remove")
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* Quick progress controls */}

        {progressEditable && (
          <div className="flex flex-wrap items-center gap-2">
            {!expanded && canStart && (
              <button
                type="button"
                disabled={busy}
                aria-label={`${
                  partiallyCompleted
                    ? "Resume"
                    : "Start"
                } ${activity.title}`}
                onClick={() => {
                  void handleQuickAction("start");
                }}
                className={
                  SECONDARY_BUTTON_CLASS_NAME
                }
              >
                {pendingAction === "start" ? (
                  <LoaderCircle
                    size={15}
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Play
                    size={15}
                    aria-hidden="true"
                  />
                )}

                {pendingAction === "start"
                  ? "Starting..."
                  : partiallyCompleted
                    ? "Resume"
                    : "Start"}
              </button>
            )}

            {!expanded && canComplete && (
              <button
                type="button"
                disabled={busy}
                aria-label={`Mark ${activity.title} complete`}
                onClick={() => {
                  void handleQuickAction("complete");
                }}
                className={
                  COMPLETE_BUTTON_CLASS_NAME
                }
              >
                {pendingAction === "complete" ? (
                  <LoaderCircle
                    size={15}
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Check
                    size={15}
                    strokeWidth={2.5}
                    aria-hidden="true"
                  />
                )}

                {pendingAction === "complete"
                  ? "Completing..."
                  : "Mark Complete"}
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              aria-expanded={expanded}
              aria-controls={progressId}
              aria-label={`${
                expanded
                  ? "Hide"
                  : "Show"
              } progress controls for ${activity.title}`}
              onClick={toggleProgressControls}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-muted transition-colors hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {expanded
                ? "Hide details"
                : finished
                  ? "View details"
                  : "More options"}

              <ChevronDown
                size={15}
                aria-hidden="true"
                className={`transition-transform motion-reduce:transition-none ${
                  expanded
                    ? "rotate-180"
                    : ""
                }`}
              />
            </button>
          </div>
        )}

        {/* Saved activity progress notes */}

        {(!expanded || !progressEditable) &&
          progress.notes?.trim() && (
            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold text-foreground">
                Recorded notes
              </p>

              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
                {progress.notes}
              </p>
            </div>
          )}

        {/* Activity instructions */}

        {activity.notes?.trim() && (
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-xs font-semibold text-foreground">
              Activity instructions
            </p>

            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
              {activity.notes}
            </p>
          </div>
        )}

        {/* Quick-action error */}

        {actionError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-lg border border-danger/20 bg-danger/5 p-3 text-xs text-danger"
          >
            <p>{actionError}</p>

            <button
              type="button"
              aria-label="Dismiss activity error"
              onClick={() =>
                setActionError(null)
              }
              className="shrink-0 rounded-md p-1 focus-visible:outline-2 focus-visible:outline-danger"
            >
              <X
                size={14}
                aria-hidden="true"
              />
            </button>
          </div>
        )}
      </div>

      {/* Expanded progress controls */}

      {progressEditable && (
        <div
          id={progressId}
          hidden={!expanded}
        >
          {expanded && (
            <div className="border-t border-border bg-background/50 p-4">
              <ActivityProgressControls
                daily={daily}
                item={item}
                disabled={busy}
              />
            </div>
          )}
        </div>
      )}

      {/* Accessible mutation announcements */}

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {pendingAction === "start"
          ? `Starting ${activity.title}.`
          : pendingAction === "complete"
            ? `Completing ${activity.title}.`
            : ""}
      </div>
    </article>
  );
}

/* =========================================================
   Management button
========================================================= */

function ManagementButton({
  icon: Icon,
  label,
  destructive = false,
  disabled = false,
  onClick,
}: ManagementButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        destructive
          ? "text-danger hover:bg-danger/10"
          : "text-foreground hover:bg-primary/10 hover:text-primary"
      }`}
    >
      <Icon
        size={15}
        aria-hidden="true"
      />

      {label}
    </button>
  );
}