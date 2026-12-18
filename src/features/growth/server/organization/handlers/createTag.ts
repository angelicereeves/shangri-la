import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  prepareGrowthReservationAcquisition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationCreation,
} from "../creationExecution";

/* =========================================================
   Tag creation handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   Tags are independent organization entities with
   their own user-scoped name reservation namespace.

   All reservation reads and integrity checks must
   complete before persistence writes are staged.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthCreateTag:
  GrowthOrganizationMutationHandler<
    "organization.createTag"
  > = async (context) => {
    /* -----------------------------------------------------
       Construct the canonical tag candidate
    ----------------------------------------------------- */

    const constructed =
      createGrowthTagCandidate(
        context,
        context.request.payload,
      );

    /* -----------------------------------------------------
       Prepare authoritative name reservation acquisition
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationAcquisition(
        context,
        {
          kind: "tag",
          entity: constructed.entity,
        },
      );

    /* -----------------------------------------------------
       Stage atomic reservation and tag creation
    ----------------------------------------------------- */

    executeGrowthOrganizationCreation(
      context,
      {
        creation: {
          kind: "tag",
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
