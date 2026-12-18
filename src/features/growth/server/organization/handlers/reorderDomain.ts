import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  loadGrowthDomain,
} from "../organizationDocuments";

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
 * Reorders an active Growth domain.
 *
 * Only the target entity's order is modified.
 * Hierarchy, version, and reservation checks remain
 * authoritative, including for unchanged orders.
 */
export const handleGrowthReorderDomain:
  GrowthOrganizationMutationHandler<
    "organization.reorderDomain"
  > = async (context) => {
    const {
      entityId,
      expectedVersion,
      order,
    } = context.request.payload;

    const updateContext: GrowthUpdateExecutionContext = {
      userId: context.userId,
      database: context.database,
      transaction: context.transaction,
      timestamp: context.timestamp,
      documentId: entityId,
      expectedVersion,
    };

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

    const candidate = {
      ...stored,
      order,
    };

    const changed = stored.order !== order;

    const prepared =
      prepareGrowthDomainUpdate(
        updateContext,
        {
          stored,
          candidate,
          changed,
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
