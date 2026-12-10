import { z } from "zod";

import {
  goalEntityIdSchema,
  goalVersionSchema,
} from "./goalPrimitives";

import {
  goalRevisionBaseFields,
  validateGoalRevisionSequence,
} from "./goalRevisionBase";

import {
  milestoneAllocationSnapshotSchema,
  getAllocatedMilestoneIds,
} from "./goalMilestoneAllocation";

import {
  validateGoalStructuralIntegrity,
} from "@/features/goals/utils/goalStructuralIntegrity";

/* =========================================================
   Historical milestone structure
   ========================================================= */

export const milestoneStructureSnapshotSchema =
  z.strictObject({
    milestoneId: goalEntityIdSchema,

    dependencyIds: z.array(
      goalEntityIdSchema,
    ),

    isApplicable: z.boolean(),

    isArchived: z.boolean(),
  });

/* =========================================================
   Historical action structure
   ========================================================= */

export const actionStructureSnapshotSchema =
  z.strictObject({
    actionId: goalEntityIdSchema,

    milestoneId:
      goalEntityIdSchema.nullable(),

    isRequired: z.boolean(),

    isApplicable: z.boolean(),

    isArchived: z.boolean(),
  });

/* =========================================================
   Historical structural revision fields
   ========================================================= */

const goalStructuralRevisionFields = {
  ...goalRevisionBaseFields,

  type: z.literal("structure"),

  structuralVersion: goalVersionSchema,

  milestones: z.array(
    milestoneStructureSnapshotSchema,
  ),

  actions: z.array(
    actionStructureSnapshotSchema,
  ),

  milestoneAllocation:
    milestoneAllocationSnapshotSchema.optional(),
};

/* =========================================================
   Historical structural revision validation
   ========================================================= */

/**
 * Validates an individual historical structural revision.
 *
 * Structural relationships are evaluated exclusively against
 * the historical snapshot contained within the revision.
 *
 * Current goal documents, current milestone documents,
 * and current action documents are not required.
 *
 * External ownership, revision existence, chronological
 * consistency, and cross-document relationships must be
 * verified separately.
 *
 * Historical applicability and archival flags remain independent.
 * Allocation membership must match applicable historical milestones.
 * Revision counters are validated independently.
 *
 * Authenticated authorization, measurement-strategy compatibility,
 * contextual eligibility, persistence size limits, and database-level
 * historical immutability must be enforced outside this schema.
 */
export const goalStructuralRevisionSchema =
  z.strictObject(
    goalStructuralRevisionFields,
  ).superRefine((revision, context) => {
    /* -----------------------------------------------------
       Revision sequence
       ----------------------------------------------------- */

    validateGoalRevisionSequence(
      revision,
      context,
    );

    /* -----------------------------------------------------
       Historical structural integrity

       Adapt the historical snapshot to the existing
       structural integrity validation contract.

       Historical child snapshots inherit the enclosing
       revision's goal and account identity.
       ----------------------------------------------------- */

    const structuralResult =
      validateGoalStructuralIntegrity(
        {
          goal: {
            id: revision.goalId,
            userId: revision.userId,
          },

          milestones: revision.milestones.map(
            (milestone) => ({
              id: milestone.milestoneId,

              userId: revision.userId,

              goalId: revision.goalId,

              dependencyIds:
                milestone.dependencyIds,
            }),
          ),

          actions: revision.actions.map(
            (action) => ({
              id: action.actionId,

              userId: revision.userId,

              goalId: revision.goalId,

              milestoneId:
                action.milestoneId ?? undefined,
            }),
          ),
        },

        {
          userId: revision.userId,
          goalId: revision.goalId,
        },
      );

    if (!structuralResult.valid) {
      for (const issue of structuralResult.issues) {
        const dependencyIssue =
          issue.dependencyIssue;

        const details = [
          `Structural integrity violation: ${issue.code}.`,

          `Entity: ${issue.entityId}.`,

          issue.parentId !== undefined
            ? `Parent: ${issue.parentId}.`
            : undefined,

          dependencyIssue !== undefined
            ? `Dependency issue: ${dependencyIssue.code}.`
            : undefined,

          dependencyIssue?.dependencyId !== undefined
            ? `Dependency: ${dependencyIssue.dependencyId}.`
            : undefined,
        ]
          .filter(
            (detail) => detail !== undefined,
          )
          .join(" ");

        context.addIssue({
          code: "custom",

          path:
            issue.code === "invalid_dependency_graph"
              ? ["milestones"]
              : ["actions"],

          message: details,
        });
      }
    }

    /* -----------------------------------------------------
       Historical milestone allocation

       Allocation membership must correspond exactly to
       the applicable milestones in this revision.
       ----------------------------------------------------- */

    if (revision.milestoneAllocation !== undefined) {
      const applicableMilestoneIds = new Set(
        revision.milestones
          .filter(
            (milestone) => milestone.isApplicable,
          )
          .map(
            (milestone) => milestone.milestoneId,
          ),
      );

      const allocatedMilestoneIds = new Set(
        getAllocatedMilestoneIds(
          revision.milestoneAllocation,
        ),
      );

      for (const milestoneId of allocatedMilestoneIds) {
        if (!applicableMilestoneIds.has(milestoneId)) {
          context.addIssue({
            code: "custom",

            path: ["milestoneAllocation"],

            message:
              `Allocation references a milestone that is not applicable: ${milestoneId}.`,
          });
        }
      }

      for (const milestoneId of applicableMilestoneIds) {
        if (!allocatedMilestoneIds.has(milestoneId)) {
          context.addIssue({
            code: "custom",

            path: ["milestoneAllocation"],

            message:
              `Allocation is missing an applicable milestone: ${milestoneId}.`,
          });
        }
      }
    }
  });
