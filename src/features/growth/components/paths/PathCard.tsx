import {
  ArrowRight,
  Archive,
  ArchiveRestore,
  CalendarDays,
  Pencil,
  Star,
} from "lucide-react";

import type { GrowthPath } from "@/types/growth/paths";

import PathProgress from "./PathProgress";

interface Props {
  path: GrowthPath;
  disabled: boolean;
  canEdit: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onLifecycle: () => void;
}

export default function PathCard({
  path,
  disabled,
  canEdit,
  onOpen,
  onEdit,
  onLifecycle,
}: Props) {
  const archived = path.archivedAt !== undefined;

  return (
    <article className="flex min-w-0 flex-col gap-5 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold">
            {path.title}
          </h3>

          <div className="mt-2 flex flex-wrap gap-2">
            <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium capitalize text-primary">
              {path.status.replaceAll("-", " ")}
            </span>

            {archived && (
              <span className="rounded-lg bg-surface-secondary px-2.5 py-1 text-xs text-muted">
                Archived
              </span>
            )}
          </div>
        </div>

        {path.favorite && (
          <Star
            className="h-5 w-5 shrink-0 fill-warning text-warning"
            aria-label="Favorite path"
          />
        )}
      </div>

      {path.description && (
        <p className="line-clamp-3 break-words text-sm text-muted">
          {path.description}
        </p>
      )}

      <PathProgress progress={path} />

      {path.targetCompletionDate && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <CalendarDays className="h-4 w-4 shrink-0" />
          Target: {path.targetCompletionDate}
        </p>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <button
          type="button"
          className="button-primary inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onOpen}
        >
          View path
          <ArrowRight className="h-4 w-4" />
        </button>

        {!archived && (
          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={disabled || !canEdit}
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" />
            Edit
          </button>
        )}

        <button
          type="button"
          className="button-ghost inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onLifecycle}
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
