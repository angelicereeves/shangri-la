import {
  Target,
  CalendarDays,
  Star,
  Pin,
  ArrowRight,
  CheckCircle2,
  Archive,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import {
  goalStatusLabels,
  goalMeasurementLabels,
  getGoalDisplayProgress,
  formatGoalProgress,
  formatGoalDate,
} from "../utils/goalPresentation";

interface GoalCardProps {
  goal: Goal;
  categoryName?: string;
  onOpen?: (goal: Goal) => void;
  onFavorite?: (goal: Goal) => void;
  onPin?: (goal: Goal) => void;
  disabled?: boolean;
}

export default function GoalCard({
  goal,
  categoryName,
  onOpen,
  onFavorite,
  onPin,
  disabled = false,
}: GoalCardProps) {
  const progress = getGoalDisplayProgress(goal);
  const archived = goal.archivedAt !== undefined;

  return (
    <article className="group flex min-w-0 flex-col gap-4 rounded-2xl border border-primary/15 bg-primary/5 p-5 transition-colors hover:border-primary/30">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {archived ? (
            <Archive className="h-5 w-5" />
          ) : goal.status === "completed" ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <Target className="h-5 w-5" />
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={goal.isPinned ? "Unpin goal" : "Pin goal"}
            aria-pressed={goal.isPinned}
            disabled={disabled || archived || !onPin}
            onClick={() => onPin?.(goal)}
            className={`rounded-lg p-2 transition-colors hover:bg-primary/10 disabled:opacity-50 ${
              goal.isPinned ? "text-primary" : "text-muted"
            }`}
          >
            <Pin
              className="h-4 w-4"
              fill={goal.isPinned ? "currentColor" : "none"}
            />
          </button>

          <button
            type="button"
            aria-label={goal.isFavorite ? "Remove favorite" : "Add favorite"}
            aria-pressed={goal.isFavorite}
            disabled={disabled || archived || !onFavorite}
            onClick={() => onFavorite?.(goal)}
            className={`rounded-lg p-2 transition-colors hover:bg-primary/10 disabled:opacity-50 ${
              goal.isFavorite ? "text-primary" : "text-muted"
            }`}
          >
            <Star
              className="h-4 w-4"
              fill={goal.isFavorite ? "currentColor" : "none"}
            />
          </button>
        </div>
      </div>

      <div className="min-w-0">
        <h3 className="break-words text-lg font-semibold leading-snug">
          {goal.title}
        </h3>

        {goal.description && (
          <p className="mt-2 line-clamp-2 break-words text-sm leading-relaxed text-muted">
            {goal.description}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
          {archived ? "Archived" : goalStatusLabels[goal.status]}
        </span>

        <span className="rounded-full border border-primary/15 px-2.5 py-1 text-xs text-muted">
          {goalMeasurementLabels[goal.measurement.type]}
        </span>

        {categoryName && (
          <span className="max-w-full break-words rounded-full border border-primary/15 px-2.5 py-1 text-xs text-muted">
            {categoryName}
          </span>
        )}

        {goal.priority !== undefined && (
          <span className="rounded-full border border-primary/15 px-2.5 py-1 text-xs capitalize text-muted">
            {goal.priority} priority
          </span>
        )}
      </div>

      <div className="mt-auto space-y-2 pt-2">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted">Progress</span>

          <span className="font-semibold tabular-nums text-primary">
            {progress === null ? "—" : formatGoalProgress(progress)}
          </span>
        </div>

        {progress !== null ? (
          <div
            role="progressbar"
            aria-label={`${goal.title} progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2 overflow-hidden rounded-full bg-primary/10"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : (
          <p className="text-xs text-muted">
            Measurable progress is not yet available.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary/10 pt-4">
        <span className="inline-flex items-center gap-2 text-xs text-muted">
          <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />

          {goal.planning.targetDate
            ? formatGoalDate(goal.planning.targetDate)
            : "No target date"}
        </span>

        <button
          type="button"
          disabled={!onOpen || disabled}
          onClick={() => onOpen?.(goal)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline disabled:opacity-50"
        >
          View goal
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
