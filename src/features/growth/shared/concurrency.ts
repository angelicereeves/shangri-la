import {
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import type {
  GrowthEntityVersion,
} from "@/types/growth/common";

import {
  GrowthDomainError,
} from "./mutationError";

/* =========================================================
   Version validation
========================================================= */

export function isValidGrowthEntityVersion(
  value: unknown,
): value is GrowthEntityVersion {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= GROWTH_INITIAL_ENTITY_VERSION &&
    value <= GROWTH_VALIDATION_LIMITS.maximumVersion
  );
}

/* =========================================================
   Optimistic concurrency verification
========================================================= */

export function assertGrowthExpectedVersion(
  currentVersion: GrowthEntityVersion,
  expectedVersion: GrowthEntityVersion,
): void {
  if (!isValidGrowthEntityVersion(currentVersion)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The stored entity version is invalid.",
    );
  }

  if (!isValidGrowthEntityVersion(expectedVersion)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "The expected entity version is invalid.",
    );
  }

  if (currentVersion !== expectedVersion) {
    throw new GrowthDomainError(
      "VERSION_CONFLICT",
      "The record has changed since it was loaded.",
    );
  }
}

/* =========================================================
   Safe version advancement
========================================================= */

export function getNextGrowthEntityVersion(
  currentVersion: GrowthEntityVersion,
): GrowthEntityVersion {
  if (!isValidGrowthEntityVersion(currentVersion)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The stored entity version is invalid.",
    );
  }

  if (
    currentVersion >=
    GROWTH_VALIDATION_LIMITS.maximumVersion
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "The entity version limit has been reached.",
    );
  }

  return currentVersion + 1;
}

/* =========================================================
   Mutation version resolution
========================================================= */

export function resolveGrowthMutationVersion(
  currentVersion: GrowthEntityVersion,
  expectedVersion: GrowthEntityVersion,
  changed: boolean,
): GrowthEntityVersion {
  assertGrowthExpectedVersion(
    currentVersion,
    expectedVersion,
  );

  if (typeof changed !== "boolean") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The entity change indicator is invalid.",
    );
  }

  return changed
    ? getNextGrowthEntityVersion(currentVersion)
    : currentVersion;
}
