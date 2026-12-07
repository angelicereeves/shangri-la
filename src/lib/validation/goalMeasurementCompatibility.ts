import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

/* =========================================================
   Compatibility results
   ========================================================= */

export type GoalMeasurementCompatibilityResult =
  | {
      compatible: true;
    }
  | {
      compatible: false;

      reason:
        | "measurement_type_mismatch"
        | "numerical_mode_mismatch"
        | "milestone_weighting_mismatch"
        | "secondary_component_mismatch";
    };

/* =========================================================
   Measurement compatibility
   ========================================================= */

/**
 * Checks compatibility between previously validated
 * measurement configurations and measurement states.
 *
 * This function does not replace runtime schema validation.
 */
export function checkGoalMeasurementCompatibility(
  configuration: GoalMeasurementConfig,
  state: GoalMeasurementState,
): GoalMeasurementCompatibilityResult {
  if (configuration.type !== state.type) {
    return {
      compatible: false,
      reason: "measurement_type_mismatch",
    };
  }

  switch (configuration.type) {
    case "numerical": {
      if (
        state.type !== "numerical" ||
        configuration.mode !== state.mode
      ) {
        return {
          compatible: false,
          reason: "numerical_mode_mismatch",
        };
      }

      return {
        compatible: true,
      };
    }

    case "milestone": {
      if (state.type !== "milestone") {
        return {
          compatible: false,
          reason: "measurement_type_mismatch",
        };
      }

      const hasWeight =
        state.completedWeight !== null;

      const requiresWeight =
        configuration.weightingMode === "custom" &&
        state.applicableMilestoneCount > 0;

      if (hasWeight !== requiresWeight) {
        return {
          compatible: false,
          reason: "milestone_weighting_mismatch",
        };
      }

      return {
        compatible: true,
      };
    }

    case "hybrid": {
      if (state.type !== "hybrid") {
        return {
          compatible: false,
          reason: "measurement_type_mismatch",
        };
      }

      const milestoneResult =
        checkGoalMeasurementCompatibility(
          configuration.milestoneComponent,
          state.milestoneComponent,
        );

      if (!milestoneResult.compatible) {
        return milestoneResult;
      }

      const secondaryResult =
        checkGoalMeasurementCompatibility(
          configuration.secondaryComponent,
          state.secondaryComponent,
        );

      if (!secondaryResult.compatible) {
        return {
          compatible: false,
          reason: "secondary_component_mismatch",
        };
      }

      return {
        compatible: true,
      };
    }

    case "completion":
    case "percentage":
    case "qualitative":
      return {
        compatible: true,
      };
  }
}