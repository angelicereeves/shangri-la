import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

import {
  growthEntityVersionSchema,
} from "@/lib/validation/growth/primitives";

import type {
  GrowthDocumentLoadingPolicy,
} from "./documentLoadingContracts";

/* =========================================================
   Runtime loading policy validation
========================================================= */

export function assertGrowthDocumentLoadingPolicy(
  policy: GrowthDocumentLoadingPolicy,
): void {
  if (
    policy === null ||
    typeof policy !== "object" ||
    Array.isArray(policy)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth document loading policy.",
    );
  }

  if (
    policy.purpose !== "target" &&
    policy.purpose !== "reference"
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth document loading purpose.",
    );
  }

  if (
    policy.archive !== "any" &&
    policy.archive !== "active" &&
    policy.archive !== "archived"
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth document archive policy.",
    );
  }

  if (policy.purpose === "target") {
    if (
      !growthEntityVersionSchema.safeParse(
        policy.expectedVersion,
      ).success
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Mutation target loading requires a valid expected version.",
      );
    }
  } else if (policy.expectedVersion !== undefined) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reference loading cannot specify an expected version.",
    );
  }
}

/* =========================================================
   Missing document classification
========================================================= */

export function throwGrowthDocumentNotFound(
  policy: GrowthDocumentLoadingPolicy,
): never {
  throw new GrowthDomainError(
    policy.purpose === "target"
      ? "NOT_FOUND"
      : "REFERENCE_NOT_FOUND",
    policy.purpose === "target"
      ? "The Growth entity does not exist."
      : "The referenced Growth entity does not exist.",
  );
}

/* =========================================================
   Authoritative lifecycle and concurrency enforcement
========================================================= */

export function enforceGrowthDocumentLoadingPolicy(
  entity: {
    readonly version: number;
    readonly archivedAt?: string;
  },
  policy: GrowthDocumentLoadingPolicy,
): void {
  assertGrowthDocumentLoadingPolicy(policy);

  if (policy.purpose === "target") {
    assertGrowthExpectedVersion(
      entity.version,
      policy.expectedVersion,
    );
  }

  const archived =
    entity.archivedAt !== undefined;

  if (
    policy.archive === "active" &&
    archived
  ) {
    throw new GrowthDomainError(
      policy.purpose === "reference"
        ? "REFERENCE_ARCHIVED"
        : "INVALID_TRANSITION",
      "The Growth entity is archived.",
    );
  }

  if (
    policy.archive === "archived" &&
    !archived
  ) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "The Growth entity is not archived.",
    );
  }
}
