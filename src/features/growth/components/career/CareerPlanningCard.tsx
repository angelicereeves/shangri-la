"use client";

import {
  Star,
  Pencil,
  Archive,
  ArchiveRestore,
} from "lucide-react";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthPath } from "@/types/growth/paths";

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";
import CareerRoleReadiness from "./CareerRoleReadiness";

type RecordProps =
  | {
      kind: "direction";
      entity: GrowthCareerDirection;
    }
  | {
      kind: "role";
      entity: GrowthCareerRole;
    };

type Props = RecordProps & {
  skills: readonly GrowthSkill[];
  paths: readonly GrowthPath[];
  directions: readonly GrowthCareerDirection[];
  associationIndex: GrowthAssociationIndex;
  skillsReady: boolean;
  disabled: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onLifecycle: () => void;
  onChangeStatus?: () => void;
};

function TextSection({
  title,
  value,
}: {
  title: string;
  value?: string;
}) {
  if (!value) return null;

  return (
    <div className="space-y-2 rounded-xl bg-surface-secondary p-3">
      <h5 className="text-xs font-semibold">
        {title}
      </h5>

      <p className="whitespace-pre-wrap break-words text-sm">
        {value}
      </p>
    </div>
  );
}

function LinkedRecords({
  title,
  ids,
  records,
}: {
  title: string;
  ids: readonly string[];
  records: readonly {
    id: string;
    title: string;
    archivedAt?: string;
  }[];
}) {
  if (ids.length === 0) return null;

  return (
    <div className="space-y-2">
      <h5 className="text-xs font-semibold text-muted">
        {title}
      </h5>

      <div className="flex flex-wrap gap-2">
        {ids.map(id => {
          const record = records.find(
            candidate => candidate.id === id,
          );

          return (
            <span
              key={id}
              className="max-w-full break-words rounded-lg border border-border px-2 py-1 text-xs"
            >
              {record?.title ?? "Unavailable record"}
              {record?.archivedAt && " (Archived)"}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default function CareerPlanningCard(props: Props) {
  const {
    entity,
    associationIndex,
    disabled,
    canEdit,
    onEdit,
    onLifecycle,
  } = props;

  const archived = entity.archivedAt !== undefined;

  const skillIds = props.kind === "direction"
    ? props.entity.skillIds
    : props.entity.skillRequirements.map(
        requirement => requirement.skillId,
      );

  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words text-lg font-semibold">
            {entity.title}
          </h4>

          <div className="mt-2 flex flex-wrap gap-2">
            {props.kind === "direction" && (
              <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs capitalize text-primary">
                {props.entity.status.replaceAll("-", " ")}
              </span>
            )}

            {archived && (
              <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs text-muted">
                Archived
              </span>
            )}
          </div>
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

      {props.kind === "direction" ? (
        <>
          <TextSection
            title="Motivation"
            value={props.entity.motivation}
          />

          <TextSection
            title="Desired outcome"
            value={props.entity.desiredOutcome}
          />

          {props.entity.targetDate && (
            <p className="text-sm text-muted">
              Target date: {props.entity.targetDate}
            </p>
          )}

          <LinkedRecords
            title="Development paths"
            ids={props.entity.pathIds}
            records={props.paths}
          />
        </>
      ) : (
        <>
          <TextSection
            title="Responsibilities"
            value={props.entity.responsibilities}
          />

          <TextSection
            title="Qualifications"
            value={props.entity.qualifications}
          />

          <LinkedRecords
            title="Career directions"
            ids={props.entity.directionIds}
            records={props.directions}
          />

          <details className="space-y-3 rounded-xl border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold">
              View skill readiness
            </summary>

            <CareerRoleReadiness
              role={props.entity}
              skills={props.skills}
              ready={props.skillsReady}
            />
          </details>
        </>
      )}

      <GrowthAssociationSummary
        references={{
          organization: entity.organization,
          tagIds: entity.tagIds,
          skillIds,
        }}
        index={associationIndex}
        heading="Career associations"
        compact
      />

      {entity.notes && (
        <details className="rounded-xl bg-surface-secondary p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Notes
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
            disabled={disabled || !canEdit}
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" />
            Edit
          </button>
        )}

        {!archived &&
          props.kind === "direction" &&
          props.onChangeStatus && (
            <button
              type="button"
              className="button-secondary"
              disabled={disabled}
              onClick={props.onChangeStatus}
            >
              Change status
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
