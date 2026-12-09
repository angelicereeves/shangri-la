import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalMeasurementRevision,
  MilestoneAllocationSnapshot,
} from "@/types/goalRevision";

export type GoalInheritanceCompatibilityErrorCode =
  | "unsupported_conversion_configuration"
  | "measurement_type_changed"
  | "numerical_mode_changed"
  | "numerical_unit_changed"
  | "numerical_precision_changed"
  | "assessment_frequency_changed"
  | "milestone_weighting_changed"
  | "milestone_allocation_changed"
  | "structural_version_changed";

export type GoalInheritanceCompatibilityResult =
  | {
      compatible: true;
    }
  | {
      compatible: false;
      reason: GoalInheritanceCompatibilityErrorCode;
    };

function incompatible(
  reason: GoalInheritanceCompatibilityErrorCode,
): GoalInheritanceCompatibilityResult {
  return {
    compatible: false,
    reason,
  };
}

/* =========================================================
   Configuration compatibility
   ========================================================= */

function compareConfigurations(
  source: GoalMeasurementConfig,
  destination: GoalMeasurementConfig,
  allowNumericalConversion: boolean,
): GoalInheritanceCompatibilityResult {
  if (source.type !== destination.type) {
    return incompatible("measurement_type_changed");
  }

  if (
    source.type === "numerical" &&
    destination.type === "numerical"
  ) {
    if (source.mode !== destination.mode) {
      return incompatible("numerical_mode_changed");
    }

    if (
      !allowNumericalConversion &&
      source.unit !== destination.unit
    ) {
      return incompatible("numerical_unit_changed");
    }

    if (
      !allowNumericalConversion &&
      source.decimalPlaces !==
      destination.decimalPlaces
    ) {
      return incompatible("numerical_precision_changed");
    }

    if (
      source.mode === "maintain_range" &&
      destination.mode === "maintain_range" &&
      source.assessmentFrequency !==
        destination.assessmentFrequency
    ) {
      return incompatible("assessment_frequency_changed");
    }
  }

  if (
    source.type === "milestone" &&
    destination.type === "milestone"
  ) {
    if (
      source.weightingMode !==
      destination.weightingMode
    ) {
      return incompatible("milestone_weighting_changed");
    }
  }

  if (
    source.type === "hybrid" &&
    destination.type === "hybrid"
  ) {
    const milestoneResult = compareConfigurations(
      source.milestoneComponent,
      destination.milestoneComponent,
      allowNumericalConversion,
    );

    if (!milestoneResult.compatible) {
      return milestoneResult;
    }

    return compareConfigurations(
      source.secondaryComponent,
      destination.secondaryComponent,
      allowNumericalConversion,
    );
  }

  return {
    compatible: true,
  };
}

/* =========================================================
   Allocation compatibility
   ========================================================= */

function allocationsMatch(
  source: MilestoneAllocationSnapshot | undefined,
  destination: MilestoneAllocationSnapshot | undefined,
): boolean {
  if (
    source === undefined ||
    destination === undefined
  ) {
    return source === destination;
  }

  if (
    source.type === "equal" &&
    destination.type === "equal"
  ) {
    if (
      source.applicableMilestoneIds.length !==
      destination.applicableMilestoneIds.length
    ) {
      return false;
    }

    const sourceIds = new Set(
      source.applicableMilestoneIds,
    );

    return destination.applicableMilestoneIds.every(
      (id) => sourceIds.has(id),
    );
  }

  if (
    source.type === "custom" &&
    destination.type === "custom"
  ) {
    if (
      source.weights.length !==
      destination.weights.length
    ) {
      return false;
    }

    const sourceWeights = new Map(
      source.weights.map((entry) => [
        entry.milestoneId,
        entry.weight,
      ]),
    );

    return destination.weights.every(
      (entry) =>
        sourceWeights.get(entry.milestoneId) ===
        entry.weight,
    );
  }

  return false;
}

/* =========================================================
   Public inheritance compatibility
   ========================================================= */

/**
 * Compares previously validated measurement revisions.
 *
 * Inheritance preserves existing measurement state without
 * numerical conversion or structural reconstruction.
 *
 * Target and baseline changes do not reinterpret the
 * underlying recorded numerical value.
 *
 * Allocation ordering is not semantically significant.
 */
function checkRevisionCompatibility(
  source: Readonly<GoalMeasurementRevision>,
  destination: Readonly<GoalMeasurementRevision>,
  allowNumericalConversion: boolean,
): GoalInheritanceCompatibilityResult {
  const configurationResult = compareConfigurations(
    source.configuration,
    destination.configuration,
    allowNumericalConversion,
  );

  if (!configurationResult.compatible) {
    return configurationResult;
  }

  if (
    !allocationsMatch(
      source.milestoneAllocation,
      destination.milestoneAllocation,
    )
  ) {
    return incompatible("milestone_allocation_changed");
  }

  if (
    source.milestoneAllocation !== undefined &&
    source.structuralVersion !==
      destination.structuralVersion
  ) {
    return incompatible("structural_version_changed");
  }

  return {
    compatible: true,
  };
}


/**
 * Checks compatibility without permitting numerical
 * unit or precision changes.
 */
export function checkGoalInheritanceCompatibility(
  source: Readonly<GoalMeasurementRevision>,
  destination: Readonly<GoalMeasurementRevision>,
): GoalInheritanceCompatibilityResult {
  return checkRevisionCompatibility(
    source,
    destination,
    false,
  );
}

/**
 * Checks compatibility for an explicitly authorized
 * numerical conversion.
 *
 * Only numerical units and decimal precision receive
 * exceptions to the normal inheritance rules.
 */
export function checkGoalConversionCompatibility(
  source: Readonly<GoalMeasurementRevision>,
  destination: Readonly<GoalMeasurementRevision>,
): GoalInheritanceCompatibilityResult {
  const supportsConversion = (
    configuration: GoalMeasurementConfig,
  ): boolean =>
    configuration.type === "numerical" ||
    (
      configuration.type === "hybrid" &&
      configuration.secondaryComponent.type === "numerical"
    );

  const compatibility = checkRevisionCompatibility(
    source,
    destination,
    true,
  );

  if (!compatibility.compatible) {
    return compatibility;
  }

  if (
    !supportsConversion(source.configuration) ||
    !supportsConversion(destination.configuration)
  ) {
    return incompatible("unsupported_conversion_configuration");
  }

  return compatibility;
}


/**
 * Checks whether a derived hybrid transition can preserve
 * the historical secondary measurement component.
 *
 * Milestone allocation and structural changes are
 * intentionally excluded from this comparison.
 */
export function checkGoalDerivedSecondaryCompatibility(
  source: Readonly<GoalMeasurementRevision>,
  destination: Readonly<GoalMeasurementRevision>,
): GoalInheritanceCompatibilityResult {
  if (
    source.configuration.type !== "hybrid" ||
    destination.configuration.type !== "hybrid"
  ) {
    return incompatible("measurement_type_changed");
  }

  return compareConfigurations(
    source.configuration.secondaryComponent,
    destination.configuration.secondaryComponent,
    false,
  );
}
