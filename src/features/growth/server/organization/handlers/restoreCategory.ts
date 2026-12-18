import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import type {
  GrowthDocumentLoadingInput,
} from "../documentLoadingContracts";

import { resolveGrowthCategoryHierarchy } from "../hierarchyResolution";
import { assertGrowthAncestorsAvailable } from "../parentValidation";

import {
  createGrowthRestoreCandidate,
} from "../lifecycleCandidates";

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
 * Changes the entity's own archival state without modifying
 * descendant documents, historical associations, or name
 * reservation identity.
 */
export const handleGrowthRestoreCategory:
  GrowthOrganizationMutationHandler<
    "organization.restoreCategory"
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
        archive: "archived",
        expectedVersion,
      },
    };

    const hierarchy = await resolveGrowthCategoryHierarchy(updateContext, input);
    const stored = hierarchy.category.entity;
    assertGrowthAncestorsAvailable(hierarchy);

    const candidate = createGrowthRestoreCandidate(stored);

    const prepared = prepareGrowthCategoryUpdate(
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
