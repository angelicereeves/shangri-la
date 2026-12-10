"use client";

import { useState } from "react";
import {
  CalendarDays,
  Link2,
  Pencil,
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

import type {
  GoalPersonalWritingKind,
  GoalPersonalWritingEntity,
} from "@/services/goalPersonalWritingService";

import {
  writingPresentation,
  getWritingFieldValue,
  getWritingEntryTitle,
  reviewPeriods,
} from "./goalPersonalWritingPresentation";

import { formatGoalDate } from "../utils/goalPresentation";

interface Props {
  kind: GoalPersonalWritingKind;
  entry: GoalPersonalWritingEntity;
  disabled: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onRestore: () => void;
}

const buttonClass =
  "inline-flex items-center gap-2 rounded-lg border border-primary/15 px-3 py-2 text-xs font-medium disabled:opacity-40";

export default function GoalPersonalWritingCard({
  kind,
  entry,
  disabled,
  onEdit,
  onArchive,
  onRestore,
}: Props) {
  const [expanded, setExpanded] = useState(false);

  const archived = entry.archivedAt !== undefined;

  const fields = writingPresentation[kind].fields
    .filter((field) =>
      field.key !== "title" &&
      field.key !== "dateKey",
    )
    .map((field) => ({
      ...field,
      value: getWritingFieldValue(entry, field.key),
    }))
    .filter((field) => field.value !== "");

  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-primary/15 p-5">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            {writingPresentation[kind].singular}
          </span>

          {archived && (
            <span className="rounded-full border border-primary/15 px-3 py-1 text-xs text-muted">
              Archived
            </span>
          )}
        </div>

        <h3 className="break-words text-lg font-semibold">
          {getWritingEntryTitle(entry)}
        </h3>

        <p className="flex items-center gap-2 text-xs text-muted">
          <CalendarDays className="h-4 w-4" />
          {formatGoalDate(entry.dateKey)}
        </p>
        {"progressRecordId" in entry && entry.progressRecordId && (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Link2 aria-hidden="true" className="h-4 w-4" />
            Progress record linked
          </p>
        )}
      </header>

      <div className="space-y-4">
        {fields.map((field) => {
          const value =
            field.type === "rating"
              ? `${field.value} / 5`
              : field.type === "period"
                ? reviewPeriods.find(
                    (period) => period.value === field.value,
                  )?.label ?? field.value
                : field.value;

          return (
            <div key={field.key}>
              <p className="mb-1 text-xs font-semibold text-muted">
                {field.label}
              </p>

              <p
                className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${
                  !expanded && field.type === "textarea"
                    ? "line-clamp-3"
                    : ""
                }`}
              >
                {value}
              </p>
            </div>
          );
        })}
      </div>

      {fields.some((field) => field.type === "textarea") && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary"
        >
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}

          {expanded ? "Show less" : "Read full entry"}
        </button>
      )}

      <footer className="flex flex-wrap gap-2 border-t border-primary/10 pt-4">
        {archived ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onRestore}
            className={buttonClass}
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
              className={buttonClass}
            >
              <Pencil className="h-4 w-4" />
              Edit
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onArchive}
              className={buttonClass}
            >
              <Archive className="h-4 w-4" />
              Archive
            </button>
          </>
        )}
      </footer>
    </article>
  );
}
