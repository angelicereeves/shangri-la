import {
  GROWTH_INITIAL_REVISION_NUMBER,
  GROWTH_INITIAL_PROJECTION_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import type {
  GrowthEventSequence,
  GrowthRevisionNumber,
  GrowthProjectionVersion,
} from "@/types/growth/common";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Counter validation
========================================================= */

function isValidCounter(
  value: unknown,
  minimum: number,
  maximum: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}

export function isValidGrowthEventSequence(
  value: unknown,
): value is GrowthEventSequence {
  return isValidCounter(
    value,
    1,
    GROWTH_VALIDATION_LIMITS.maximumSequence,
  );
}

export function isValidGrowthRevisionNumber(
  value: unknown,
): value is GrowthRevisionNumber {
  return isValidCounter(
    value,
    GROWTH_INITIAL_REVISION_NUMBER,
    GROWTH_VALIDATION_LIMITS.maximumVersion,
  );
}

export function isValidGrowthProjectionVersion(
  value: unknown,
): value is GrowthProjectionVersion {
  return isValidCounter(
    value,
    GROWTH_INITIAL_PROJECTION_VERSION,
    GROWTH_VALIDATION_LIMITS.maximumVersion,
  );
}

/* =========================================================
   Safe counter advancement
========================================================= */

function advanceCounter(
  current: number,
  maximum: number,
  label: string,
): number {
  if (current >= maximum) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      `The ${label} limit has been reached.`,
    );
  }

  return current + 1;
}

/* =========================================================
   Historical event sequences
========================================================= */

/**
 * Undefined represents an authoritative empty event stream.
 *
 * Callers must obtain the previous sequence from the same
 * authoritative history within the mutation transaction.
 *
 * Occurrence timestamps do not influence sequence allocation.
 */
export function getNextGrowthEventSequence(
  previousSequence: GrowthEventSequence | undefined,
): GrowthEventSequence {
  if (previousSequence === undefined) {
    return 1;
  }

  if (!isValidGrowthEventSequence(previousSequence)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The stored event sequence is invalid.",
    );
  }

  return advanceCounter(
    previousSequence,
    GROWTH_VALIDATION_LIMITS.maximumSequence,
    "event sequence",
  );
}

/* =========================================================
   Historical revision numbers
========================================================= */

export function getInitialGrowthRevisionNumber():
  GrowthRevisionNumber {
  return GROWTH_INITIAL_REVISION_NUMBER;
}

export function getNextGrowthRevisionNumber(
  currentRevisionNumber: GrowthRevisionNumber,
): GrowthRevisionNumber {
  if (
    !isValidGrowthRevisionNumber(currentRevisionNumber)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The stored revision number is invalid.",
    );
  }

  return advanceCounter(
    currentRevisionNumber,
    GROWTH_VALIDATION_LIMITS.maximumVersion,
    "revision number",
  );
}

/* =========================================================
   Projection versions
========================================================= */

export function getInitialGrowthProjectionVersion():
  GrowthProjectionVersion {
  return GROWTH_INITIAL_PROJECTION_VERSION;
}

export function getNextGrowthProjectionVersion(
  currentProjectionVersion: GrowthProjectionVersion,
): GrowthProjectionVersion {
  if (
    !isValidGrowthProjectionVersion(
      currentProjectionVersion,
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The stored projection version is invalid.",
    );
  }

  return advanceCounter(
    currentProjectionVersion,
    GROWTH_VALIDATION_LIMITS.maximumVersion,
    "projection version",
  );
}

/* =========================================================
   Projection mutation resolution
========================================================= */

/**
 * A projection version advances only when its authoritative
 * persisted state changes.
 *
 * The caller determines whether a meaningful change occurred.
 */
export function resolveGrowthProjectionVersion(
  currentProjectionVersion: GrowthProjectionVersion,
  changed: boolean,
): GrowthProjectionVersion {
  if (
    !isValidGrowthProjectionVersion(
      currentProjectionVersion,
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The stored projection version is invalid.",
    );
  }

  if (typeof changed !== "boolean") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The projection change indicator is invalid.",
    );
  }

  return changed
    ? getNextGrowthProjectionVersion(
        currentProjectionVersion,
      )
    : currentProjectionVersion;
}
