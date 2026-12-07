import type {
  Goal,
  GoalAction,
  GoalMilestone,
} from "@/types/goals";

import {
  validateGoalDependencyGraph,
} from "./goalDependencyGraph";

import type {
  GoalDependencyGraphIssue,
} from "./goalDependencyGraph";

/* =========================================================
   Structural validation types
   ========================================================= */

export type GoalStructuralRoot = Pick<
  Goal,
  "id" | "userId"
>;

export type GoalStructuralMilestone = Pick<
  GoalMilestone,
  "id" | "userId" | "goalId" | "dependencyIds"
>;

export type GoalStructuralAction = Pick<
  GoalAction,
  "id" | "userId" | "goalId" | "milestoneId"
>;

export interface GoalStructuralSnapshot {
  goal: GoalStructuralRoot;

  milestones: readonly GoalStructuralMilestone[];

  actions: readonly GoalStructuralAction[];
}

export interface GoalStructuralContext {
  userId: string;
  goalId: string;
}

export type GoalStructuralIssueCode =
  | "goal_identity_mismatch"
  | "goal_ownership_mismatch"
  | "duplicate_action"
  | "action_ownership_mismatch"
  | "action_goal_mismatch"
  | "missing_parent_milestone"
  | "parent_milestone_ownership_mismatch"
  | "parent_milestone_goal_mismatch"
  | "invalid_dependency_graph";

export interface GoalStructuralIssue {
  code: GoalStructuralIssueCode;

  entityId: string;

  parentId?: string;

  dependencyIssue?: GoalDependencyGraphIssue;
}

export type GoalStructuralIntegrityResult =
  | {
      valid: true;
      issues: [];
      topologicalOrder: string[];
    }
  | {
      valid: false;
      issues: GoalStructuralIssue[];
      topologicalOrder: null;
    };

/* =========================================================
   Structural integrity validation
   ========================================================= */

/**
 * Validates a complete, individually validated goal structure.
 *
 * The context must originate from the authenticated operation,
 * not from ownership fields supplied by an untrusted client.
 *
 * Archived entities remain part of the structure.
 * Mutation eligibility is evaluated separately.
 */
export function validateGoalStructuralIntegrity(
  snapshot: GoalStructuralSnapshot,
  context: GoalStructuralContext,
): GoalStructuralIntegrityResult {
  const {
    goal,
    milestones,
    actions,
  } = snapshot;

  const issues: GoalStructuralIssue[] = [];

  /* -------------------------------------------------------
     Root goal identity
     ------------------------------------------------------- */

  if (goal.id !== context.goalId) {
    issues.push({
      code: "goal_identity_mismatch",
      entityId: goal.id,
    });
  }

  if (goal.userId !== context.userId) {
    issues.push({
      code: "goal_ownership_mismatch",
      entityId: goal.id,
    });
  }

  /* -------------------------------------------------------
     Milestone dependency graph
     ------------------------------------------------------- */

  const dependencyGraph =
    validateGoalDependencyGraph(
      milestones,
      context,
    );

  if (!dependencyGraph.valid) {
    for (const issue of dependencyGraph.issues) {
      issues.push({
        code: "invalid_dependency_graph",

        entityId: issue.milestoneId,

        dependencyIssue: issue,
      });
    }
  }

  /* -------------------------------------------------------
     Milestone lookup
     ------------------------------------------------------- */

  const milestonesById = new Map<
    string,
    GoalStructuralMilestone
  >();

  for (const milestone of milestones) {
    if (!milestonesById.has(milestone.id)) {
      milestonesById.set(
        milestone.id,
        milestone,
      );
    }
  }

  /* -------------------------------------------------------
     Action identity and ownership
     ------------------------------------------------------- */

  const actionIds = new Set<string>();

  for (const action of actions) {
    if (actionIds.has(action.id)) {
      issues.push({
        code: "duplicate_action",
        entityId: action.id,
      });
    }

    actionIds.add(action.id);

    if (action.userId !== context.userId) {
      issues.push({
        code: "action_ownership_mismatch",
        entityId: action.id,
      });
    }

    if (action.goalId !== context.goalId) {
      issues.push({
        code: "action_goal_mismatch",
        entityId: action.id,
      });
    }

    /* -----------------------------------------------------
       Goal-level actions require no milestone
       ----------------------------------------------------- */

    if (action.milestoneId === undefined) {
      continue;
    }

    /* -----------------------------------------------------
       Milestone-level action parent
       ----------------------------------------------------- */

    const parent = milestonesById.get(
      action.milestoneId,
    );

    if (parent === undefined) {
      issues.push({
        code: "missing_parent_milestone",

        entityId: action.id,

        parentId: action.milestoneId,
      });

      continue;
    }

    /* -----------------------------------------------------
       Parent ownership
       ----------------------------------------------------- */

    if (
      parent.userId !== context.userId ||
      parent.userId !== action.userId
    ) {
      issues.push({
        code: "parent_milestone_ownership_mismatch",

        entityId: action.id,

        parentId: parent.id,
      });
    }

    /* -----------------------------------------------------
       Parent goal association
       ----------------------------------------------------- */

    if (
      parent.goalId !== context.goalId ||
      parent.goalId !== action.goalId
    ) {
      issues.push({
        code: "parent_milestone_goal_mismatch",

        entityId: action.id,

        parentId: parent.id,
      });
    }
  }

  /* -------------------------------------------------------
     Final validation result
     ------------------------------------------------------- */

  if (
    issues.length > 0 ||
    !dependencyGraph.valid
  ) {
    return {
      valid: false,

      issues,

      topologicalOrder: null,
    };
  }

  return {
    valid: true,

    issues: [],

    topologicalOrder:
      dependencyGraph.topologicalOrder,
  };
}