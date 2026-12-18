import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import {
  resolveGrowthSubcategoryHierarchy,
} from "../hierarchyResolution";

import {
  assertGrowthAncestorsAvailable,
} from "../parentValidation";

import {
  prepareGrowthSubcategoryUpdate,
} from "../updatePreparation";

import {
  prepareGrowthReservationTransition,
} from "../nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
} from "../updateExecution";

/**
 * Reorders an active Growth subcategory.
 *
 * Only the target entity's order is modified.
 * Hierarchy, version, and reservation checks remain
 * authoritative, including for unchanged orders.
 */
export const handleGrowthReorderSubcategory:
  GrowthOrganizationMutationHandler<
    "organization.reorderSubcategory"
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
      await resolveGrowthSubcategoryHierarchy(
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

    const stored = hierarchy.subcategory.entity;

    const candidate = {
      ...stored,
      order,
    };

    const changed = stored.order !== order;

    const prepared =
      prepareGrowthSubcategoryUpdate(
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
          kind: "subcategory",
          entity: stored,
        },
        {
          kind: "subcategory",
          entity: prepared.entity,
        },
      );

    executeGrowthOrganizationUpdate(
      updateContext,
      {
        update: {
          kind: "subcategory",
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
