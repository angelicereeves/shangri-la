import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import type {
  GrowthDocumentLoadingInput,
} from "../documentLoadingContracts";

import { loadGrowthDomain } from "../organizationDocuments";

import {
  createGrowthArchiveCandidate,
} from "../lifecycleCandidates";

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

/**
 * Changes the entity's own archival state without modifying
 * descendant documents, historical associations, or name
 * reservation identity.
 */
export const handleGrowthArchiveDomain:
  GrowthOrganizationMutationHandler<
    "organization.archiveDomain"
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

    const { entity: stored } = await loadGrowthDomain(updateContext, input);


    const candidate = createGrowthArchiveCandidate(stored, context.timestamp);

    const prepared = prepareGrowthDomainUpdate(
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
          kind: "domain",
          entity: stored,
        },
        {
          kind: "domain",
          entity: prepared.entity,
        },
      );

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

    return {
      entityId: prepared.entity.id,
      version: prepared.version,
      changed: prepared.changed,
    };
  };
