import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  GrowthCategory,
  GrowthSubcategory,
} from "@/types/growth/organization";

import type {
  GrowthEntityId,
} from "@/types/growth/common";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCategoryMovementCandidate,
  createGrowthSubcategoryMovementCandidate,
  type GrowthMovementCandidateResult,
} from "./movementCandidates";

import {
  prepareGrowthCategoryUpdate,
  prepareGrowthSubcategoryUpdate,
  type GrowthOrganizationUpdateContext,
  type GrowthPreparedOrganizationUpdate,
} from "./updatePreparation";

/* =========================================================
   Movement preparation contracts
========================================================= */

export type GrowthMovableOrganizationEntity =
  | GrowthCategory
  | GrowthSubcategory;

export interface GrowthOrganizationMovementInput<
  Entity extends GrowthMovableOrganizationEntity,
> {
  readonly stored: Readonly<Entity>;

  readonly destinationParentId: GrowthEntityId;

  readonly movement: Readonly<
    GrowthMovementCandidateResult<NoInfer<Entity>>
  >;
}

/* =========================================================
   Movement candidate integrity
========================================================= */

function assertMovementCandidateIntegrity<
  Entity extends GrowthMovableOrganizationEntity,
>(
  movement: Readonly<
    GrowthMovementCandidateResult<Entity>
  >,
  expected: GrowthMovementCandidateResult<Entity>,
): void {
  if (
    movement === null ||
    typeof movement !== "object" ||
    Array.isArray(movement)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid organization movement candidate result.",
    );
  }

  if (
    movement.previousParentId !==
    expected.previousParentId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization movement source parent mismatch.",
    );
  }

  if (
    movement.destinationParentId !==
    expected.destinationParentId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization movement destination parent mismatch.",
    );
  }

  if (movement.changed !== expected.changed) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization movement change indicator mismatch.",
    );
  }

  if (
    !isDeepStrictEqual(
      movement.candidate,
      expected.candidate,
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization movement candidate contains unexpected changes.",
    );
  }
}

/* =========================================================
   Category movement preparation
========================================================= */

export function prepareGrowthCategoryMovement(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationMovementInput<GrowthCategory>,
): GrowthPreparedOrganizationUpdate<GrowthCategory> {
  const expected =
    createGrowthCategoryMovementCandidate(
      input.stored,
      input.destinationParentId,
    );

  assertMovementCandidateIntegrity(
    input.movement,
    expected,
  );

  return prepareGrowthCategoryUpdate(
    context,
    {
      stored: input.stored,

      candidate: expected.candidate,

      changed: expected.changed,
    },
  );
}

/* =========================================================
   Subcategory movement preparation
========================================================= */

export function prepareGrowthSubcategoryMovement(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationMovementInput<GrowthSubcategory>,
): GrowthPreparedOrganizationUpdate<GrowthSubcategory> {
  const expected =
    createGrowthSubcategoryMovementCandidate(
      input.stored,
      input.destinationParentId,
    );

  assertMovementCandidateIntegrity(
    input.movement,
    expected,
  );

  return prepareGrowthSubcategoryUpdate(
    context,
    {
      stored: input.stored,

      candidate: expected.candidate,

      changed: expected.changed,
    },
  );
}
