import { z } from "zod";

import {
  goalVersionSchema,
} from "./goalPrimitives";

import {
  goalRevisionBaseFields,
  validateGoalRevisionSequence,
} from "./goalRevisionBase";

import {
  goalMeasurementConfigSchema,
} from "./goalMeasurement";

import {
  goalMeasurementStateSchema,
} from "./goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "./goalMeasurementCompatibility";

import {
  getAllocatedMilestoneIds,
  milestoneAllocationSnapshotSchema,
} from "./goalMilestoneAllocation";

/* =========================================================
   Initial measurement transition
   ========================================================= */

export const initialMeasurementTransitionSchema =
  z.strictObject({
    type: z.literal("initial"),

    initialState: goalMeasurementStateSchema,
  });

/* =========================================================
   Inherited measurement transition
   ========================================================= */

export const inheritedMeasurementTransitionSchema =
  z.strictObject({
    type: z.literal("inherited"),

    sourceRevision: goalVersionSchema,
  });

/* =========================================================
   Converted measurement transition
   ========================================================= */

export const goalConversionRoundingModeSchema =
  z.enum([
    "reject",
    "half_up",
    "toward_zero",
  ]);

export const goalConversionFactorSchema = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);

export const convertedMeasurementTransitionSchema =
  z.strictObject({
    type: z.literal("converted"),

    sourceRevision: goalVersionSchema,

    numerator: goalConversionFactorSchema,

    denominator: goalConversionFactorSchema,

    roundingMode: goalConversionRoundingModeSchema,
  });

/* =========================================================
   Explicit measurement reset
   ========================================================= */

export const resetMeasurementTransitionSchema =
  z.strictObject({
    type: z.literal("explicit_reset"),

    initialState: goalMeasurementStateSchema,
  });

/* =========================================================
   Structurally derived measurement transition
   ========================================================= */

export const derivedMeasurementTransitionSchema =
  z.strictObject({
    type: z.literal("derived"),

    structuralVersion: goalVersionSchema,
  });

/* =========================================================
   Combined measurement transition
   ========================================================= */

export const goalMeasurementTransitionSchema =
  z.discriminatedUnion("type", [
    initialMeasurementTransitionSchema,
    inheritedMeasurementTransitionSchema,
    convertedMeasurementTransitionSchema,
    resetMeasurementTransitionSchema,
    derivedMeasurementTransitionSchema,
  ]);

/* =========================================================
   Persisted measurement revision
   ========================================================= */

export const goalMeasurementRevisionSchema =
  z.strictObject({
    ...goalRevisionBaseFields,

    type: z.literal("measurement"),

    configuration: goalMeasurementConfigSchema,

    transition: goalMeasurementTransitionSchema,

    milestoneAllocation:
      milestoneAllocationSnapshotSchema.optional(),

    structuralVersion: goalVersionSchema,

    historyVersion: goalVersionSchema,
  }).superRefine((revision, context) => {
    validateGoalRevisionSequence(
      revision,
      context,
    );

    const {
      configuration,
      transition,
      milestoneAllocation,
    } = revision;

    /* -----------------------------------------------------
       Initial revision consistency
       ----------------------------------------------------- */

    if (
      revision.revision === 1 &&
      transition.type !== "initial"
    ) {
      context.addIssue({
        code: "custom",

        path: ["transition", "type"],

        message:
          "The first measurement revision requires an initial transition.",
      });
    }

    if (
      revision.revision > 1 &&
      transition.type === "initial"
    ) {
      context.addIssue({
        code: "custom",

        path: ["transition", "type"],

        message:
          "Initial transitions are restricted to the first revision.",
      });
    }

    /* -----------------------------------------------------
       Inherited and converted source revisions
       ----------------------------------------------------- */

    if (
      transition.type === "inherited" ||
      transition.type === "converted"
    ) {
      if (
        transition.sourceRevision !==
        revision.previousRevision
      ) {
        context.addIssue({
          code: "custom",

          path: [
            "transition",
            "sourceRevision",
          ],

          message:
            "The source must be the immediately preceding measurement revision.",
        });
      }
    }

    /* -----------------------------------------------------
       Conversion destination compatibility
       ----------------------------------------------------- */

    if (transition.type === "converted") {
      const supportsConversion =
        configuration.type === "numerical" ||
        (
          configuration.type === "hybrid" &&
          configuration.secondaryComponent.type ===
            "numerical"
        );

      if (!supportsConversion) {
        context.addIssue({
          code: "custom",

          path: ["transition", "type"],

          message:
            "Conversion requires a numerical measurement component.",
        });
      }
    }

    /* -----------------------------------------------------
       Structurally derived transitions
       ----------------------------------------------------- */

    if (transition.type === "derived") {
      if (
        configuration.type !== "milestone" &&
        configuration.type !== "hybrid"
      ) {
        context.addIssue({
          code: "custom",

          path: ["transition", "type"],

          message:
            "Derived transitions require a milestone measurement component.",
        });
      }

      if (
        transition.structuralVersion !==
        revision.structuralVersion
      ) {
        context.addIssue({
          code: "custom",

          path: [
            "transition",
            "structuralVersion",
          ],

          message:
            "Derived structural version must match the revision structural version.",
        });
      }
    }

    /* -----------------------------------------------------
       Milestone allocation requirements
       ----------------------------------------------------- */

    const milestoneConfiguration =
      configuration.type === "milestone"
        ? configuration
        : configuration.type === "hybrid"
          ? configuration.milestoneComponent
          : null;

    if (milestoneConfiguration === null) {
      if (milestoneAllocation !== undefined) {
        context.addIssue({
          code: "custom",

          path: ["milestoneAllocation"],

          message:
            "Milestone allocation requires a milestone measurement component.",
        });
      }
    } else if (milestoneAllocation === undefined) {
      context.addIssue({
        code: "custom",

        path: ["milestoneAllocation"],

        message:
          "Milestone measurements require an allocation snapshot.",
      });
    } else if (
      milestoneAllocation.type !==
      milestoneConfiguration.weightingMode
    ) {
      context.addIssue({
        code: "custom",

        path: [
          "milestoneAllocation",
          "type",
        ],

        message:
          "Allocation type must match the configured milestone weighting mode.",
      });
    }

    /* -----------------------------------------------------
       Explicit measurement state compatibility
       ----------------------------------------------------- */

    if (
      transition.type !== "initial" &&
      transition.type !== "explicit_reset"
    ) {
      return;
    }

    const state = transition.initialState;

    const compatibility =
      checkGoalMeasurementCompatibility(
        configuration,
        state,
      );

    if (!compatibility.compatible) {
      context.addIssue({
        code: "custom",

        path: [
          "transition",
          "initialState",
        ],

        message:
          `Measurement state is incompatible with its configuration: ${compatibility.reason}.`,
      });

      return;
    }

    /* -----------------------------------------------------
       Explicit state and allocation consistency
       ----------------------------------------------------- */

    const milestoneState =
      state.type === "milestone"
        ? state
        : state.type === "hybrid"
          ? state.milestoneComponent
          : null;

    if (
      milestoneState === null ||
      milestoneAllocation === undefined
    ) {
      return;
    }

    const allocatedMilestoneIds =
      getAllocatedMilestoneIds(
        milestoneAllocation,
      );

    const applicableCount =
      allocatedMilestoneIds.length;

    const milestoneStatePath =
      state.type === "hybrid"
        ? [
            "transition",
            "initialState",
            "milestoneComponent",
          ]
        : [
            "transition",
            "initialState",
          ];

    if (
      milestoneState.applicableMilestoneCount !==
      applicableCount
    ) {
      context.addIssue({
        code: "custom",

        path: [
          ...milestoneStatePath,
          "applicableMilestoneCount",
        ],

        message:
          "Applicable milestone count must match the allocation snapshot.",
      });

      return;
    }

    /* -----------------------------------------------------
       Custom allocation weight feasibility
       ----------------------------------------------------- */

    if (
      milestoneAllocation.type !== "custom" ||
      milestoneState.completedWeight === null
    ) {
      return;
    }

    const sortedWeights =
      milestoneAllocation.weights
        .map((entry) => entry.weight)
        .sort((left, right) => left - right);

    const completedCount =
      milestoneState.completedMilestoneCount;

    const minimumPossibleWeight =
      sortedWeights
        .slice(0, completedCount)
        .reduce(
          (total, weight) => total + weight,
          0,
        );

    const maximumPossibleWeight =
      sortedWeights
        .slice(
          sortedWeights.length - completedCount,
        )
        .reduce(
          (total, weight) => total + weight,
          0,
        );

    if (
      milestoneState.completedWeight <
        minimumPossibleWeight ||
      milestoneState.completedWeight >
        maximumPossibleWeight
    ) {
      context.addIssue({
        code: "custom",

        path: [
          ...milestoneStatePath,
          "completedWeight",
        ],

        message:
          "Completed weight is impossible for the declared number of completed milestones.",
      });
    }
  });