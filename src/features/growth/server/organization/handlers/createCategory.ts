import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  createGrowthCategoryCandidate,
} from "../entityConstruction";

import {
  resolveGrowthCategoryParent,
} from "../parentValidation";

import {
  prepareGrowthReservationAcquisition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationCreation,
} from "../creationExecution";

/* =========================================================
   Category creation handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   The requested parent domain must exist and be
   available before a category can be created.

   All hierarchy and reservation reads must complete
   before persistence writes are staged.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthCreateCategory:
  GrowthOrganizationMutationHandler<
    "organization.createCategory"
  > = async (context) => {
    /* -----------------------------------------------------
       Construct the canonical category candidate
    ----------------------------------------------------- */

    const constructed =
      createGrowthCategoryCandidate(
        context,
        context.request.payload,
      );

    /* -----------------------------------------------------
       Resolve and validate the authoritative parent domain
    ----------------------------------------------------- */

    await resolveGrowthCategoryParent(
      context,
      constructed.entity.domainId,
    );

    /* -----------------------------------------------------
       Prepare authoritative scoped name reservation
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationAcquisition(
        context,
        {
          kind: "category",
          entity: constructed.entity,
        },
      );

    /* -----------------------------------------------------
       Stage atomic reservation and category creation
    ----------------------------------------------------- */

    executeGrowthOrganizationCreation(
      context,
      {
        creation: {
          kind: "category",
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
