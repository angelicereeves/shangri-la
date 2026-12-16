import "server-only";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import type {
  GrowthDocumentLoadingInput,
} from "../documentLoadingContracts";

import { resolveGrowthSubcategoryHierarchy } from "../hierarchyResolution";
import { assertGrowthAncestorsAvailable } from "../parentValidation";

import {
  createGrowthRestoreCandidate,
} from "../lifecycleCandidates";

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
 * Changes the entity's own archival state without modifying
 * descendant documents, historical associations, or name
 * reservation identity.
 */
export const handleGrowthRestoreSubcategory:
  GrowthOrganizationMutationHandler<
    "organization.restoreSubcategory"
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

    const hierarchy = await resolveGrowthSubcategoryHierarchy(updateContext, input);
    const stored = hierarchy.subcategory.entity;
    assertGrowthAncestorsAvailable(hierarchy);

    const candidate = createGrowthRestoreCandidate(stored);

    const prepared = prepareGrowthSubcategoryUpdate(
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
