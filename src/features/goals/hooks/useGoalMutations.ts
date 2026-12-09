"use client";

import { useAuth } from "@/hooks/useAuth";

import {
  updateGoalMeasurement,
} from "@/services/goalMeasurementEditingService";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  createGoal,
  updateGoal,
  transitionGoalLifecycle,
  transitionGoalArchival,
} from "@/services/goalService";

import {
  createGoalMilestone,
  mutateGoalMilestone,
  createGoalAction,
  mutateGoalAction,
  reorderGoalChildren,
  updateGoalMilestoneWeighting,
  type GoalMilestoneWeightingParameters,
} from "@/services/goalChildMutationService";

import {
  persistGoalProgress,
  type GoalProgressWriteType,
} from "@/services/goalProgressService";

import type {
  Goal,
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import type {
  GoalProgressRecord,
} from "@/types/goalProgress";

import {
  useGoalMutation,
} from "./useGoalMutation";

/* =========================================================
   Types
========================================================= */

interface UseGoalMutationsOptions {
  onRefresh: () => void;
  goalId?: string | null;
}

type MilestoneWeightingInput = Pick<
  GoalMilestoneWeightingParameters,
  "weightingMode" | "weights"
>;

interface ProgressCreationInput {
  operation: unknown;
  effectiveDateKey?: string;
  notes?: string;
}

interface ProgressCorrectionInput {
  correctedOperation: unknown;
  correctedEffectiveDateKey?: string;
  notes?: string;
  reason?: string;
}

/* =========================================================
   Goal mutation interface
========================================================= */

export function useGoalMutations({
  onRefresh,
  goalId = null,
}: UseGoalMutationsOptions) {
  const { user } = useAuth();

  const { dateKey } = useRegionalClock();

  const uid = user?.uid ?? null;

  const scopeKey =
    uid && dateKey
      ? JSON.stringify([uid, goalId, dateKey])
      : null;

  const controller = useGoalMutation(
    scopeKey,
    onRefresh,
  );

  /* -------------------------------------------------------
     Ownership and regional date
  ------------------------------------------------------- */

  function requireContext(goal?: Goal) {
    if (!uid || !dateKey) {
      throw new Error(
        "You must be signed in to manage goals.",
      );
    }

    if (
      goal &&
      (
        goal.userId !== uid ||
        (goalId !== null && goal.id !== goalId)
      )
    ) {
      throw new Error(
        "The selected goal is not available in this workspace.",
      );
    }

    return {
      uid,
      dateKey,
    };
  }

  function assertChildOwnership(
    goal: Goal,
    child: GoalMilestone | GoalAction | GoalProgressRecord,
  ) {
    if (
      child.userId !== goal.userId ||
      child.goalId !== goal.id
    ) {
      throw new Error(
        "The selected item does not belong to this goal.",
      );
    }
  }

  /* -------------------------------------------------------
     Goal creation
  ------------------------------------------------------- */

  function create(input: unknown, order = 0) {
    return controller.execute(
      "create-goal",
      async () => {
        const context = requireContext();

        return createGoal(context.uid, {
          input,
          order,
          effectiveDateKey: context.dateKey,
        });
      },
    );
  }

  /* -------------------------------------------------------
     Goal editing
  ------------------------------------------------------- */

  function edit(goal: Goal, input: unknown) {
    return controller.execute(
      "edit-goal",
      async () => {
        const context = requireContext(goal);

        return updateGoal(
          context.uid,
          goal.id,
          {
            expectedVersion: goal.version,
            effectiveDateKey: context.dateKey,
            input,
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Lifecycle and archival
  ------------------------------------------------------- */

  function editMeasurement(
    goal: Goal,
    configuration: unknown,
  ) {
    return controller.execute(
      "edit-goal-measurement",
      async () => {
        const context = requireContext(goal);

        return updateGoalMeasurement(
          context.uid,
          goal.id,
          {
            expectedVersion: goal.version,
            effectiveDateKey: context.dateKey,
            configuration,
          },
        );
      },
    );
  }

  function changeLifecycle(
    goal: Goal,
    input: unknown,
  ) {
    return controller.execute(
      "goal-lifecycle",
      async () => {
        const context = requireContext(goal);

        return transitionGoalLifecycle(
          context.uid,
          goal.id,
          {
            expectedVersion: goal.version,
            effectiveDateKey: context.dateKey,
            input,
          },
        );
      },
    );
  }

  function changeArchival(
    goal: Goal,
    operation: "archive" | "restore",
  ) {
    return controller.execute(
      `goal-${operation}`,
      async () => {
        const context = requireContext(goal);

        return transitionGoalArchival(
          context.uid,
          goal.id,
          {
            expectedVersion: goal.version,
            effectiveDateKey: context.dateKey,
            input: { operation },
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Milestones
  ------------------------------------------------------- */

  function addMilestone(
    goal: Goal,
    input: Record<string, unknown>,
    order = 0,
  ) {
    return controller.execute(
      "create-milestone",
      async () => {
        const context = requireContext(goal);

        return createGoalMilestone(
          context.uid,
          goal.id,
          {
            expectedGoalVersion: goal.version,
            effectiveDateKey: context.dateKey,
            order,
            input: {
              ...input,
              goalId: goal.id,
            },
          },
        );
      },
    );
  }

  function changeMilestoneWeighting(
    goal: Goal,
    input: MilestoneWeightingInput,
  ) {
    return controller.execute(
      "change-milestone-weighting",
      async () => {
        const context = requireContext(goal);

        return updateGoalMilestoneWeighting(
          context.uid,
          goal.id,
          {
            expectedGoalVersion: goal.version,
            effectiveDateKey: context.dateKey,
            weightingMode: input.weightingMode,
            weights: input.weights,
          },
        );
      },
    );
  }

  function changeMilestone(
    goal: Goal,
    milestone: GoalMilestone,
    input: unknown,
  ) {
    return controller.execute(
      "mutate-milestone",
      async () => {
        const context = requireContext(goal);

        assertChildOwnership(goal, milestone);

        return mutateGoalMilestone(
          context.uid,
          goal.id,
          {
            expectedGoalVersion: goal.version,
            expectedVersion: milestone.version,
            entityId: milestone.id,
            effectiveDateKey: context.dateKey,
            input,
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Actions
  ------------------------------------------------------- */

  function reorderChildren(
    goal: Goal,
    kind: "milestone" | "action",
    orderedIds: readonly string[],
  ) {
    return controller.execute(
      "reorder-goal-children",
      async () => {
        const context = requireContext(goal);

        return reorderGoalChildren(
          context.uid,
          goal.id,
          {
            expectedGoalVersion: goal.version,
            kind,
            orderedIds,
          },
        );
      },
    );
  }

  function addAction(
    goal: Goal,
    input: Record<string, unknown>,
    order = 0,
  ) {
    return controller.execute(
      "create-action",
      async () => {
        const context = requireContext(goal);

        return createGoalAction(
          context.uid,
          goal.id,
          {
            expectedGoalVersion: goal.version,
            effectiveDateKey: context.dateKey,
            order,
            input: {
              ...input,
              goalId: goal.id,
            },
          },
        );
      },
    );
  }

  function changeAction(
    goal: Goal,
    action: GoalAction,
    input: unknown,
  ) {
    return controller.execute(
      "mutate-action",
      async () => {
        const context = requireContext(goal);

        assertChildOwnership(goal, action);

        return mutateGoalAction(
          context.uid,
          goal.id,
          {
            expectedGoalVersion: goal.version,
            expectedVersion: action.version,
            entityId: action.id,
            effectiveDateKey: context.dateKey,
            input,
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Progress creation
  ------------------------------------------------------- */

  function addProgress(
    goal: Goal,
    input: ProgressCreationInput,
  ) {
    return controller.execute(
      "record-progress",
      async () => {
        const context = requireContext(goal);

        return persistGoalProgress(
          context.uid,
          goal.id,
          "create",
          {
            expectedGoalVersion: goal.version,
            asOfDateKey: context.dateKey,

            input: {
              goalId: goal.id,
              operationId: crypto.randomUUID(),

              effectiveDateKey:
                input.effectiveDateKey ??
                context.dateKey,

              expectation: {
                measurementRevision:
                  goal.measurementRevision,

                historyVersion:
                  goal.historyVersion,
              },

              operation: input.operation,

              ...(input.notes !== undefined
                ? { notes: input.notes }
                : {}),
            },
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Historical progress mutations
  ------------------------------------------------------- */

  function changeProgress(
    goal: Goal,
    record: GoalProgressRecord,
    type: Exclude<GoalProgressWriteType, "create">,
    input: Record<string, unknown>,
  ) {
    return controller.execute(
      `progress-${type}`,
      async () => {
        const context = requireContext(goal);

        assertChildOwnership(goal, record);

        return persistGoalProgress(
          context.uid,
          goal.id,
          type,
          {
            expectedGoalVersion: goal.version,
            asOfDateKey: context.dateKey,

            input: {
              ...input,

              goalId: goal.id,
              recordId: record.id,
              operationId: crypto.randomUUID(),

              expectation: {
                measurementRevision:
                  goal.measurementRevision,

                historyVersion:
                  goal.historyVersion,

                recordVersion:
                  record.version,
              },
            },
          },
        );
      },
    );
  }

  function correctProgress(
    goal: Goal,
    record: GoalProgressRecord,
    input: ProgressCorrectionInput,
  ) {
    return changeProgress(
      goal,
      record,
      "correct",
      { ...input },
    );
  }

  function voidProgress(
    goal: Goal,
    record: GoalProgressRecord,
    reason?: string,
  ) {
    return changeProgress(
      goal,
      record,
      "void",
      reason === undefined
        ? {}
        : { reason },
    );
  }

  function restoreProgress(
    goal: Goal,
    record: GoalProgressRecord,
    reason?: string,
  ) {
    return changeProgress(
      goal,
      record,
      "restore",
      reason === undefined
        ? {}
        : { reason },
    );
  }

  /* -------------------------------------------------------
     Public interface
  ------------------------------------------------------- */

  return {
    create,
    edit,
    editMeasurement,
    changeLifecycle,
    changeArchival,

    addMilestone,
    changeMilestone,
    changeMilestoneWeighting,
    reorderChildren,

    addAction,
    changeAction,

    addProgress,
    correctProgress,
    voidProgress,
    restoreProgress,

    isSaving: controller.isSaving,
    savingOperation: controller.savingOperation,
    mutationError: controller.mutationError,
    clearMutationError: controller.clearError,
  };
}
