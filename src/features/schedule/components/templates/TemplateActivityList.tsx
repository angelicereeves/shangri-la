"use client";

import {
  AlertCircle,
  Clock,
  ListChecks,
  Plus,
} from "lucide-react";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleActivity,
} from "@/types/schedule";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import TemplateActivityCard from "./TemplateActivityCard";

/* =========================================================
   Component types
========================================================= */

interface TemplateActivityListProps {
  activities: ScheduleActivity[];

  maximumActivities: number;

  plannedMinutes: number;

  disabled?: boolean;

  error?: string;

  onAdd: () => void;

  onEdit: (activityId: EntityId) => void;

  onDuplicate: (activityId: EntityId) => void;

  onRemove: (activityId: EntityId) => void;

  onMove: (
    activityId: EntityId,
    direction: "up" | "down"
  ) => void;
}

/* =========================================================
   Template activity list
========================================================= */

export default function TemplateActivityList({
  activities,
  maximumActivities,
  plannedMinutes,
  disabled = false,
  error,
  onAdd,
  onEdit,
  onDuplicate,
  onRemove,
  onMove,
}: TemplateActivityListProps) {
  const activityCount = activities.length;

  const requiredCount = activities.filter(
    (activity) => !activity.optional
  ).length;

  const optionalCount =
    activityCount - requiredCount;

  const limitReached =
    activityCount >= maximumActivities;

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">

      {/* Section heading */}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ListChecks
              size={20}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0">
            <h3 className="font-semibold text-foreground">
              Template activities
            </h3>

            <p className="mt-1 text-sm leading-relaxed text-muted">
              Build the routine one activity at a time.
            </p>
          </div>
        </div>

        {activityCount > 0 && (
          <button
            type="button"
            disabled={disabled || limitReached}
            onClick={onAdd}
            className="button-primary w-full shrink-0 sm:w-auto"
          >
            <Plus
              size={18}
              aria-hidden="true"
            />

            Add activity
          </button>
        )}
      </header>

      {/* Validation error */}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          <AlertCircle
            size={17}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <p>{error}</p>
        </div>
      )}

      {/* Activity summary */}

      {activityCount > 0 && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <div className="rounded-xl bg-surface-secondary p-3">
            <p className="text-xs text-muted">
              Activities
            </p>

            <p className="mt-1 text-xl font-semibold text-foreground">
              {activityCount}

              <span className="ml-1 text-xs font-normal text-muted">
                / {maximumActivities}
              </span>
            </p>
          </div>

          <div className="rounded-xl bg-surface-secondary p-3">
            <p className="text-xs text-muted">
              Required
            </p>

            <p className="mt-1 text-xl font-semibold text-foreground">
              {requiredCount}
            </p>
          </div>

          <div className="rounded-xl bg-surface-secondary p-3">
            <p className="text-xs text-muted">
              Optional
            </p>

            <p className="mt-1 text-xl font-semibold text-foreground">
              {optionalCount}
            </p>
          </div>

          <div className="rounded-xl bg-surface-secondary p-3">
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <Clock
                size={13}
                aria-hidden="true"
              />

              Planned time
            </p>

            <p className="mt-1 break-words text-lg font-semibold text-foreground">
              {plannedMinutes > 0
                ? formatScheduleDuration(
                    plannedMinutes
                  )
                : "—"}
            </p>
          </div>
        </div>
      )}

      {/* Activity limit */}

      {limitReached && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-warning/20 bg-warning/5 p-3 text-sm text-warning"
        >
          <AlertCircle
            size={17}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <p>
            You have reached the maximum of{" "}
            {maximumActivities} activities for this
            template.
          </p>
        </div>
      )}

      {/* Empty activity collection */}

      {activityCount === 0 ? (
        <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background p-6 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <ListChecks
              size={30}
              aria-hidden="true"
            />
          </div>

          <h4 className="mt-5 text-lg font-semibold text-foreground">
            Every routine starts somewhere
          </h4>

          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Add your first activity to start
            creating a routine that supports your
            goals and everyday life.
          </p>

          <button
            type="button"
            disabled={disabled || limitReached}
            onClick={onAdd}
            className="button-primary mt-5"
          >
            <Plus
              size={18}
              aria-hidden="true"
            />

            Add your first activity
          </button>
        </div>
      ) : (
        <>
          {/* Ordering guidance */}

          <p className="text-xs leading-relaxed text-muted">
            Use the arrow controls to rearrange
            activities in your template.
          </p>

          {/* Activity collection */}

          <ol className="min-w-0 space-y-3">
            {activities.map(
              (activity, index) => (
                <li
                  key={activity.id}
                  className="min-w-0"
                >
                  <TemplateActivityCard
                    activity={activity}
                    position={index}
                    totalActivities={activityCount}
                    disabled={disabled}
                    canDuplicate={!limitReached}
                    onEdit={() =>
                      onEdit(activity.id)
                    }
                    onDuplicate={() =>
                      onDuplicate(activity.id)
                    }
                    onRemove={() =>
                      onRemove(activity.id)
                    }
                    onMoveUp={() =>
                      onMove(activity.id, "up")
                    }
                    onMoveDown={() =>
                      onMove(activity.id, "down")
                    }
                  />
                </li>
              )
            )}
          </ol>

          {/* Add another activity */}

          {!limitReached && (
            <button
              type="button"
              disabled={disabled}
              onClick={onAdd}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 py-3 text-sm font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-40"
            >
              <Plus
                size={18}
                aria-hidden="true"
              />

              Add another activity
            </button>
          )}
        </>
      )}
    </section>
  );
}