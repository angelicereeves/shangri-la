import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  GrowthCategory,
  GrowthSubcategory,
} from "@/types/growth/organization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareGrowthCategoryMovement,
  prepareGrowthSubcategoryMovement,
  type GrowthOrganizationMovementInput,
} from "./movementPreparation";

import type {
  GrowthPreparedOrganizationUpdate,
} from "./updatePreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "./updateExecution";

import type {
  GrowthPreparedReservationTransition,
} from "./nameReservationPreparation";

/* =========================================================
   Movement execution contracts
========================================================= */

export type GrowthPreparedMovement =
  | (
      GrowthOrganizationMovementInput<GrowthCategory> & {
        readonly kind: "category";

        readonly prepared:
          GrowthPreparedOrganizationUpdate<GrowthCategory>;
      }
    )
  | (
      GrowthOrganizationMovementInput<GrowthSubcategory> & {
        readonly kind: "subcategory";

        readonly prepared:
          GrowthPreparedOrganizationUpdate<GrowthSubcategory>;
      }
    );

export interface GrowthMovementExecutionInput {
  readonly movement: GrowthPreparedMovement;

  readonly reservation:
    GrowthPreparedReservationTransition;
}

/* =========================================================
   Prepared movement integrity
========================================================= */

function assertPreparedMovementIntegrity(
  actual: unknown,
  expected: unknown,
): void {
  if (!isDeepStrictEqual(actual, expected)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared organization movement is inconsistent with the expected movement.",
    );
  }
}

/* =========================================================
   Shared organization movement execution

   Movement-specific integrity is verified before
   delegating to the shared update execution engine.

   No reads or writes are performed by this layer
   before movement preparation has been revalidated.
========================================================= */

export function executeGrowthOrganizationMovement(
  context: GrowthUpdateExecutionContext,
  input: GrowthMovementExecutionInput,
): void {
  const {
    movement,
    reservation,
  } = input;

  switch (movement.kind) {
    case "category": {
      const expected =
        prepareGrowthCategoryMovement(
          context,
          movement,
        );

      assertPreparedMovementIntegrity(
        movement.prepared,
        expected,
      );

      executeGrowthOrganizationUpdate(
        context,
        {
          update: {
            kind: "category",

            stored: movement.stored,

            prepared: expected,
          },

          reservation,
        },
      );

      return;
    }

    case "subcategory": {
      const expected =
        prepareGrowthSubcategoryMovement(
          context,
          movement,
        );

      assertPreparedMovementIntegrity(
        movement.prepared,
        expected,
      );

      executeGrowthOrganizationUpdate(
        context,
        {
          update: {
            kind: "subcategory",

            stored: movement.stored,

            prepared: expected,
          },

          reservation,
        },
      );

      return;
    }

    default:
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Unsupported organization movement kind.",
      );
  }
}
