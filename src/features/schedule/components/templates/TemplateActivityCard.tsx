"use client";

import {
  ArrowDown,
  ArrowUp,
  Clock,
  Copy,
  GripVertical,
  Pencil,
  Trash2,
} from "lucide-react";

import type {
  ScheduleActivity,
} from "@/types/schedule";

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
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

/* =========================================================
   Component types
========================================================= */

interface TemplateActivityCardProps {
  activity: ScheduleActivity;

  position: number;

  totalActivities: number;

  disabled?: boolean;

  canDuplicate: boolean;

  onEdit: () => void;

  onDuplicate: () => void;

  onRemove: () => void;

  onMoveUp: () => void;

  onMoveDown: () => void;
}

/* =========================================================
   Activity timing
========================================================= */

function getTimingLabel(
  activity: ScheduleActivity
): string {
  const { timing } = activity;

  if (timing.mode === "all-day") {
    return "All day";
  }

  if (timing.mode === "flexible") {
    return "Flexible";
  }

  if (timing.startTime && timing.endTime) {
    return `${timing.startTime} – ${timing.endTime}${
      timing.endsNextDay ? " (+1 day)" : ""
    }`;
  }

  return "Fixed time";
}

/* =========================================================
   Shared action styles
========================================================= */

const ACTION_CLASS_NAME =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted transition-colors hover:bg-surface-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30";

/* =========================================================
   Template activity card
========================================================= */

export default function TemplateActivityCard({
  activity,
  position,
  totalActivities,
  disabled = false,
  canDuplicate,
  onEdit,
  onDuplicate,
  onRemove,
  onMoveUp,
  onMoveDown,
}: TemplateActivityCardProps) {
  const appearance =
    getActivityColorAppearance(activity.color);

  const Icon = (
    ACTIVITY_ICONS[activity.icon] ??
    ACTIVITY_ICONS.activity
  ).icon;

  const duration =
    getActivityDuration(activity.timing);

  return (
    <article
      style={appearance.style}
      className={`min-w-0 overflow-hidden rounded-2xl border border-l-4 border-border bg-surface ${appearance.border}`}
    >
      <div className="p-4 sm:p-5">

        {/* Activity identity */}

        <div className="flex items-start gap-3">
          <div className="hidden shrink-0 flex-col items-center gap-1 pt-1 text-muted sm:flex">
            <GripVertical
              size={18}
              aria-hidden="true"
            />

            <span className="text-[10px] font-medium">
              {position + 1}
            </span>
          </div>

          <div
            style={appearance.style}
            className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${appearance.background} ${appearance.foreground}`}
          >
            <Icon
              size={23}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1">
            <h4 className="break-words font-semibold text-foreground">
              {activity.title}
            </h4>

            <p className="mt-1 text-xs text-muted">
              {getActivityCategoryLabel(
                activity.category
              )}
            </p>

            {activity.description && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
                {activity.description}
              </p>
            )}
          </div>
        </div>

        {/* Activity metadata */}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-secondary px-3 py-1.5 text-xs font-medium text-foreground">
            <Clock
              size={13}
              aria-hidden="true"
            />

            {getTimingLabel(activity)}
          </span>

          {duration > 0 && (
            <span className="rounded-full bg-surface-secondary px-3 py-1.5 text-xs text-muted">
              {formatScheduleDuration(duration)}
            </span>
          )}

          <span className="rounded-full border border-border px-3 py-1.5 text-xs text-muted">
            {formatActivityPriority(
              activity.priority
            )}{" "}
            priority
          </span>

          <span
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              activity.optional
                ? "bg-surface-secondary text-muted"
                : "bg-primary/10 text-primary"
            }`}
          >
            {activity.optional
              ? "Optional"
              : "Required"}
          </span>
        </div>

        {/* Activity notes */}

        {activity.notes && (
          <div className="mt-4 rounded-xl bg-background p-3">
            <p className="text-xs font-semibold text-muted">
              Notes
            </p>

            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
              {activity.notes}
            </p>
          </div>
        )}

        {/* Activity management */}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">

          {/* Ordering controls */}

          <div
            role="group"
            aria-label={`Reorder ${activity.title}`}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              disabled={disabled || position === 0}
              onClick={onMoveUp}
              aria-label={`Move ${activity.title} up`}
              title="Move up"
              className={ACTION_CLASS_NAME}
            >
              <ArrowUp
                size={17}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              disabled={
                disabled ||
                position === totalActivities - 1
              }
              onClick={onMoveDown}
              aria-label={`Move ${activity.title} down`}
              title="Move down"
              className={ACTION_CLASS_NAME}
            >
              <ArrowDown
                size={17}
                aria-hidden="true"
              />
            </button>

            <span className="ml-1 text-xs text-muted">
              {position + 1} of {totalActivities}
            </span>
          </div>

          {/* Editing controls */}

          <div
            role="group"
            aria-label={`Manage ${activity.title}`}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              disabled={disabled}
              onClick={onEdit}
              aria-label={`Edit ${activity.title}`}
              title="Edit activity"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary/10 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 disabled:opacity-40"
            >
              <Pencil
                size={15}
                aria-hidden="true"
              />

              Edit
            </button>

            <button
              type="button"
              disabled={
                disabled || !canDuplicate
              }
              onClick={onDuplicate}
              aria-label={`Duplicate ${activity.title}`}
              title="Duplicate activity"
              className={ACTION_CLASS_NAME}
            >
              <Copy
                size={16}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onRemove}
              aria-label={`Remove ${activity.title}`}
              title="Remove activity"
              className={`${ACTION_CLASS_NAME} hover:border-danger/30 hover:bg-danger/10 hover:text-danger`}
            >
              <Trash2
                size={16}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}