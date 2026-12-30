"use client";

import { useState } from "react";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  GrowthConfigurationValues,
} from "../../client/collaboration/growthConfigurationForm";

import {
  canEditGrowthConfiguration,
  type GrowthCollaborationPermissions,
} from "../../client/collaboration/growthConfigurationEligibility";

import SharedGrowthConfigurationEditor
  from "./SharedGrowthConfigurationEditor";

interface Props {
  resourceType: string;
  resourceLabel: string;
  content: GrowthConfigurationValues;
  permissions?: GrowthCollaborationPermissions;
  target?: CollaborativeMutationTarget;
  mutation?: CollaborativeMutationController;
  editingDisabled?: boolean;
  otherEditorActive?: boolean;
  onEditorChange?: (active: boolean) => void;
}

const readOnlyPermissions: GrowthCollaborationPermissions = {
  canCollaborate: false,
  capabilities: [],
};

export default function SharedGrowthConfigurationWorkspace({
  resourceType,
  resourceLabel,
  content,
  permissions = readOnlyPermissions,
  target,
  mutation,
  editingDisabled = false,
  otherEditorActive = false,
  onEditorChange,
}: Props) {
  const [editing, setEditing] = useState(false);

  const eligible = canEditGrowthConfiguration(
    resourceType,
    permissions,
    content,
  );

  const canOpen =
    eligible &&
    !editing &&
    !editingDisabled &&
    !otherEditorActive &&
    target !== undefined &&
    mutation !== undefined &&
    !mutation.busy &&
    !mutation.uncertain &&
    !mutation.isLocked();

  function openEditor() {
    if (!canOpen || !mutation) return;

    mutation.clearError();
    setEditing(true);
    onEditorChange?.(true);
  }

  function closeEditor() {
    setEditing(false);
    onEditorChange?.(false);
  }

  return (
    <>
      {eligible && target && mutation && (
        <div className="flex flex-wrap justify-end">
          <button
            type="button"
            className="btn-secondary"
            disabled={!canOpen}
            onClick={openEditor}
          >
            Edit {resourceLabel} details
          </button>
        </div>
      )}

      {editing && target && mutation && (
        <SharedGrowthConfigurationEditor
          resourceType={resourceType}
          resourceLabel={resourceLabel}
          content={content}
          permissions={permissions}
          target={target}
          mutation={mutation}
          disabled={
            editingDisabled || otherEditorActive
          }
          onClose={closeEditor}
        />
      )}
    </>
  );
}
