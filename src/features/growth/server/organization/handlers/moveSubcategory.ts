import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  resolveGrowthSubcategoryHierarchy,
} from "../hierarchyResolution";

import {
  assertGrowthAncestorsAvailable,
  resolveGrowthSubcategoryParent,
} from "../parentValidation";

import {
  createGrowthSubcategoryMovementCandidate,
} from "../movementCandidates";

import {
  prepareGrowthSubcategoryMovement,
} from "../movementPreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationMovement,
} from "../movementExecution";

import type {
  GrowthUpdateExecutionContext,
} from "../updateExecution";

/* =========================================================
   Subcategory movement handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   Both the existing category and its ancestor domain
   must remain available.

   The requested destination category and its authoritative
   ancestor domain must also remain available.

   Movement preserves entity identity, presentation,
   ordering, lifecycle state, and creation metadata.

   Name uniqueness transfers atomically between the
   original and destination category scopes.

   Same-parent movements validate hierarchy integrity
   and reservation ownership without rewriting documents.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthMoveSubcategory:
  GrowthOrganizationMutationHandler<
    "organization.moveSubcategory"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
      categoryId,
    } = context.request.payload;

    /* -----------------------------------------------------
       Establish the authoritative movement context
    ----------------------------------------------------- */

    const movementContext: GrowthUpdateExecutionContext = {
      userId: context.userId,
      database: context.database,
      transaction: context.transaction,
      timestamp: context.timestamp,
      documentId: entityId,
      expectedVersion,
    };

    /* -----------------------------------------------------
       Resolve the authoritative source hierarchy

       The subcategory must be active and match the
       expected version.

       Its persisted category and ancestor domain must
       both exist and remain available.
    ----------------------------------------------------- */

    const hierarchy =
      await resolveGrowthSubcategoryHierarchy(
        movementContext,
        {
          entityId,
          policy: {
            purpose: "target",
            archive: "active",
            expectedVersion,
          },
        },
      );

    assertGrowthAncestorsAvailable(hierarchy);

    const stored = hierarchy.subcategory.entity;

    /* -----------------------------------------------------
       Construct the movement-only candidate
    ----------------------------------------------------- */

    const movement =
      createGrowthSubcategoryMovementCandidate(
        stored,
        categoryId,
      );

    /* -----------------------------------------------------
       Validate the authoritative destination hierarchy

       Both the requested category and its persisted
       ancestor domain must be available.

       An unchanged parent has already been resolved and
       validated through the authoritative source hierarchy.
    ----------------------------------------------------- */

    if (movement.changed) {
      await resolveGrowthSubcategoryParent(
        movementContext,
        movement.destinationParentId,
      );
    }

    /* -----------------------------------------------------
       Prepare the canonical subcategory movement
    ----------------------------------------------------- */

    const movementInput = {
      stored,
      destinationParentId:
        movement.destinationParentId,
      movement,
    };

    const prepared =
      prepareGrowthSubcategoryMovement(
        movementContext,
        movementInput,
      );

    /* -----------------------------------------------------
       Prepare the authoritative reservation transition

       A changed parent requires transferring name
       uniqueness to the destination category scope.

       An unchanged parent still requires verification
       of the existing reservation.
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationTransition(
        movementContext,
        {
          kind: "subcategory",
          entity: stored,
        },
        {
          kind: "subcategory",
          entity: prepared.entity,
        },
      );

    /* -----------------------------------------------------
       Stage the atomic subcategory movement

       All authoritative reads have completed.
    ----------------------------------------------------- */

    executeGrowthOrganizationMovement(
      movementContext,
      {
        movement: {
          kind: "subcategory",
          ...movementInput,
          prepared,
        },

        reservation,
      },
    );

    /* -----------------------------------------------------
       Return the successful operation result
    ----------------------------------------------------- */

    return {
      entityId: prepared.entity.id,

      version: prepared.version,

      changed: prepared.changed,
    };
  };
