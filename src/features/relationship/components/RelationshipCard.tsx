"use client";

import {
  Heart,
  CalendarDays,
  Link2,
  LockKeyhole,
  Pencil,
  Archive,
  ArchiveRestore,
} from "lucide-react";

import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

interface RelationshipCardProps {
  relationship: RelationshipRecord;
  onEdit: (relationship: RelationshipRecord) => void;
  onArchive: (relationship: RelationshipRecord) => void;
  onRestore: (relationship: RelationshipRecord) => void;
  disabled?: boolean;
}

export default function RelationshipCard({
  relationship,
  onEdit,
  onArchive,
  onRestore,
  disabled = false,
}: RelationshipCardProps) {
  const archived = relationship.status === "archived";

  const category =
    relationship.category === "custom"
      ? relationship.customCategory ?? "Custom"
      : relationship.category;

  return (
    <article className="surface-card flex min-w-0 flex-col gap-5 p-5">
      <div className="flex items-start gap-4">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-foreground"
          style={{
            borderBottom: relationship.color
              ? `4px solid ${relationship.color}`
              : undefined,
          }}
        >
          <Heart size={22} aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="break-words font-heading text-xl font-semibold">
            {relationship.name}
          </h3>

          <p className="mt-1 text-sm capitalize text-muted">
            {category}
          </p>
        </div>

        {archived && (
          <span className="rounded-full bg-surface-secondary px-3 py-1 text-xs font-semibold text-muted">
            Archived
          </span>
        )}
      </div>

      {relationship.description && (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
          {relationship.description}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <span className="badge">
          {relationship.connectionId ? (
            <>
              <Link2 size={13} aria-hidden="true" />
              Linked record
            </>
          ) : (
            <>
              <LockKeyhole size={13} aria-hidden="true" />
              Private record
            </>
          )}
        </span>

        {relationship.importantDates.length > 0 && (
          <span className="badge">
            <CalendarDays size={13} aria-hidden="true" />
            {relationship.importantDates.length} important{" "}
            {relationship.importantDates.length === 1
              ? "date"
              : "dates"}
          </span>
        )}
      </div>

      {relationship.startDate && (
        <div className="rounded-xl bg-surface-secondary p-3">
          <p className="text-xs font-semibold text-muted">
            Relationship since
          </p>

          <p className="mt-1 text-sm font-medium">
            {new Date(
              `${relationship.startDate}T12:00:00Z`,
            ).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
              timeZone: "UTC",
            })}
          </p>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
        {archived ? (
          <button
            type="button"
            className="button-ghost"
            disabled={disabled}
            onClick={() => onRestore(relationship)}
          >
            <ArchiveRestore size={16} aria-hidden="true" />
            Restore
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button-ghost"
              disabled={disabled}
              onClick={() => onEdit(relationship)}
            >
              <Pencil size={16} aria-hidden="true" />
              Edit
            </button>

            <button
              type="button"
              className="button-ghost"
              disabled={disabled}
              onClick={() => onArchive(relationship)}
            >
              <Archive size={16} aria-hidden="true" />
              Archive
            </button>
          </>
        )}
      </div>
    </article>
  );
}
