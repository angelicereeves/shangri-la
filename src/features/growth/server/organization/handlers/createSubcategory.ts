import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  createGrowthSubcategoryCandidate,
} from "../entityConstruction";

import {
  resolveGrowthSubcategoryParent,
} from "../parentValidation";

import {
  prepareGrowthReservationAcquisition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationCreation,
} from "../creationExecution";

/* =========================================================
   Subcategory creation handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   The requested parent category and its authoritative
   ancestor domain must both exist and be available.

   All hierarchy and reservation reads must complete
   before persistence writes are staged.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthCreateSubcategory:
  GrowthOrganizationMutationHandler<
    "organization.createSubcategory"
  > = async (context) => {
    /* -----------------------------------------------------
       Construct the canonical subcategory candidate
    ----------------------------------------------------- */

    const constructed =
      createGrowthSubcategoryCandidate(
        context,
        context.request.payload,
      );

    /* -----------------------------------------------------
       Resolve and validate the authoritative hierarchy
    ----------------------------------------------------- */

    await resolveGrowthSubcategoryParent(
      context,
      constructed.entity.categoryId,
    );

    /* -----------------------------------------------------
       Prepare authoritative scoped name reservation
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationAcquisition(
        context,
        {
          kind: "subcategory",
          entity: constructed.entity,
        },
      );

    /* -----------------------------------------------------
       Stage atomic reservation and subcategory creation
    ----------------------------------------------------- */

    executeGrowthOrganizationCreation(
      context,
      {
        creation: {
          kind: "subcategory",
          constructed,
        },

        reservation,
      },
    );

    /* -----------------------------------------------------
       Return the successful operation result
    ----------------------------------------------------- */

    return {
      entityId: constructed.entity.id,

      version: 1,

      changed: true,
    };
  };
