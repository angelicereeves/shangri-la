import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  resolveGrowthCategoryHierarchy,
} from "../hierarchyResolution";

import {
  assertGrowthAncestorsAvailable,
  resolveGrowthCategoryParent,
} from "../parentValidation";

import {
  createGrowthCategoryMovementCandidate,
} from "../movementCandidates";

import {
  prepareGrowthCategoryMovement,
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
   Category movement handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   Both the existing hierarchy and requested destination
   must be available.

   Movement preserves entity identity, presentation,
   ordering, lifecycle state, and descendant documents.

   Name uniqueness transfers atomically between the
   original and destination domain scopes.

   Same-parent movements validate hierarchy integrity
   and reservation ownership without rewriting documents.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthMoveCategory:
  GrowthOrganizationMutationHandler<
    "organization.moveCategory"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
      domainId,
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

       The category must be active and match the expected
       version. Its persisted domain must exist and remain
       available.
    ----------------------------------------------------- */

    const hierarchy =
      await resolveGrowthCategoryHierarchy(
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

    const stored = hierarchy.category.entity;

    /* -----------------------------------------------------
       Construct the movement-only candidate
    ----------------------------------------------------- */

    const movement =
      createGrowthCategoryMovementCandidate(
        stored,
        domainId,
      );

    /* -----------------------------------------------------
       Validate the authoritative destination domain

       An unchanged parent has already been resolved and
       validated through the authoritative source hierarchy.
    ----------------------------------------------------- */

    if (movement.changed) {
      await resolveGrowthCategoryParent(
        movementContext,
        movement.destinationParentId,
      );
    }

    /* -----------------------------------------------------
       Prepare the canonical category movement
    ----------------------------------------------------- */

    const movementInput = {
      stored,
      destinationParentId:
        movement.destinationParentId,
      movement,
    };

    const prepared =
      prepareGrowthCategoryMovement(
        movementContext,
        movementInput,
      );

    /* -----------------------------------------------------
       Prepare the authoritative reservation transition

       A changed parent requires transferring name
       uniqueness to the destination domain scope.

       An unchanged parent still requires verification
       of the existing reservation.
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationTransition(
        movementContext,
        {
          kind: "category",
          entity: stored,
        },
        {
          kind: "category",
          entity: prepared.entity,
        },
      );

    /* -----------------------------------------------------
       Stage the atomic category movement

       All authoritative reads have completed.
    ----------------------------------------------------- */

    executeGrowthOrganizationMovement(
      movementContext,
      {
        movement: {
          kind: "category",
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
