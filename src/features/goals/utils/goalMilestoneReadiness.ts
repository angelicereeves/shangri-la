import type {
  Goal,
  GoalAction,
  GoalMilestone,
} from "@/types/goals";

import {
  validateGoalStructuralIntegrity,
} from "./goalStructuralIntegrity";

import type {
  GoalStructuralContext,
  GoalStructuralIssue,
} from "./goalStructuralIntegrity";

/* =========================================================
   Readiness input types
   ========================================================= */

export type MilestoneReadinessGoal = Pick<
  Goal,
  "id" | "userId" | "status" | "archivedAt"
>;

export type MilestoneReadinessMilestone = Pick<
  GoalMilestone,
  | "id"
  | "userId"
  | "goalId"
  | "status"
  | "archivedAt"
  | "dependencyIds"
  | "successCriteria"
>;

export type MilestoneReadinessAction = Pick<
  GoalAction,
  | "id"
  | "userId"
  | "goalId"
  | "milestoneId"
  | "status"
  | "archivedAt"
  | "isRequired"
>;

export interface MilestoneReadinessInput {
  goal: MilestoneReadinessGoal;

  milestones: readonly MilestoneReadinessMilestone[];

  actions: readonly MilestoneReadinessAction[];

  milestoneId: string;

  context: GoalStructuralContext;

  successCriteriaConfirmed?: boolean;
}

/* =========================================================
   Readiness restriction types
   ========================================================= */

export type MilestoneReadinessBlocker =
  | "invalid_structure"
  | "milestone_not_found"
  | "goal_archived"
  | "goal_activation_required"
  | "goal_resume_required"
  | "goal_reopen_required"
  | "milestone_archived"
  | "milestone_already_completed"
  | "milestone_reinstatement_required"
  | "success_criteria_confirmation_required";

export type UnsatisfiedPrerequisiteReason =
  | "not_started"
  | "in_progress"
  | "skipped"
  | "cancelled"
  | "archived";

export interface UnsatisfiedPrerequisite {
  milestoneId: string;

  reason: UnsatisfiedPrerequisiteReason;
}

export interface UnfinishedRequiredAction {
  actionId: string;

  status:
    | "pending"
    | "in_progress"
    | "skipped";
}

/* =========================================================
   Readiness result
   ========================================================= */

export interface MilestoneReadinessResult {
  status:
    | "ready"
    | "override_required"
    | "blocked";

  blockers: MilestoneReadinessBlocker[];

  structuralIssues: GoalStructuralIssue[];

  prerequisiteIds: string[];

  satisfiedPrerequisiteIds: string[];

  unsatisfiedPrerequisites:
    UnsatisfiedPrerequisite[];

  requiredActionIds: string[];

  completedRequiredActionIds: string[];

  unfinishedRequiredActions:
    UnfinishedRequiredAction[];

  successCriteriaRequired: boolean;

  successCriteriaConfirmed: boolean;
}

/* =========================================================
   Empty readiness result
   ========================================================= */

function createReadinessResult():
  MilestoneReadinessResult {
  return {
    status: "blocked",

    blockers: [],

    structuralIssues: [],

    prerequisiteIds: [],

    satisfiedPrerequisiteIds: [],

    unsatisfiedPrerequisites: [],

    requiredActionIds: [],

    completedRequiredActionIds: [],

    unfinishedRequiredActions: [],

    successCriteriaRequired: false,

    successCriteriaConfirmed: false,
  };
}

/* =========================================================
   Milestone completion readiness
   ========================================================= */

/**
 * Evaluates completion readiness against a complete,
 * individually validated goal structure.
 *
 * This function does not mutate entities, authorize writes,
 * complete milestones, or automatically apply overrides.
 */
export function evaluateMilestoneReadiness(
  input: MilestoneReadinessInput,
): MilestoneReadinessResult {
  const result = createReadinessResult();

  const {
    goal,
    milestones,
    actions,
    milestoneId,
    context,
  } = input;

  /* -------------------------------------------------------
     Structural integrity
     ------------------------------------------------------- */

  const integrity =
    validateGoalStructuralIntegrity(
      {
        goal,
        milestones,
        actions,
      },
      context,
    );

  if (!integrity.valid) {
    result.blockers.push("invalid_structure");

    result.structuralIssues =
      integrity.issues;

    return result;
  }

  /* -------------------------------------------------------
     Target milestone
     ------------------------------------------------------- */

  const milestonesById = new Map(
    milestones.map(
      (milestone) => [
        milestone.id,
        milestone,
      ],
    ),
  );

  const milestone =
    milestonesById.get(milestoneId);

  if (milestone === undefined) {
    result.blockers.push(
      "milestone_not_found",
    );

    return result;
  }

  /* -------------------------------------------------------
     Parent goal lifecycle
     ------------------------------------------------------- */

  if (goal.archivedAt !== undefined) {
    result.blockers.push("goal_archived");
  }

  switch (goal.status) {
    case "not_started":
      result.blockers.push(
        "goal_activation_required",
      );
      break;

    case "paused":
      result.blockers.push(
        "goal_resume_required",
      );
      break;

    case "completed":
    case "abandoned":
      result.blockers.push(
        "goal_reopen_required",
      );
      break;

    case "active":
      break;
  }

  /* -------------------------------------------------------
     Milestone lifecycle
     ------------------------------------------------------- */

  if (milestone.archivedAt !== undefined) {
    result.blockers.push(
      "milestone_archived",
    );
  }

  switch (milestone.status) {
    case "completed":
      result.blockers.push(
        "milestone_already_completed",
      );
      break;

    case "skipped":
    case "cancelled":
      result.blockers.push(
        "milestone_reinstatement_required",
      );
      break;

    case "not_started":
    case "in_progress":
      break;
  }

  /* -------------------------------------------------------
     Prerequisite satisfaction
     ------------------------------------------------------- */

  result.prerequisiteIds = [
    ...milestone.dependencyIds,
  ].sort();

  for (
    const prerequisiteId
    of result.prerequisiteIds
  ) {
    const prerequisite =
      milestonesById.get(prerequisiteId);

    /*
     * Defensive protection. Structural validation should
     * already have rejected missing prerequisites.
     */
    if (prerequisite === undefined) {
      result.blockers.push(
        "invalid_structure",
      );

      return result;
    }

    if (
      prerequisite.archivedAt !== undefined
    ) {
      result.unsatisfiedPrerequisites.push({
        milestoneId: prerequisiteId,
        reason: "archived",
      });

      continue;
    }

    if (
      prerequisite.status === "completed"
    ) {
      result.satisfiedPrerequisiteIds.push(
        prerequisiteId,
      );

      continue;
    }

    result.unsatisfiedPrerequisites.push({
      milestoneId: prerequisiteId,

      reason: prerequisite.status,
    });
  }

  /* -------------------------------------------------------
     Applicable required actions
     ------------------------------------------------------- */

  const requiredActions = actions
    .filter(
      (action) =>
        action.milestoneId === milestoneId &&
        action.isRequired &&
        action.archivedAt === undefined &&
        action.status !== "cancelled",
    )
    .sort((first, second) => {
      if (first.id < second.id) {
        return -1;
      }

      if (first.id > second.id) {
        return 1;
      }

      return 0;
    });

  for (const action of requiredActions) {
    result.requiredActionIds.push(
      action.id,
    );

    switch (action.status) {
      case "completed":
        result.completedRequiredActionIds.push(
          action.id,
        );
        break;

      case "pending":
      case "in_progress":
      case "skipped":
        result.unfinishedRequiredActions.push({
          actionId: action.id,

          status: action.status,
        });
        break;

      case "cancelled":
        break;
    }
  }

  /* -------------------------------------------------------
     Success criteria confirmation
     ------------------------------------------------------- */

  result.successCriteriaRequired =
    milestone.successCriteria !== undefined;

  result.successCriteriaConfirmed =
    input.successCriteriaConfirmed === true;

  if (
    result.successCriteriaRequired &&
    !result.successCriteriaConfirmed
  ) {
    result.blockers.push(
      "success_criteria_confirmation_required",
    );
  }

  /* -------------------------------------------------------
     Non-overridable restrictions
     ------------------------------------------------------- */

  if (result.blockers.length > 0) {
    return result;
  }

  /* -------------------------------------------------------
     Overridable completion requirements
     ------------------------------------------------------- */

  if (
    result.unsatisfiedPrerequisites.length > 0 ||
    result.unfinishedRequiredActions.length > 0
  ) {
    result.status = "override_required";

    return result;
  }

  /* -------------------------------------------------------
     Ready for completion
     ------------------------------------------------------- */

  result.status = "ready";

  return result;
}