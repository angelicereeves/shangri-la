import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  resolveGrowthCategoryHierarchy,
} from "../hierarchyResolution";

import {
  assertGrowthAncestorsAvailable,
} from "../parentValidation";

import {
  applyGrowthOrganizationChanges,
} from "../editableFields";

import {
  prepareGrowthCategoryUpdate,
} from "../updatePreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "../updateExecution";

/* =========================================================
   Category update handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   The target category must be active, and its persisted
   parent domain must exist and remain available.

   Parent relationships cannot be modified through this
   operation. Movement remains a separate operation.

   All authoritative hierarchy and reservation reads
   must complete before persistence writes are staged.

   Unchanged updates still validate hierarchy integrity
   and reservation ownership without rewriting documents.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthUpdateCategory:
  GrowthOrganizationMutationHandler<
    "organization.updateCategory"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
      changes,
    } = context.request.payload;

    /* -----------------------------------------------------
       Establish the authoritative update context

       The same context instance must be used throughout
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
       Resolve the authoritative category hierarchy

       The target must be active and match the expected
       version. A missing persisted parent represents
       hierarchy integrity failure.
    ----------------------------------------------------- */

    const hierarchy =
      await resolveGrowthCategoryHierarchy(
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

    const stored = hierarchy.category.entity;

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
       Prepare the canonical updated category
    ----------------------------------------------------- */

    const prepared =
      prepareGrowthCategoryUpdate(
        updateContext,
        {
          stored,
          candidate,
          changed,
        },
      );

    /* -----------------------------------------------------
       Prepare the authoritative scoped reservation

       Category name uniqueness remains scoped to the
       existing parent domain.

       Unchanged updates still verify ownership of the
       existing reservation.
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationTransition(
        updateContext,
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
       Stage the atomic category update
    ----------------------------------------------------- */

    executeGrowthOrganizationUpdate(
      updateContext,
      {
        update: {
          kind: "category",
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
