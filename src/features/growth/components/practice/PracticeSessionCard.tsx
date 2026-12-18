import {
  CalendarDays,
  Clock,
  Pencil,
  History,
  RotateCcw,
  Archive,
} from "lucide-react";

import type { GrowthPracticeSession } from "@/types/growth/practice";

import { formatPracticeDuration } from "../../shared/practicePresentation";

interface Props {
  session: GrowthPracticeSession;
  disabled: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onDetails: () => void;
  onLifecycle: () => void;
}

export default function PracticeSessionCard({
  session,
  disabled,
  canEdit,
  onEdit,
  onDetails,
  onLifecycle,
}: Props) {
  const voided = session.status === "voided";

  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <h4 className="min-w-0 break-words font-semibold">
          {session.title}
        </h4>

        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${
            voided
              ? "bg-warning/10 text-warning"
              : "bg-primary/10 text-primary"
          }`}
        >
          {voided ? "Voided" : "Recorded"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="h-4 w-4" />
          {new Date(session.startedAt).toLocaleDateString()}
        </span>

        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-4 w-4" />
          {formatPracticeDuration(session.durationMs)}
        </span>

        <span className="capitalize">
          {session.source}
        </span>
      </div>

      {session.notes && (
        <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted">
          {session.notes}
        </p>
      )}

      {session.reflection && (
        <div className="rounded-xl bg-primary/5 p-3">
          <p className="mb-1 text-xs font-medium text-primary">
            Reflection
          </p>

          <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm">
            {session.reflection}
          </p>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
        <button
          type="button"
          className="button-secondary inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onDetails}
        >
          <History className="h-4 w-4" />
          Details
        </button>

        {!voided && (
          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={disabled || !canEdit}
            title={
              !canEdit
                ? "Association information must be available before correcting."
                : undefined
            }
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" />
            Correct
          </button>
        )}

        <button
          type="button"
          className="button-secondary inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onLifecycle}
        >
          {voided ? (
            <RotateCcw className="h-4 w-4" />
          ) : (
            <Archive className="h-4 w-4" />
          )}

          {voided ? "Restore" : "Void"}
        </button>
      </div>
    </article>
  );
}
