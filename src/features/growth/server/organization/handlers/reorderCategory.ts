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
  prepareGrowthCategoryUpdate,
} from "../updatePreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "../updateExecution";

/**
 * Reorders an active Growth category.
 *
 * Only the target entity's order is modified.
 * Hierarchy, version, and reservation checks remain
 * authoritative, including for unchanged orders.
 */
export const handleGrowthReorderCategory:
  GrowthOrganizationMutationHandler<
    "organization.reorderCategory"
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

    const candidate = {
      ...stored,
      order,
    };

    const changed = stored.order !== order;

    const prepared =
      prepareGrowthCategoryUpdate(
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
          kind: "category",
          entity: stored,
        },
        {
          kind: "category",
          entity: prepared.entity,
        },
      );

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

    return {
      entityId: prepared.entity.id,

      version: prepared.version,

      changed: prepared.changed,
    };
  };
