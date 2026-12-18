import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  loadGrowthDomain,
} from "../organizationDocuments";

import {
  applyGrowthOrganizationChanges,
} from "../editableFields";

import {
  prepareGrowthDomainUpdate,
} from "../updatePreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "../updateExecution";

/* =========================================================
   Domain update handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   Only active domains may be updated through this
   operation. Archival and restoration remain separate
   lifecycle operations.

   All authoritative reads and reservation preparation
   must complete before persistence writes are staged.

   Unchanged updates still verify reservation ownership
   but do not rewrite entity or reservation documents.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthUpdateDomain:
  GrowthOrganizationMutationHandler<
    "organization.updateDomain"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
      changes,
    } = context.request.payload;

    /* -----------------------------------------------------
       Establish the authoritative update context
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
       Load the authoritative active domain

       The document loader validates stored identity,
       ownership, canonical structure, expected version,
       and archival state.
    ----------------------------------------------------- */

    const {
      entity: stored,
    } = await loadGrowthDomain(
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

    /* -----------------------------------------------------
       Apply permitted editable fields

       The shared editable field helper determines
       whether the requested changes are meaningful.
    ----------------------------------------------------- */

    const {
      candidate,
      changed,
    } = applyGrowthOrganizationChanges(
      stored,
      changes,
    );

    /* -----------------------------------------------------
       Prepare the canonical updated domain

       Shared preparation owns immutable metadata,
       version advancement, timestamp advancement,
       canonical validation, and serialization.
    ----------------------------------------------------- */

    const prepared =
      prepareGrowthDomainUpdate(
        updateContext,
        {
          stored,
          candidate,
          changed,
        },
      );

    /* -----------------------------------------------------
       Prepare the authoritative reservation transition

       Existing reservation ownership must be verified
       even when the update does not change the entity.

       A changed normalized name requires an available
       destination reservation.
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationTransition(
        updateContext,
        {
          kind: "domain",
          entity: stored,
        },
        {
          kind: "domain",
          entity: prepared.entity,
        },
      );

    /* -----------------------------------------------------
       Stage the atomic organization update

       Shared execution independently verifies prepared
       update and reservation agreement before staging
       any required persistence writes.
    ----------------------------------------------------- */

    executeGrowthOrganizationUpdate(
      updateContext,
      {
        update: {
          kind: "domain",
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
