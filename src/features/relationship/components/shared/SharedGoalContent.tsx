"use client";

import { useState } from "react";

import SharedGoalConfigurationWorkspace
  from "./SharedGoalConfigurationWorkspace";

import SharedGoalChildWorkspace from "./SharedGoalChildWorkspace";

import type {
  GoalCollaborationPermissions,
} from "../../client/collaboration/goalProgressEligibility";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import SharedGoalProgressWorkspace from "./SharedGoalProgressWorkspace";

import {
  sharedGoalContentSchema,
} from "@/lib/validation/relationship/projections/goals";

import {
  formatSharedLabel,
  SharedSection,
  SharedMetric,
  SharedProgress,
  SharedEmpty,
} from "./SharedResourcePresentation";

export default function SharedGoalContent({
  content,
  permissions,
  target,
  mutation,
  editingDisabled = false,
}: {
  content: unknown;
  permissions?: GoalCollaborationPermissions;
  target?: CollaborativeMutationTarget;
  mutation?: CollaborativeMutationController;
  editingDisabled?: boolean;
}) {
  const [activeWorkspace, setActiveWorkspace] =
    useState<"milestone" | "action" | "progress" | "configuration" | null>(
      null,
    );

  const result = sharedGoalContentSchema.safeParse(content);

  if (!result.success) {
    return <SharedEmpty>Goal content unavailable.</SharedEmpty>;
  }

  const {
    goal,
    progress,
    calculatedProgress,
    planning,
  } = result.data;

  return (
    <div className="space-y-4">
      <SharedSection title="Goal overview">
        <SharedProgress
          label="Goal progress"
          percentage={calculatedProgress.displayPercentage}
        />

        {!progress.available && (
          <p className="text-sm text-muted">
            Progress status: {formatSharedLabel(progress.status)}
          </p>
        )}

        {calculatedProgress.targetReached === true && (
          <p className="font-medium text-success">
            Target reached
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SharedMetric
            label="Status"
            value={formatSharedLabel(goal.status)}
          />

          <SharedMetric
            label="Priority"
            value={goal.priority === null
              ? "Not set"
              : formatSharedLabel(String(goal.priority))}
          />

          <SharedMetric
            label="Measurement"
            value={formatSharedLabel(goal.measurementType)}
          />

          <SharedMetric
            label="Planning"
            value={formatSharedLabel(goal.planningType)}
          />
        </div>
      </SharedSection>

      <SharedSection title="Planning">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SharedMetric
            label="Planned start"
            value={planning.plannedStartDate ?? "Not set"}
          />

          <SharedMetric
            label="Target date"
            value={planning.targetDate ?? "Not set"}
          />

          <SharedMetric
            label="Linear pacing"
            value={planning.linearPacingEnabled
              ? "Enabled"
              : "Disabled"}
          />
        </div>
      </SharedSection>

      <SharedGoalConfigurationWorkspace
        content={result.data}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        otherEditorActive={
          activeWorkspace !== null &&
          activeWorkspace !== "configuration"
        }
        onEditorChange={(active) =>
          setActiveWorkspace(
            active ? "configuration" : null,
          )
        }
      />

      <SharedGoalChildWorkspace
        kind="milestone"
        content={result.data}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        otherEditorActive={
          activeWorkspace !== null &&
          activeWorkspace !== "milestone"
        }
        onEditorChange={(active) =>
          setActiveWorkspace(
            active ? "milestone" : null,
          )
        }
      />

      <SharedGoalChildWorkspace
        kind="action"
        content={result.data}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        otherEditorActive={
          activeWorkspace !== null &&
          activeWorkspace !== "action"
        }
        onEditorChange={(active) =>
          setActiveWorkspace(
            active ? "action" : null,
          )
        }
      />

      <SharedGoalProgressWorkspace
        content={result.data}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        otherEditorActive={
          activeWorkspace !== null &&
          activeWorkspace !== "progress"
        }
        onEditorChange={(active) =>
          setActiveWorkspace(
            active ? "progress" : null,
          )
        }
      />
    </div>
  );
}
