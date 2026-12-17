import {
  Archive,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Star,
} from "lucide-react";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  formatLearningProgress,
  LEARNING_STATUS_LABELS,
  LEARNING_TYPE_LABELS,
} from "../../shared/learningPresentation";

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";

interface LearningCardProps {
  item: GrowthLearningItem;
  associationIndex: GrowthAssociationIndex;
  actionsDisabled?: boolean;
  onEdit: (item: GrowthLearningItem) => void;
  onDetails: (item: GrowthLearningItem) => void;
  detailsDisabled?: boolean;
}

export default function LearningCard({
  item,
  associationIndex,
  actionsDisabled = false,
  onEdit,
  onDetails,
  detailsDisabled = false,
}: LearningCardProps) {
  const archived = item.archivedAt !== undefined;
  const completed = item.status === "completed";
  const progress = item.progressBasisPoints / 100;

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <BookOpen
            className="h-5 w-5"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-primary">
            {LEARNING_TYPE_LABELS[item.type]}
          </p>

          <h3 className="mt-1 break-words font-semibold">
            {item.title}
          </h3>

          {item.provider && (
            <p className="mt-1 break-words text-xs text-muted">
              {item.provider}
            </p>
          )}
        </div>

        {item.favorite && (
          <Star
            className="h-5 w-5 shrink-0 fill-current text-warning"
            aria-label="Favorite"
          />
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            completed
              ? "bg-success/10 text-success"
              : item.status === "in-progress"
                ? "bg-primary/10 text-primary"
                : "bg-surface-secondary text-muted"
          }`}
        >
          {LEARNING_STATUS_LABELS[item.status]}
        </span>

        {archived && (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-3 py-1 text-xs text-muted">
            <Archive className="h-3 w-3" />
            Archived
          </span>
        )}
      </div>

      {item.description && (
        <p className="mt-4 line-clamp-3 break-words text-sm leading-relaxed text-muted">
          {item.description}
        </p>
      )}

      <div className="mt-5 rounded-xl bg-surface-secondary p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-muted">
            Learning progress
          </span>

          <span className="text-sm font-semibold">
            {formatLearningProgress(
              item.progressBasisPoints,
            )}
          </span>
        </div>

        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-border"
          role="progressbar"
          aria-label={`${item.title} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div
            className={`h-full rounded-full ${
              completed ? "bg-success" : "bg-primary"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
          <span>
            {item.progressMode === "units"
              ? `${item.completedUnits} of ${item.totalUnits} units`
              : "Manual progress"}
          </span>

          {completed && (
            <CheckCircle2
              className="h-4 w-4 text-success"
              aria-label="Completed"
            />
          )}
        </div>
      </div>

      <div className="mt-auto space-y-4 pt-5">
        <div className="border-t border-border pt-4">
          <GrowthAssociationSummary
            references={item}
            index={associationIndex}
            compact
          />
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
          {item.targetCompletionDate && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" />
              Due {item.targetCompletionDate}
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={detailsDisabled}
            className="button-primary inline-flex items-center gap-2 text-sm"
            onClick={() => onDetails(item)}
          >
            <BookOpen className="h-4 w-4" />
            View learning
          </button>

          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="button-secondary inline-flex items-center gap-2 text-sm"
            >
              <ExternalLink className="h-4 w-4" />
              Open resource
            </a>
          )}

          {!archived && (
            <button
              type="button"
              disabled={actionsDisabled}
              className="button-secondary inline-flex items-center gap-2 text-sm"
              onClick={() => onEdit(item)}
            >
              <Pencil className="h-4 w-4" />
              Edit
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
