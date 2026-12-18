"use client";

import {
  Star,
  Pencil,
  Archive,
  ArchiveRestore,
} from "lucide-react";

import type {
  GrowthPersonalEntity,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import type {
  PersonalKind,
} from "../../shared/personalPresentation";

import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";

interface Props {
  kind: PersonalKind;
  entity: GrowthPersonalEntity;
  associationIndex: GrowthAssociationIndex;
  disabled: boolean;
  onEdit: () => void;
  onLifecycle: () => void;
}

export default function PersonalCard({
  kind,
  entity,
  associationIndex,
  disabled,
  onEdit,
  onLifecycle,
}: Props) {
  const archived = entity.archivedAt !== undefined;

  const desiredOutcome =
    kind === "development-area"
      ? (entity as GrowthDevelopmentArea).desiredOutcome
      : undefined;

  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words text-lg font-semibold">
            {entity.title}
          </h4>

          {archived && (
            <span className="mt-2 inline-block rounded-lg bg-surface-secondary px-2 py-1 text-xs text-muted">
              Archived
            </span>
          )}
        </div>

        {entity.favorite && (
          <Star
            className="h-5 w-5 shrink-0 fill-current text-warning"
            aria-label="Favorite"
          />
        )}
      </div>

      {entity.description && (
        <p className="whitespace-pre-wrap break-words text-sm text-muted">
          {entity.description}
        </p>
      )}

      {entity.motivation && (
        <div className="space-y-2 rounded-xl bg-primary/5 p-3">
          <h5 className="text-xs font-semibold text-primary">
            Why this matters to me
          </h5>

          <p className="whitespace-pre-wrap break-words text-sm">
            {entity.motivation}
          </p>
        </div>
      )}

      {desiredOutcome && (
        <div className="space-y-2 rounded-xl bg-surface-secondary p-3">
          <h5 className="text-xs font-semibold">
            Desired outcome
          </h5>

          <p className="whitespace-pre-wrap break-words text-sm">
            {desiredOutcome}
          </p>
        </div>
      )}

      <GrowthAssociationSummary
        references={{
          organization: entity.organization,
          tagIds: entity.tagIds,
          skillIds: [],
        }}
        index={associationIndex}
        heading="Organization"
        compact
      />

      {entity.notes && (
        <details className="rounded-xl bg-surface-secondary p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Personal notes
          </summary>

          <p className="mt-3 whitespace-pre-wrap break-words text-sm">
            {entity.notes}
          </p>
        </details>
      )}

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {!archived && (
          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={disabled}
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
