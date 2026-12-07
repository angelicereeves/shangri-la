import { z } from "zod";

import {
  GOAL_VALIDATION_LIMITS,
  goalEntityIdSchema,
  goalPositiveBasisPointsSchema,
} from "./goalPrimitives";

/* =========================================================
   Equal milestone allocation
   ========================================================= */

export const equalMilestoneAllocationSchema =
  z.strictObject({
    type: z.literal("equal"),

    applicableMilestoneIds:
      z.array(goalEntityIdSchema),
  }).superRefine((allocation, context) => {
    const seen = new Set<string>();

    allocation.applicableMilestoneIds.forEach(
      (milestoneId, index) => {
        if (seen.has(milestoneId)) {
          context.addIssue({
            code: "custom",

            path: [
              "applicableMilestoneIds",
              index,
            ],

            message:
              "Duplicate applicable milestone identifier.",
          });
        }

        seen.add(milestoneId);
      },
    );
  });

/* =========================================================
   Individual custom milestone weight
   ========================================================= */

export const customMilestoneWeightSchema =
  z.strictObject({
    milestoneId: goalEntityIdSchema,

    weight: goalPositiveBasisPointsSchema,
  });

/* =========================================================
   Custom milestone allocation
   ========================================================= */

export const customMilestoneAllocationSchema =
  z.strictObject({
    type: z.literal("custom"),

    weights: z
      .array(customMilestoneWeightSchema)
      .max(
        GOAL_VALIDATION_LIMITS.maximumBasisPoints,
      ),
  }).superRefine((allocation, context) => {
    const seen = new Set<string>();

    let totalWeight = 0;

    allocation.weights.forEach(
      (entry, index) => {
        if (seen.has(entry.milestoneId)) {
          context.addIssue({
            code: "custom",

            path: [
              "weights",
              index,
              "milestoneId",
            ],

            message:
              "Duplicate weighted milestone identifier.",
          });
        }

        seen.add(entry.milestoneId);

        totalWeight += entry.weight;
      },
    );

    /*
     * An empty allocation represents a goal with
     * no applicable milestones.
     *
     * It does not represent 0% achievement.
     */
    if (allocation.weights.length === 0) {
      return;
    }

    if (
      totalWeight !==
      GOAL_VALIDATION_LIMITS.maximumBasisPoints
    ) {
      context.addIssue({
        code: "custom",

        path: ["weights"],

        message:
          "Custom milestone weights must total 100%.",
      });
    }
  });

/* =========================================================
   Combined milestone allocation
   ========================================================= */

export const milestoneAllocationSnapshotSchema =
  z.discriminatedUnion("type", [
    equalMilestoneAllocationSchema,
    customMilestoneAllocationSchema,
  ]);

/* =========================================================
   Allocation utilities
   ========================================================= */

export function getAllocatedMilestoneIds(
  allocation: z.infer<
    typeof milestoneAllocationSnapshotSchema
  >,
): string[] {
  if (allocation.type === "equal") {
    return [...allocation.applicableMilestoneIds];
  }

  return allocation.weights.map(
    (entry) => entry.milestoneId,
  );
}