import {
  Archive,
  CheckCircle2,
  Circle,
  Clock,
  Pencil,
  PlayCircle,
  RotateCcw,
} from "lucide-react";

import type {
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  LEARNING_UNIT_STATUS_LABELS,
} from "../../shared/learningUnitRequests";

interface Props {
  unit: GrowthLearningUnit;
  actionsDisabled: boolean;
  readOnly: boolean;
  onEdit: (unit: GrowthLearningUnit) => void;
  onToggleCompletion: (unit: GrowthLearningUnit) => void;
  onLifecycle: (unit: GrowthLearningUnit) => void;
}

export default function LearningUnitCard({
  unit,
  actionsDisabled,
  readOnly,
  onEdit,
  onToggleCompletion,
  onLifecycle,
}: Props) {
  const archived = unit.archivedAt !== undefined;
  const completed = unit.status === "completed";

  const StatusIcon = completed
    ? CheckCircle2
    : unit.status === "in-progress"
      ? PlayCircle
      : Circle;

  return (
    <article className="min-w-0 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            completed
              ? "bg-success/10 text-success"
              : "bg-surface-secondary text-muted"
          }`}
        >
          <StatusIcon className="h-5 w-5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">
            Order {unit.order}
          </p>

          <h5 className="mt-1 break-words font-semibold">
            {unit.title}
          </h5>

          <div className="mt-2 flex flex-wrap gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-xs ${
                completed
                  ? "bg-success/10 text-success"
                  : "bg-surface-secondary text-muted"
              }`}
            >
              {LEARNING_UNIT_STATUS_LABELS[unit.status]}
            </span>

            {archived && (
              <span className="rounded-full bg-surface-secondary px-2.5 py-1 text-xs text-muted">
                Archived
              </span>
            )}
          </div>
        </div>
      </div>

      {unit.description && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted">
          {unit.description}
        </p>
      )}

      {unit.estimatedDurationMs !== undefined && (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Clock className="h-4 w-4" />

          Estimated{" "}
          {Number(
            (unit.estimatedDurationMs / 60000).toFixed(2),
          )}{" "}
          minutes
        </p>
      )}

      {unit.completedAt && (
        <p className="mt-2 text-xs text-muted">
          Completed{" "}
          <time dateTime={unit.completedAt}>
            {new Date(unit.completedAt).toLocaleString()}
          </time>
        </p>
      )}

      {unit.notes && (
        <details className="mt-3 rounded-xl bg-surface-secondary p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Unit notes
          </summary>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">
            {unit.notes}
          </p>
        </details>
      )}

      {!readOnly && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
          {!archived && (
            <>
              <button
                type="button"
                disabled={actionsDisabled}
                className="button-primary inline-flex items-center gap-2 text-sm"
                onClick={() => onToggleCompletion(unit)}
              >
                {completed
                  ? <RotateCcw className="h-4 w-4" />
                  : <CheckCircle2 className="h-4 w-4" />}

                {completed
                  ? "Reopen unit"
                  : "Mark complete"}
              </button>

              <button
                type="button"
                disabled={actionsDisabled}
                className="button-secondary inline-flex items-center gap-2 text-sm"
                onClick={() => onEdit(unit)}
              >
                <Pencil className="h-4 w-4" />
                Edit
              </button>
            </>
          )}

          <button
            type="button"
            disabled={actionsDisabled}
            className="button-secondary inline-flex items-center gap-2 text-sm"
            onClick={() => onLifecycle(unit)}
          >
            {archived
              ? <RotateCcw className="h-4 w-4" />
              : <Archive className="h-4 w-4" />}

            {archived ? "Restore" : "Archive"}
          </button>
        </div>
      )}
    </article>
  );
}
