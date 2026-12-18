import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  resolveGrowthSubcategoryHierarchy,
} from "../hierarchyResolution";

import {
  assertGrowthAncestorsAvailable,
} from "../parentValidation";

import {
  applyGrowthOrganizationChanges,
} from "../editableFields";

import {
  prepareGrowthSubcategoryUpdate,
} from "../updatePreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "../updateExecution";

/* =========================================================
   Subcategory update handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   The target subcategory must be active. Its persisted
   parent category and ancestor domain must both exist
   and remain available.

   Parent relationships cannot be modified through this
   operation. Movement remains a separate operation.

   All authoritative hierarchy and reservation reads
   must complete before persistence writes are staged.

   Unchanged updates still validate hierarchy integrity
   and reservation ownership without rewriting documents.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthUpdateSubcategory:
  GrowthOrganizationMutationHandler<
    "organization.updateSubcategory"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
      changes,
    } = context.request.payload;

    /* -----------------------------------------------------
       Establish the authoritative update context

       Preserve the same context instance throughout
       loading, preparation, and reservation execution.
    ----------------------------------------------------- */

    const updateContext: GrowthUpdateExecutionContext = {
      userId: context.userId,
      database: context.database,
      transaction: context.transaction,
      timestamp: context.timestamp,
      documentId: entityId,
      expectedVersion,
    };

    /* -----------------------------------------------------
       Resolve the authoritative subcategory hierarchy

       The target must be active and match the expected
       version.

       Both persisted ancestors must exist. Missing
       persisted ancestors represent integrity failures.
    ----------------------------------------------------- */

    const hierarchy =
      await resolveGrowthSubcategoryHierarchy(
        updateContext,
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
       Apply permitted editable fields
    ----------------------------------------------------- */

    const {
      candidate,
      changed,
    } = applyGrowthOrganizationChanges(
      stored,
      changes,
    );

    /* -----------------------------------------------------
       Prepare the canonical updated subcategory
    ----------------------------------------------------- */

    const prepared =
      prepareGrowthSubcategoryUpdate(
        updateContext,
        {
          stored,
          candidate,
          changed,
        },
      );

    /* -----------------------------------------------------
       Prepare the authoritative scoped reservation

       Subcategory name uniqueness remains scoped to
       the existing parent category.

       Unchanged updates still verify ownership of the
       existing reservation.
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationTransition(
        updateContext,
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
       Stage the atomic subcategory update
    ----------------------------------------------------- */

    executeGrowthOrganizationUpdate(
      updateContext,
      {
        update: {
          kind: "subcategory",
          stored,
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
