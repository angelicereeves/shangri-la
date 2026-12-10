import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  validateGoalTransitionSource,
} from "./goalTransitionSource";

import type {
  GoalTransitionSourceErrorCode,
} from "./goalTransitionSource";

import {
  checkGoalInheritanceCompatibility,
  checkGoalConversionCompatibility,
} from "./goalInheritanceCompatibility";

import {
  convertGoalMeasurementState,
} from "./goalMeasurementConversion";

import type {
  GoalMeasurementConversionErrorCode,
} from "./goalMeasurementConversion";

import type {
  GoalInheritanceCompatibilityErrorCode,
} from "./goalInheritanceCompatibility";

import {
  deriveGoalMeasurementState,
} from "./goalMeasurementDerivation";

import type {
  GoalMeasurementDerivationErrorCode,
} from "./goalMeasurementDerivation";

/* =========================================================
   Transition execution contracts
   ========================================================= */

export type GoalMeasurementTransitionErrorCode =
  | "invalid_input"
  | "invalid_revision"
  | "invalid_measurement_state"
  | "incompatible_measurement_state"
  | GoalTransitionSourceErrorCode
  | GoalInheritanceCompatibilityErrorCode
  | GoalMeasurementConversionErrorCode
  | GoalMeasurementDerivationErrorCode;

export interface GoalMeasurementTransitionInput {
  readonly revision: unknown;
  readonly sourceRevision?: unknown;
  readonly sourceState?: unknown;
  readonly structuralRevision?: unknown;
  readonly completionEvidence?: unknown;
}

export interface SuccessfulGoalMeasurementTransition {
  status: "success";
  measurementRevision: number;
  state: GoalMeasurementState;
}

export interface FailedGoalMeasurementTransition {
  status: "error";
  errorCode: GoalMeasurementTransitionErrorCode;
}

export type GoalMeasurementTransitionResult =
  | SuccessfulGoalMeasurementTransition
  | FailedGoalMeasurementTransition;

/* =========================================================
   Error construction
   ========================================================= */

function transitionError(
  errorCode: GoalMeasurementTransitionErrorCode,
): FailedGoalMeasurementTransition {
  return {
    status: "error",
    errorCode,
  };
}

/* =========================================================
   Measurement transition execution
   ========================================================= */

/**
 * Establishes the measurement state for a historical
 * measurement revision.
 *
 * Transition execution does not modify persisted revisions,
 * progress records, goal lifecycle, or caller-owned state.
 *
 * Inherited and converted transitions require an
 * independently reconstructed historical source state.
 *
 * Derived transitions require historical structural
 * snapshots and explicit milestone completion evidence.
 * Derived hybrid transitions also require reconstructed
 * historical secondary progress.
 */
export function executeGoalMeasurementTransition(
  input: Readonly<GoalMeasurementTransitionInput>,
): GoalMeasurementTransitionResult {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    return transitionError("invalid_input");
  }

  const revisionResult =
    goalMeasurementRevisionSchema.safeParse(
      input.revision,
    );

  if (!revisionResult.success) {
    return transitionError("invalid_revision");
  }

  const revision = revisionResult.data;
  const { configuration, transition } = revision;

  switch (transition.type) {
    case "initial":
    case "explicit_reset": {
      const stateResult =
        goalMeasurementStateSchema.safeParse(
          transition.initialState,
        );

      if (!stateResult.success) {
        return transitionError(
          "invalid_measurement_state",
        );
      }

      const compatibility =
        checkGoalMeasurementCompatibility(
          configuration,
          stateResult.data,
        );

      if (!compatibility.compatible) {
        return transitionError(
          "incompatible_measurement_state",
        );
      }

      return {
        status: "success",
        measurementRevision: revision.revision,
        state: stateResult.data,
      };
    }

    case "inherited": {
      const source = validateGoalTransitionSource(
        revision,
        transition.sourceRevision,
        input.sourceRevision,
        input.sourceState,
      );

      if (source.status === "error") {
        return transitionError(source.errorCode);
      }

      const inheritance =
        checkGoalInheritanceCompatibility(
          source.revision,
          revision,
        );

      if (!inheritance.compatible) {
        return transitionError(inheritance.reason);
      }

      const compatibility =
        checkGoalMeasurementCompatibility(
          configuration,
          source.state,
        );

      if (!compatibility.compatible) {
        return transitionError(
          "incompatible_measurement_state",
        );
      }

      return {
        status: "success",
        measurementRevision: revision.revision,
        state: source.state,
      };
    }

    case "converted": {
      const source = validateGoalTransitionSource(
        revision,
        transition.sourceRevision,
        input.sourceRevision,
        input.sourceState,
      );

      if (source.status === "error") {
        return transitionError(source.errorCode);
      }

      const conversionCompatibility =
        checkGoalConversionCompatibility(
          source.revision,
          revision,
        );

      if (!conversionCompatibility.compatible) {
        return transitionError(
          conversionCompatibility.reason,
        );
      }

      const converted =
        convertGoalMeasurementState(
          source.state,
          transition,
        );

      if (converted.status === "error") {
        return transitionError(
          converted.errorCode,
        );
      }

      const compatibility =
        checkGoalMeasurementCompatibility(
          configuration,
          converted.state,
        );

      if (!compatibility.compatible) {
        return transitionError(
          "incompatible_measurement_state",
        );
      }

      return {
        status: "success",
        measurementRevision: revision.revision,
        state: converted.state,
      };
    }

    case "derived": {
      const derived =
        deriveGoalMeasurementState({
          revision,
          structuralRevision: input.structuralRevision,
          completionEvidence: input.completionEvidence,
          sourceRevision: input.sourceRevision,
          sourceState: input.sourceState,
        });

      if (derived.status === "error") {
        return transitionError(
          derived.errorCode,
        );
      }

      return {
        status: "success",
        measurementRevision: revision.revision,
        state: derived.state,
      };
    }
  }
}
