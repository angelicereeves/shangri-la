import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCareerRequestFor,
} from "@/lib/validation/growth/careerMutations";

import type {
  GrowthCareerMutationResult,
} from "@/lib/validation/growth/careerResults";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  loadGrowthEntity,
} from "../entityPersistence";

import {
  createGrowthCareerDirectionCandidate,
  createGrowthCareerDirectionUpdateCandidate,
  createGrowthCareerRoleCandidate,
  createGrowthCareerRoleUpdateCandidate,
} from "./careerCandidates";

import {
  prepareGrowthCareerDirectionCreation,
  prepareGrowthCareerDirectionMutation,
  prepareGrowthCareerDirectionStatus,
  prepareGrowthCareerDirectionLifecycle,
  prepareGrowthCareerRoleCreation,
  prepareGrowthCareerRoleMutation,
  prepareGrowthCareerRoleLifecycle,
} from "./careerMutationPreparation";

import {
  assertGrowthCareerDirectionAssociations,
  assertGrowthCareerRoleAssociations,
} from "./careerAssociations";

/* =========================================================
   Planning operation contracts
========================================================= */

export type GrowthCareerDirectionRequest =
  | GrowthCareerRequestFor<"career.createDirection">
  | GrowthCareerRequestFor<"career.updateDirection">
  | GrowthCareerRequestFor<"career.changeDirectionStatus">
  | GrowthCareerRequestFor<"career.archiveDirection">
  | GrowthCareerRequestFor<"career.restoreDirection">;

export type GrowthCareerRoleRequest =
  | GrowthCareerRequestFor<"career.createRole">
  | GrowthCareerRequestFor<"career.updateRole">
  | GrowthCareerRequestFor<"career.archiveRole">
  | GrowthCareerRequestFor<"career.restoreRole">;

export interface GrowthCareerPlanningIdentifiers {
  readonly entityId: string;
}

function createPlanningResult(
  entity: {
    readonly id: string;
    readonly version: number;
  },
  changed: boolean,
): GrowthCareerMutationResult {
  return {
    entityId: entity.id,
    version: entity.version,
    changed,
  };
}

/* =========================================================
   Career direction execution
========================================================= */

export async function executeGrowthCareerDirection(
  context: GrowthPersistenceContext,
  request: GrowthCareerDirectionRequest,
  identifiers: GrowthCareerPlanningIdentifiers,
): Promise<GrowthCareerMutationResult> {
  if (
    request.operationType === "career.createDirection"
  ) {
    const candidate =
      createGrowthCareerDirectionCandidate(
        context,
        {
          entityId: identifiers.entityId,
          payload: request.payload,
        },
      );

    const prepared =
      prepareGrowthCareerDirectionCreation(
        context,
        {
          documentId: identifiers.entityId,
          candidate,
        },
      );

    await assertGrowthCareerDirectionAssociations(
      context,
      prepared.entity,
    );

    const reference = growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      identifiers.entityId,
    );

    context.transaction.create(
      reference,
      structuredClone(prepared.document),
    );

    return createPlanningResult(
      prepared.entity,
      true,
    );
  }

  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
    entityId,
    growthCareerDirectionSchema,
    {
      purpose: "target",
      expectedVersion,
      archive: "any",
    },
  );

  const input = {
    documentId: loaded.reference.id,
    stored: loaded.entity,
    expectedVersion,
  };

  switch (request.operationType) {
    case "career.updateDirection": {
      const candidate =
        createGrowthCareerDirectionUpdateCandidate(
          loaded.entity,
          request.payload.changes,
        );

      const prepared =
        prepareGrowthCareerDirectionMutation(
          context,
          {
            ...input,
            candidate,
          },
        );

      if (prepared.changed) {
        await assertGrowthCareerDirectionAssociations(
          context,
          prepared.entity,
          loaded.entity,
        );

        context.transaction.set(
          loaded.reference,
          structuredClone(prepared.document),
        );
      }

      return createPlanningResult(
        prepared.entity,
        prepared.changed,
      );
    }

    case "career.changeDirectionStatus": {
      const prepared =
        prepareGrowthCareerDirectionStatus(
          context,
          {
            ...input,
            status: request.payload.status,
          },
        );

      if (prepared.changed) {
        context.transaction.set(
          loaded.reference,
          structuredClone(prepared.document),
        );
      }

      return createPlanningResult(
        prepared.entity,
        prepared.changed,
      );
    }

    case "career.archiveDirection":
    case "career.restoreDirection": {
      const prepared =
        prepareGrowthCareerDirectionLifecycle(
          context,
          {
            ...input,
            transition:
              request.operationType ===
              "career.archiveDirection"
                ? "archive"
                : "restore",
          },
        );

      context.transaction.set(
        loaded.reference,
        structuredClone(prepared.document),
      );

      return createPlanningResult(
        prepared.entity,
        prepared.changed,
      );
    }
  }
}

/* =========================================================
   Career role execution
========================================================= */

export async function executeGrowthCareerRole(
  context: GrowthPersistenceContext,
  request: GrowthCareerRoleRequest,
  identifiers: GrowthCareerPlanningIdentifiers,
): Promise<GrowthCareerMutationResult> {
  if (
    request.operationType === "career.createRole"
  ) {
    const candidate =
      createGrowthCareerRoleCandidate(
        context,
        {
          entityId: identifiers.entityId,
          payload: request.payload,
        },
      );

    const prepared =
      prepareGrowthCareerRoleCreation(
        context,
        {
          documentId: identifiers.entityId,
          candidate,
        },
      );

    await assertGrowthCareerRoleAssociations(
      context,
      prepared.entity,
    );

    const reference = growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_CAREER_ROLES,
      identifiers.entityId,
    );

    context.transaction.create(
      reference,
      structuredClone(prepared.document),
    );

    return createPlanningResult(
      prepared.entity,
      true,
    );
  }

  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_CAREER_ROLES,
    entityId,
    growthCareerRoleSchema,
    {
      purpose: "target",
      expectedVersion,
      archive: "any",
    },
  );

  const input = {
    documentId: loaded.reference.id,
    stored: loaded.entity,
    expectedVersion,
  };

  switch (request.operationType) {
    case "career.updateRole": {
      const candidate =
        createGrowthCareerRoleUpdateCandidate(
          loaded.entity,
          request.payload.changes,
        );

      const prepared =
        prepareGrowthCareerRoleMutation(
          context,
          {
            ...input,
            candidate,
          },
        );

      if (prepared.changed) {
        await assertGrowthCareerRoleAssociations(
          context,
          prepared.entity,
          loaded.entity,
        );

        context.transaction.set(
          loaded.reference,
          structuredClone(prepared.document),
        );
      }

      return createPlanningResult(
        prepared.entity,
        prepared.changed,
      );
    }

    case "career.archiveRole":
    case "career.restoreRole": {
      const prepared =
        prepareGrowthCareerRoleLifecycle(
          context,
          {
            ...input,
            transition:
              request.operationType ===
              "career.archiveRole"
                ? "archive"
                : "restore",
          },
        );

      context.transaction.set(
        loaded.reference,
        structuredClone(prepared.document),
      );

      return createPlanningResult(
        prepared.entity,
        prepared.changed,
      );
    }
  }
}
