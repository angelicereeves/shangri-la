"use client";

import type {
  OrganizationArchiveStatus,
} from "../../shared/organizationHierarchy";

import {
  isOrganizationMovableKind,
  type OrganizationMovableKind,
} from "../../shared/organizationMovement";

import type {
  OrganizationEditorKind,
} from "./organizationEditorTypes";

import type {
  OrganizationAction,
} from "./OrganizationActionEditor";

export interface OrganizationEntityActionsProps {
  kind: OrganizationEditorKind;
  entityId: string;
  name: string;
  archiveStatus: OrganizationArchiveStatus;
  disabled: boolean;

  onEdit: (
    kind: OrganizationEditorKind,
    entityId: string,
  ) => void;

  onMove?: (
    kind: OrganizationMovableKind,
    entityId: string,
  ) => void;

  onAction?: (
    action: OrganizationAction,
    kind: OrganizationEditorKind,
    entityId: string,
  ) => void;
}

export default function OrganizationEntityActions({
  kind,
  entityId,
  name,
  archiveStatus,
  disabled,
  onEdit,
  onMove,
  onAction,
}: OrganizationEntityActionsProps) {
  if (archiveStatus === "inherited") {
    return null;
  }

  const active = archiveStatus === "active";

  if (!active && !onAction) {
    return null;
  }

  return (
    <select
      value=""
      disabled={disabled}
      aria-label={`Actions for ${name}`}
      title={`Actions for ${name}`}
      onClick={(event) => {
        event.stopPropagation();
      }}
      onChange={(event) => {
        const action = event.target.value;

        switch (action) {
          case "edit":
            onEdit(kind, entityId);
            break;

          case "move":
            if (
              onMove &&
              isOrganizationMovableKind(kind)
            ) {
              onMove(kind, entityId);
            }
            break;

          case "archive":
          case "restore":
          case "reorder":
            onAction?.(action, kind, entityId);
            break;
        }
      }}
      className="max-w-24 shrink-0 cursor-pointer rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
    >
      <option value="">
        Actions
      </option>

      {active && (
        <>
          <option value="edit">
            Edit
          </option>

          {onMove && isOrganizationMovableKind(kind) && (
            <option value="move">
              Move
            </option>
          )}

          {onAction && kind !== "tag" && (
            <option value="reorder">
              Reorder
            </option>
          )}

          {onAction && (
            <option value="archive">
              Archive
            </option>
          )}
        </>
      )}

      {!active && onAction && (
        <option value="restore">
          Restore
        </option>
      )}
    </select>
  );
}
