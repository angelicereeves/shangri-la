import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  ArrowDown,
  Pencil,
  Layers,
} from "lucide-react";

import type {
  GoalOrganizationEntity,
  GoalOrganizationKind,
} from "@/services/goalOrganizationService";

import {
  organizationPresentation,
  getOrganizationEntityTitle,
  getOrganizationFieldValue,
} from "./goalOrganizationPresentation";

interface GoalOrganizationCardProps {
  kind: GoalOrganizationKind;
  entity: GoalOrganizationEntity;
  disabled: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const controlClass =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-primary/15 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-40";

export default function GoalOrganizationCard({
  kind,
  entity,
  disabled,
  canMoveUp,
  canMoveDown,
  onEdit,
  onArchive,
  onRestore,
  onMoveUp,
  onMoveDown,
}: GoalOrganizationCardProps) {
  const archived = entity.archivedAt !== undefined;
  const title = getOrganizationEntityTitle(entity);

  const icon = getOrganizationFieldValue(entity, "icon");
  const color = getOrganizationFieldValue(entity, "color");

  const safeColor = /^#[0-9a-f]{6}$/i.test(color)
    ? color
    : undefined;

  const fields = organizationPresentation[kind].fields
    .filter(
      (field) =>
        !["name", "title", "icon", "color"].includes(
          field.key,
        ),
    )
    .map((field) => ({
      ...field,
      value: getOrganizationFieldValue(
        entity,
        field.key,
      ),
    }))
    .filter((field) => field.value !== "");

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-primary/15">
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
            style={
              safeColor
                ? {
                    color: safeColor,
                    backgroundColor: `${safeColor}20`,
                  }
                : undefined
            }
          >
            {icon ? (
              <span
                aria-hidden="true"
                className="max-w-full truncate text-xl"
              >
                {icon}
              </span>
            ) : (
              <Layers className="h-5 w-5" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="break-words font-semibold">
              {title}
            </h3>

            {archived && (
              <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-1 text-xs text-muted">
                Archived
              </span>
            )}
          </div>
        </div>

        {fields.map((field) => (
          <div key={field.key}>
            <p className="text-xs font-medium text-muted">
              {field.label}
            </p>

            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
              {field.type === "rating"
                ? `${field.value} / 5`
                : field.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-primary/10 px-4 py-3">
        {archived ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onRestore}
            className={controlClass}
          >
            <ArchiveRestore className="h-4 w-4" />
            Restore
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={disabled}
              onClick={onEdit}
              className={controlClass}
            >
              <Pencil className="h-4 w-4" />
              Edit
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onArchive}
              className={controlClass}
            >
              <Archive className="h-4 w-4" />
              Archive
            </button>

            <div className="ml-auto flex gap-1">
              <button
                type="button"
                aria-label={`Move ${title} up`}
                disabled={disabled || !canMoveUp}
                onClick={onMoveUp}
                className={controlClass}
              >
                <ArrowUp className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label={`Move ${title} down`}
                disabled={disabled || !canMoveDown}
                onClick={onMoveDown}
                className={controlClass}
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}
