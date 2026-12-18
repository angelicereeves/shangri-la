"use client";

import {
  BriefcaseBusiness,
  CalendarDays,
  MapPin,
  Pencil,
  History,
  Archive,
  ArchiveRestore,
} from "lucide-react";

import type {
  GrowthCareerHistory,
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import {
  formatCareerDateRange,
} from "../../shared/careerPresentation";

import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";

interface Props {
  record: GrowthCareerHistory;
  directions: readonly GrowthCareerDirection[];
  roles: readonly GrowthCareerRole[];
  associationIndex: GrowthAssociationIndex;
  disabled: boolean;
  canEdit: boolean;
  onCorrect: () => void;
  onLifecycle: () => void;
  onHistory: () => void;
}

export default function CareerHistoryCard({
  record,
  directions,
  roles,
  associationIndex,
  disabled,
  canEdit,
  onCorrect,
  onLifecycle,
  onHistory,
}: Props) {
  const voided = record.status === "voided";

  const sections = [
    {
      title: "Responsibilities",
      value: record.responsibilities,
    },
    {
      title: "Accomplishments",
      value: record.accomplishments,
    },
    {
      title: "Notes",
      value: record.notes,
    },
  ];

  const links = [
    {
      title: "Career directions",
      ids: record.directionIds,
      records: directions,
    },
    {
      title: "Career roles",
      ids: record.roleIds,
      records: roles,
    },
  ];

  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <BriefcaseBusiness
            className="h-5 w-5"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <h4 className="break-words text-lg font-semibold">
            {record.title}
          </h4>

          {record.organizationName && (
            <p className="mt-1 break-words text-sm text-muted">
              {record.organizationName}
            </p>
          )}

          <div className="mt-2 flex flex-wrap gap-2">
            <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs capitalize text-primary">
              {record.experienceType.replaceAll("-", " ")}
            </span>

            {record.isCurrent && !voided && (
              <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs text-primary">
                Current
              </span>
            )}

            {voided && (
              <span className="rounded-lg bg-danger/10 px-2 py-1 text-xs text-danger">
                Voided
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-2 text-sm text-muted">
        <p className="flex items-center gap-2">
          <CalendarDays
            className="h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {formatCareerDateRange(record)}
        </p>

        {record.location && (
          <p className="flex items-center gap-2">
            <MapPin
              className="h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span className="break-words">
              {record.location}
            </span>
          </p>
        )}
      </div>

      {record.description && (
        <p className="whitespace-pre-wrap break-words text-sm">
          {record.description}
        </p>
      )}

      {sections.map(({ title, value }) =>
        value ? (
          <details
            key={title}
            className="rounded-xl bg-surface-secondary p-3"
          >
            <summary className="cursor-pointer text-sm font-medium">
              {title}
            </summary>

            <p className="mt-3 whitespace-pre-wrap break-words text-sm">
              {value}
            </p>
          </details>
        ) : null,
      )}

      {links.map(({ title, ids, records }) =>
        ids.length > 0 ? (
          <div key={title} className="space-y-2">
            <h5 className="text-xs font-semibold text-muted">
              {title}
            </h5>

            <div className="flex flex-wrap gap-2">
              {ids.map(id => {
                const linked = records.find(
                  candidate => candidate.id === id,
                );

                return (
                  <span
                    key={id}
                    className="max-w-full break-words rounded-lg border border-border px-2 py-1 text-xs"
                  >
                    {linked?.title ?? "Unavailable record"}
                    {linked?.archivedAt && " (Archived)"}
                  </span>
                );
              })}
            </div>
          </div>
        ) : null,
      )}

      <GrowthAssociationSummary
        references={{
          organization: record.organization,
          tagIds: record.tagIds,
          skillIds: record.skillIds,
        }}
        index={associationIndex}
        heading="Experience associations"
        compact
      />

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {!voided && (
          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={disabled || !canEdit}
            onClick={onCorrect}
          >
            <Pencil className="h-4 w-4" />
            Edit
          </button>
        )}

        <button
          type="button"
          className="button-secondary inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onHistory}
        >
          <History className="h-4 w-4" />
          Revisions
        </button>

        <button
          type="button"
          className="button-ghost inline-flex items-center gap-2"
          disabled={disabled}
          onClick={onLifecycle}
        >
          {voided
            ? <ArchiveRestore className="h-4 w-4" />
            : <Archive className="h-4 w-4" />}

          {voided ? "Restore" : "Void"}
        </button>
      </div>
    </article>
  );
}
