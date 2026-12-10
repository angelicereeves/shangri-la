import type {
  GoalMilestone,
} from "@/types/goals";

/* =========================================================
   Dependency graph types
   ========================================================= */

export type GoalDependencyNode = Pick<
  GoalMilestone,
  | "id"
  | "userId"
  | "goalId"
  | "dependencyIds"
>;

export interface GoalDependencyGraphContext {
  userId: string;
  goalId: string;
}

export type GoalDependencyGraphIssueCode =
  | "duplicate_milestone"
  | "ownership_mismatch"
  | "goal_mismatch"
  | "duplicate_dependency"
  | "self_dependency"
  | "missing_dependency"
  | "circular_dependency";

export interface GoalDependencyGraphIssue {
  code: GoalDependencyGraphIssueCode;

  milestoneId: string;

  dependencyId?: string;

  cycle?: string[];
}

export type GoalDependencyGraphResult =
  | {
      valid: true;

      topologicalOrder: string[];

      issues: [];
    }
  | {
      valid: false;

      topologicalOrder: null;

      issues: GoalDependencyGraphIssue[];
    };

/* =========================================================
   Deterministic identifier ordering
   ========================================================= */

function compareIdentifiers(
  first: string,
  second: string,
): number {
  if (first < second) {
    return -1;
  }

  if (first > second) {
    return 1;
  }

  return 0;
}

/* =========================================================
   Dependency graph validation
   ========================================================= */

/**
 * Validates a complete milestone dependency graph.
 *
 * Individual milestone documents must already have passed
 * their runtime validation schemas.
 *
 * Archived and cancelled milestones remain graph nodes.
 * Their availability as prerequisites is evaluated separately.
 */
export function validateGoalDependencyGraph(
  milestones: readonly GoalDependencyNode[],
  context: GoalDependencyGraphContext,
): GoalDependencyGraphResult {
  const issues: GoalDependencyGraphIssue[] = [];

  const nodes = new Map<
    string,
    GoalDependencyNode
  >();

  /* -------------------------------------------------------
     Build the node index
     ------------------------------------------------------- */

  for (const milestone of milestones) {
    if (nodes.has(milestone.id)) {
      issues.push({
        code: "duplicate_milestone",
        milestoneId: milestone.id,
      });
    } else {
      nodes.set(
        milestone.id,
        milestone,
      );
    }

    if (milestone.userId !== context.userId) {
      issues.push({
        code: "ownership_mismatch",
        milestoneId: milestone.id,
      });
    }

    if (milestone.goalId !== context.goalId) {
      issues.push({
        code: "goal_mismatch",
        milestoneId: milestone.id,
      });
    }
  }

  /* -------------------------------------------------------
     Validate dependency references
     ------------------------------------------------------- */

  const sortedIds = [...nodes.keys()].sort(
    compareIdentifiers,
  );

  for (const milestoneId of sortedIds) {
    const milestone = nodes.get(milestoneId)!;

    const seenDependencies = new Set<string>();

    for (const dependencyId of milestone.dependencyIds) {
      if (seenDependencies.has(dependencyId)) {
        issues.push({
          code: "duplicate_dependency",
          milestoneId,
          dependencyId,
        });

        continue;
      }

      seenDependencies.add(dependencyId);

      if (dependencyId === milestoneId) {
        issues.push({
          code: "self_dependency",
          milestoneId,
          dependencyId,
        });

        continue;
      }

      if (!nodes.has(dependencyId)) {
        issues.push({
          code: "missing_dependency",
          milestoneId,
          dependencyId,
        });
      }
    }
  }

  /* -------------------------------------------------------
     Reject structurally invalid graphs
     ------------------------------------------------------- */

  if (issues.length > 0) {
    return {
      valid: false,
      topologicalOrder: null,
      issues,
    };
  }

  /* -------------------------------------------------------
     Iterative depth-first traversal

     Using an explicit stack avoids recursive call-stack
     exhaustion when validating long dependency chains.
     ------------------------------------------------------- */

  type VisitState = "visiting" | "visited";

  interface TraversalFrame {
    milestoneId: string;
    dependencyIds: string[];
    nextDependencyIndex: number;
  }

  const visitStates = new Map<
    string,
    VisitState
  >();

  const topologicalOrder: string[] = [];

  const activePathIndexes =
    new Map<string, number>();

  const stack: TraversalFrame[] = [];

  function enterNode(
    milestoneId: string,
  ): void {
    const milestone = nodes.get(milestoneId)!;

    visitStates.set(
      milestoneId,
      "visiting",
    );

    activePathIndexes.set(
      milestoneId,
      stack.length,
    );

    stack.push({
      milestoneId,

      dependencyIds: [
        ...milestone.dependencyIds,
      ].sort(compareIdentifiers),

      nextDependencyIndex: 0,
    });
  }

  /* -------------------------------------------------------
     Traverse each disconnected component
     ------------------------------------------------------- */

  for (const rootId of sortedIds) {
    if (visitStates.has(rootId)) {
      continue;
    }

    enterNode(rootId);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];

      /* ---------------------------------------------------
         All prerequisites have been processed
         --------------------------------------------------- */

      if (
        frame.nextDependencyIndex >=
        frame.dependencyIds.length
      ) {
        stack.pop();

        activePathIndexes.delete(
          frame.milestoneId,
        );

        visitStates.set(
          frame.milestoneId,
          "visited",
        );

        topologicalOrder.push(
          frame.milestoneId,
        );

        continue;
      }

      /* ---------------------------------------------------
         Inspect the next prerequisite
         --------------------------------------------------- */

      const dependencyId =
        frame.dependencyIds[
          frame.nextDependencyIndex
        ];

      frame.nextDependencyIndex += 1;

      const dependencyState =
        visitStates.get(dependencyId);

      if (dependencyState === "visited") {
        continue;
      }

      /* ---------------------------------------------------
         Detect a circular dependency
         --------------------------------------------------- */

      if (dependencyState === "visiting") {
        const cycleStartIndex =
          activePathIndexes.get(dependencyId)!;

        const cycle = [
          ...stack
            .slice(cycleStartIndex)
            .map(
              (entry) => entry.milestoneId,
            ),

          dependencyId,
        ];

        return {
          valid: false,

          topologicalOrder: null,

          issues: [
            {
              code: "circular_dependency",

              milestoneId:
                frame.milestoneId,

              dependencyId,

              cycle,
            },
          ],
        };
      }

      enterNode(dependencyId);
    }
  }

  /* -------------------------------------------------------
     Valid graph
     ------------------------------------------------------- */

  return {
    valid: true,

    topologicalOrder,

    issues: [],
  };
}