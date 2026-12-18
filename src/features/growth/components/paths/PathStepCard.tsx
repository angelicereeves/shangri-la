"use client";

import {
  ArrowUp,
  ArrowDown,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Link2,
  Pencil,
} from "lucide-react";

import type { GrowthPathStep } from "@/types/growth/paths";
import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthLearningItem } from "@/types/growth/learning";
import type { GrowthPracticeSession } from "@/types/growth/practice";

import {
  getIncompletePathDependencies,
} from "../../shared/pathPresentation";

interface Props {
  step: GrowthPathStep;
  steps: readonly GrowthPathStep[];
  skills: readonly GrowthSkill[];
  learningItems: readonly GrowthLearningItem[];
  practiceSessions: readonly GrowthPracticeSession[];
  disabled: boolean;
  canEdit: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onEdit: () => void;
  onDependencies: () => void;
  onStatus: (status: GrowthPathStep["status"]) => void;
  onArchive: () => void;
  onMove: (direction: -1 | 1) => void;
}

export default function PathStepCard({
  step,
  steps,
  skills,
  learningItems,
  practiceSessions,
  disabled,
  canEdit,
  canMoveUp,
  canMoveDown,
  onEdit,
  onDependencies,
  onStatus,
  onArchive,
  onMove,
}: Props) {
  const archived = step.archivedAt !== undefined;

  const incomplete = getIncompletePathDependencies(
    step,
    steps,
  );

  const associations = [
    {
      label: "Prerequisites",
      ids: step.dependencyIds,
      items: steps,
    },
    {
      label: "Skills",
      ids: step.skillIds,
      items: skills,
    },
    {
      label: "Learning",
      ids: step.learningItemIds,
      items: learningItems,
    },
    {
      label: "Practice",
      ids: step.practiceSessionIds,
      items: practiceSessions,
    },
  ];

  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h5 className="break-words font-semibold">
            {step.title}
          </h5>

          <div className="mt-2 flex flex-wrap gap-2">
            <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs capitalize text-primary">
              {step.status.replaceAll("-", " ")}
            </span>

            {archived && (
              <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs text-muted">
                Archived
              </span>
            )}

            {!archived && incomplete.length > 0 && (
              <span className="rounded-lg bg-warning/10 px-2 py-1 text-xs text-warning">
                {incomplete.length} incomplete prerequisites
              </span>
            )}
          </div>
        </div>

        {step.status === "completed" && (
          <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
        )}
      </div>

      {step.description && (
        <p className="whitespace-pre-wrap break-words text-sm text-muted">
          {step.description}
        </p>
      )}

      {step.targetCompletionDate && (
        <p className="text-xs text-muted">
          Target: {step.targetCompletionDate}
        </p>
      )}

      {associations.map(({ label, ids, items }) =>
        ids.length > 0 ? (
          <div key={label} className="space-y-2">
            <p className="text-xs font-medium text-muted">
              {label}
            </p>

            <div className="flex flex-wrap gap-2">
              {ids.map((id) => (
                <span
                  key={id}
                  className="max-w-full break-words rounded-lg bg-surface-secondary px-2 py-1 text-xs"
                >
                  {items.find((item) => item.id === id)?.title ??
                    "Unavailable association"}
                </span>
              ))}
            </div>
          </div>
        ) : null,
      )}

      {step.notes && (
        <details className="rounded-xl bg-surface-secondary p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Notes
          </summary>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm">
            {step.notes}
          </p>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {!archived && (
          <>
            <select
              aria-label={`Status of ${step.title}`}
              className="input-field max-w-full"
              disabled={disabled}
              value={step.status}
              onChange={(event) =>
                onStatus(
                  event.target.value as GrowthPathStep["status"],
                )
              }
            >
              <option value="not-started">Not started</option>
              <option value="in-progress">In progress</option>
              <option
                value="completed"
                disabled={incomplete.length > 0}
              >
                Completed
              </option>
            </select>

            <button
              type="button"
              className="button-secondary inline-flex items-center gap-2"
              disabled={disabled || !canEdit}
              onClick={onEdit}
            >
              <Pencil className="h-4 w-4" />
              Edit
            </button>

            <button
              type="button"
              className="button-secondary inline-flex items-center gap-2"
              disabled={disabled}
              onClick={onDependencies}
            >
              <Link2 className="h-4 w-4" />
              Prerequisites
            </button>

            <button
              type="button"
              className="button-ghost p-2"
              aria-label={`Move ${step.title} up`}
              disabled={disabled || !canMoveUp}
              onClick={() => onMove(-1)}
            >
              <ArrowUp className="h-4 w-4" />
            </button>

            <button
              type="button"
              className="button-ghost p-2"
              aria-label={`Move ${step.title} down`}
              disabled={disabled || !canMoveDown}
              onClick={() => onMove(1)}
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          </>
        )}

        <button
          type="button"
          className="button-ghost inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onArchive}
        >
          {archived ? (
            <ArchiveRestore className="h-4 w-4" />
          ) : (
            <Archive className="h-4 w-4" />
          )}

          {archived ? "Restore" : "Archive"}
        </button>
      </div>
    </article>
  );
}
