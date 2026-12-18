import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import type {
  GrowthDocumentLoadingInput,
} from "../documentLoadingContracts";

import { loadGrowthTag } from "../organizationDocuments";

import {
  createGrowthArchiveCandidate,
} from "../lifecycleCandidates";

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

/**
 * Changes the entity's own archival state without modifying
 * descendant documents, historical associations, or name
 * reservation identity.
 */
export const handleGrowthArchiveTag:
  GrowthOrganizationMutationHandler<
    "organization.archiveTag"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
    } = context.request.payload;

    const updateContext: GrowthUpdateExecutionContext = {
      userId: context.userId,
      database: context.database,
      transaction: context.transaction,
      timestamp: context.timestamp,
      documentId: entityId,
      expectedVersion,
    };

    const input: GrowthDocumentLoadingInput = {
      entityId,
      policy: {
        purpose: "target",
        archive: "active",
        expectedVersion,
      },
    };

    const { entity: stored } = await loadGrowthTag(updateContext, input);


    const candidate = createGrowthArchiveCandidate(stored, context.timestamp);

    const prepared = prepareGrowthTagUpdate(
      updateContext,
      {
        stored,
        candidate,
        changed: true,
      },
    );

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

    return {
      entityId: prepared.entity.id,
      version: prepared.version,
      changed: prepared.changed,
    };
  };
