import type {
  DirectionalNumericalMeasurementConfig,
  GoalMeasurementConfig,
  PercentageMeasurementConfig,
} from "@/types/goals";

import type {
  DirectionalNumericalMeasurementState,
  GoalMeasurementState,
  MilestoneMeasurementState,
  PercentageMeasurementState,
} from "@/types/goalMeasurement";

import type {
  MilestoneAllocationSnapshot,
} from "@/types/goalRevision";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  milestoneAllocationSnapshotSchema,
} from "@/lib/validation/goalMilestoneAllocation";

/* =========================================================
   Initialization contracts
   ========================================================= */

export type GoalMeasurementInitializationErrorCode =
  | "invalid_configuration"
  | "missing_allocation"
  | "unexpected_allocation"
  | "invalid_allocation"
  | "incompatible_allocation"
  | "invalid_resulting_state"
  | "incompatible_measurement";

export type GoalMeasurementInitializationResult =
  | {
      status: "success";
      state: GoalMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalMeasurementInitializationErrorCode;
    };

/* =========================================================
   Initialization errors
   ========================================================= */

function initializationError(
  errorCode: GoalMeasurementInitializationErrorCode,
): GoalMeasurementInitializationResult {
  return {
    status: "error",
    errorCode,
  };
}

/* =========================================================
   Numerical normalization
   ========================================================= */

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/* =========================================================
   Secondary measurement initialization
   ========================================================= */

function initializeSecondaryMeasurement(
  configuration:
    | DirectionalNumericalMeasurementConfig
    | PercentageMeasurementConfig,
):
  | DirectionalNumericalMeasurementState
  | PercentageMeasurementState {
  if (configuration.type === "percentage") {
    return {
      type: "percentage",

      currentPercentage: normalizeZero(
        configuration.startingPercentage,
      ),
    };
  }

  return {
    type: "numerical",

    mode: configuration.mode,

    currentValue: normalizeZero(
      configuration.mode === "accumulate"
        ? configuration.startingValue
        : configuration.baseline,
    ),
  };
}

/* =========================================================
   Milestone measurement initialization
   ========================================================= */

/**
 * Constructs a new milestone measurement state from a
 * previously validated allocation snapshot.
 *
 * This initializer represents newly initialized milestones.
 * Historical completion states must be reconstructed using
 * authoritative historical information.
 */
function initializeMilestoneMeasurement(
  allocation: MilestoneAllocationSnapshot,
): MilestoneMeasurementState {
  const applicableMilestoneCount =
    allocation.type === "equal"
      ? allocation.applicableMilestoneIds.length
      : allocation.weights.length;

  return {
    type: "milestone",

    applicableMilestoneCount,

    completedMilestoneCount: 0,

    completedWeight:
      allocation.type === "custom" &&
      applicableMilestoneCount > 0
        ? 0
        : null,
  };
}

/* =========================================================
   Validated measurement state construction
   ========================================================= */

function constructInitialMeasurementState(
  configuration: GoalMeasurementConfig,

  allocation: MilestoneAllocationSnapshot | undefined,
): GoalMeasurementState | null {
  switch (configuration.type) {
    case "completion":
      return {
        type: "completion",

        isComplete: false,
      };

    case "numerical":
      if (configuration.mode === "maintain_range") {
        return {
          type: "numerical",

          mode: "maintain_range",

          latestObservation: null,

          latestObservationDateKey: null,
        };
      }

      return initializeSecondaryMeasurement(
        configuration,
      );

    case "percentage":
      return initializeSecondaryMeasurement(
        configuration,
      );

    case "qualitative":
      return {
        type: "qualitative",

        currentAssessment:
          configuration.initialAssessment ?? null,

        latestAssessmentDateKey: null,
      };

    case "milestone":
      if (allocation === undefined) {
        return null;
      }

      return initializeMilestoneMeasurement(
        allocation,
      );

    case "hybrid":
      if (allocation === undefined) {
        return null;
      }

      return {
        type: "hybrid",

        milestoneComponent:
          initializeMilestoneMeasurement(
            allocation,
          ),

        secondaryComponent:
          initializeSecondaryMeasurement(
            configuration.secondaryComponent,
          ),
      };
  }
}

/* =========================================================
   Public measurement initialization
   ========================================================= */

/**
 * Initializes a new goal measurement from its configuration
 * and, when required, an explicit milestone allocation.
 *
 * Guarantees:
 *
 * - Runtime validation of external inputs.
 * - Explicit allocation requirements.
 * - Preservation of configured starting values.
 * - No fabricated observations or assessment dates.
 * - Independent hybrid component states.
 * - No mutation of caller-supplied objects.
 * - No persistence, lifecycle changes, or history creation.
 * - Validation of the resulting measurement state.
 *
 * This function must not replace explicitly recorded
 * historical initial states or reset states.
 */
export function initializeGoalMeasurement(
  configurationInput: unknown,

  allocationInput?: unknown,
): GoalMeasurementInitializationResult {
  /* -----------------------------------------------------
     Configuration validation
     ----------------------------------------------------- */

  const configurationResult =
    goalMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return initializationError(
      "invalid_configuration",
    );
  }

  const configuration: GoalMeasurementConfig =
    configurationResult.data;

  /* -----------------------------------------------------
     Allocation requirements
     ----------------------------------------------------- */

  const milestoneConfiguration =
    configuration.type === "milestone"
      ? configuration
      : configuration.type === "hybrid"
        ? configuration.milestoneComponent
        : undefined;

  let allocation:
    | MilestoneAllocationSnapshot
    | undefined;

  if (milestoneConfiguration === undefined) {
    if (allocationInput !== undefined) {
      return initializationError(
        "unexpected_allocation",
      );
    }
  } else {
    if (allocationInput === undefined) {
      return initializationError(
        "missing_allocation",
      );
    }

    /* ---------------------------------------------------
       Allocation validation
       --------------------------------------------------- */

    const allocationResult =
      milestoneAllocationSnapshotSchema.safeParse(
        allocationInput,
      );

    if (!allocationResult.success) {
      return initializationError(
        "invalid_allocation",
      );
    }

    allocation = allocationResult.data;

    if (
      allocation.type !==
      milestoneConfiguration.weightingMode
    ) {
      return initializationError(
        "incompatible_allocation",
      );
    }
  }

  /* -----------------------------------------------------
     Initial state construction
     ----------------------------------------------------- */

  const state =
    constructInitialMeasurementState(
      configuration,
      allocation,
    );

  if (state === null) {
    return initializationError(
      "invalid_resulting_state",
    );
  }

  /* -----------------------------------------------------
     Resulting state validation
     ----------------------------------------------------- */

  const stateResult =
    goalMeasurementStateSchema.safeParse(state);

  if (!stateResult.success) {
    return initializationError(
      "invalid_resulting_state",
    );
  }

  const validatedState: GoalMeasurementState =
    stateResult.data;

  /* -----------------------------------------------------
     Configuration and state compatibility
     ----------------------------------------------------- */

  const compatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      validatedState,
    );

  if (!compatibility.compatible) {
    return initializationError(
      "incompatible_measurement",
    );
  }

  /* -----------------------------------------------------
     Successful initialization
     ----------------------------------------------------- */

  return {
    status: "success",

    state: validatedState,
  };
}