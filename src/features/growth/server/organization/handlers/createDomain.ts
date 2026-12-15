import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  createGrowthDomainCandidate,
} from "../entityConstruction";

import {
  prepareGrowthReservationAcquisition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationCreation,
} from "../creationExecution";

/* =========================================================
   Domain creation handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   All reservation reads and integrity checks must
   complete before persistence writes are staged.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthCreateDomain:
  GrowthOrganizationMutationHandler<
    "organization.createDomain"
  > = async (context) => {
    /* -----------------------------------------------------
       Construct the canonical domain candidate
    ----------------------------------------------------- */

    const constructed =
      createGrowthDomainCandidate(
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
          kind: "domain",
          entity: constructed.entity,
        },
      );

    /* -----------------------------------------------------
       Stage atomic reservation and entity creation
    ----------------------------------------------------- */

    executeGrowthOrganizationCreation(
      context,
      {
        creation: {
          kind: "domain",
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
