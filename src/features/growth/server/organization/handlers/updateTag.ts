import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  loadGrowthTag,
} from "../organizationDocuments";

import {
  applyGrowthTagChanges,
} from "../editableFields";

import {
  prepareGrowthTagUpdate,
} from "../updatePreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "../updateExecution";

/* =========================================================
   Tag update handler

   Executes within the authoritative organization
   transaction supplied by the transaction runner.

   Tags are independent organization entities with
   their own user-scoped name reservation namespace.

   Only active tags may be updated through this
   operation. Archival and restoration remain separate
   lifecycle operations.

   All authoritative reads and reservation preparation
   must complete before persistence writes are staged.

   Unchanged updates still verify reservation ownership
   but do not rewrite entity or reservation documents.

   Transaction commits, retries, and operation receipts
   remain the responsibility of the transaction runner.
========================================================= */

export const handleGrowthUpdateTag:
  GrowthOrganizationMutationHandler<
    "organization.updateTag"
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
       Load the authoritative active tag

       The document loader validates stored identity,
       ownership, canonical structure, expected version,
       and archival state.
    ----------------------------------------------------- */

    const {
      entity: stored,
    } = await loadGrowthTag(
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
       Apply permitted tag editable fields

       Tags support name, description, and color.
       Hierarchy, ordering, and icons are not applicable.
    ----------------------------------------------------- */

    const {
      candidate,
      changed,
    } = applyGrowthTagChanges(
      stored,
      changes,
    );

    /* -----------------------------------------------------
       Prepare the canonical updated tag

       Shared preparation owns immutable metadata,
       version advancement, timestamp advancement,
       canonical validation, and serialization.
    ----------------------------------------------------- */

    const prepared =
      prepareGrowthTagUpdate(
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
       destination within the tag reservation namespace.
    ----------------------------------------------------- */

    const reservation =
      await prepareGrowthReservationTransition(
        updateContext,
        {
          kind: "tag",
          entity: stored,
        },
        {
          kind: "tag",
          entity: prepared.entity,
        },
      );

    /* -----------------------------------------------------
       Stage the atomic tag update

       Shared execution independently verifies prepared
       update and reservation agreement before staging
       any required persistence writes.
    ----------------------------------------------------- */

    executeGrowthOrganizationUpdate(
      updateContext,
      {
        update: {
          kind: "tag",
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
