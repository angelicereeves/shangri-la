import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  validateGoalTransitionStructuralSource,
} from "./goalTransitionStructuralSource";

import type {
  GoalTransitionStructuralSourceErrorCode,
} from "./goalTransitionStructuralSource";

import {
  deriveGoalMilestoneState,
} from "./goalMilestoneDerivation";

import type {
  GoalMilestoneDerivationErrorCode,
} from "./goalMilestoneDerivation";

import {
  validateGoalTransitionSource,
} from "./goalTransitionSource";

import type {
  GoalTransitionSourceErrorCode,
} from "./goalTransitionSource";

import {
  checkGoalDerivedSecondaryCompatibility,
} from "./goalInheritanceCompatibility";

import type {
  GoalInheritanceCompatibilityErrorCode,
} from "./goalInheritanceCompatibility";

export interface GoalMeasurementDerivationInput {
  readonly revision: GoalMeasurementRevision;
  readonly structuralRevision?: unknown;
  readonly completionEvidence?: unknown;
  readonly sourceRevision?: unknown;
  readonly sourceState?: unknown;
}

export type GoalMeasurementDerivationErrorCode =
  | GoalTransitionStructuralSourceErrorCode
  | GoalMilestoneDerivationErrorCode
  | GoalTransitionSourceErrorCode
  | GoalInheritanceCompatibilityErrorCode
  | "unsupported_derivation_configuration"
  | "invalid_derivation_transition"
  | "missing_previous_measurement_revision"
  | "incompatible_derived_state";

export type GoalMeasurementDerivationResult =
  | {
      status: "success";
      state: GoalMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalMeasurementDerivationErrorCode;
    };

function derivationError(
  errorCode: GoalMeasurementDerivationErrorCode,
): GoalMeasurementDerivationResult {
  return {
    status: "error",
    errorCode,
  };
}

/**
 * Establishes measurement state at a derived transition.
 *
 * Historical structural snapshots and completion evidence
 * must be supplied by the authoritative reconstruction
 * layer.
 *
 * Hybrid secondary progress is preserved only when its
 * measurement semantics remain compatible.
 */
export function deriveGoalMeasurementState(
  input: Readonly<GoalMeasurementDerivationInput>,
): GoalMeasurementDerivationResult {
  const {
    revision,
    structuralRevision,
    completionEvidence,
    sourceRevision,
    sourceState,
  } = input;

  const {
    configuration,
    transition,
  } = revision;

  if (transition.type !== "derived") {
    return derivationError(
      "invalid_derivation_transition",
    );
  }

  if (
    configuration.type !== "milestone" &&
    configuration.type !== "hybrid"
  ) {
    return derivationError(
      "unsupported_derivation_configuration",
    );
  }

  const structuralSource =
    validateGoalTransitionStructuralSource(
      revision,
      transition.structuralVersion,
      structuralRevision,
    );

  if (structuralSource.status === "error") {
    return derivationError(
      structuralSource.errorCode,
    );
  }

  const milestoneResult =
    deriveGoalMilestoneState(
      revision.milestoneAllocation,
      completionEvidence,
    );

  if (milestoneResult.status === "error") {
    return derivationError(
      milestoneResult.errorCode,
    );
  }

  let state: GoalMeasurementState;

  if (configuration.type === "milestone") {
    state = milestoneResult.state;
  } else {
    if (revision.previousRevision === null) {
      return derivationError(
        "missing_previous_measurement_revision",
      );
    }

    const historicalSource =
      validateGoalTransitionSource(
        revision,
        revision.previousRevision,
        sourceRevision,
        sourceState,
      );

    if (historicalSource.status === "error") {
      return derivationError(
        historicalSource.errorCode,
      );
    }

    const secondaryCompatibility =
      checkGoalDerivedSecondaryCompatibility(
        historicalSource.revision,
        revision,
      );

    if (!secondaryCompatibility.compatible) {
      return derivationError(
        secondaryCompatibility.reason,
      );
    }

    if (historicalSource.state.type !== "hybrid") {
      return derivationError(
        "incompatible_source_state",
      );
    }

    state = {
      type: "hybrid",

      milestoneComponent: milestoneResult.state,

      secondaryComponent: {
        ...historicalSource.state.secondaryComponent,
      },
    };
  }

  const validation =
    goalMeasurementStateSchema.safeParse(state);

  if (!validation.success) {
    return derivationError(
      "invalid_derived_state",
    );
  }

  const compatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      validation.data,
    );

  if (!compatibility.compatible) {
    return derivationError(
      "incompatible_derived_state",
    );
  }

  return {
    status: "success",
    state: validation.data,
  };
}
