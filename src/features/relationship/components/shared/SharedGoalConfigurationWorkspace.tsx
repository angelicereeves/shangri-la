"use client";

import { useState } from "react";

import type {
  SharedGoalContent,
} from "@/lib/validation/relationship/projections/goals";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  GoalCollaborationPermissions,
} from "../../client/collaboration/goalProgressEligibility";

import {
  canEditGoalConfiguration,
} from "../../client/collaboration/goalConfigurationEligibility";

import SharedGoalConfigurationEditor
  from "./SharedGoalConfigurationEditor";

interface Props {
  content: SharedGoalContent;
  permissions?: GoalCollaborationPermissions;
  target?: CollaborativeMutationTarget;
  mutation?: CollaborativeMutationController;
  editingDisabled?: boolean;
  otherEditorActive?: boolean;
  onEditorChange?: (active: boolean) => void;
}

const readOnlyPermissions: GoalCollaborationPermissions = {
  canCollaborate: false,
  capabilities: [],
};

export default function SharedGoalConfigurationWorkspace({
  content,
  permissions = readOnlyPermissions,
  target,
  mutation,
  editingDisabled = false,
  otherEditorActive = false,
  onEditorChange,
}: Props) {
  const [editing, setEditing] = useState(false);

  const eligible = canEditGoalConfiguration(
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
    if (!canOpen || !mutation) {
      return;
    }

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
            Edit goal details
          </button>
        </div>
      )}

      {editing && target && mutation && (
        <SharedGoalConfigurationEditor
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
