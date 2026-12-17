import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseGrowthCareerRequest,
} from "@/lib/validation/growth/careerDispatch";

import type {
  GrowthCareerRequest,
} from "@/lib/validation/growth/careerMutations";

import {
  GROWTH_CAREER_RESULT_SCHEMAS,
} from "@/lib/validation/growth/careerResults";

import type {
  GrowthCareerMutationResult,
} from "@/lib/validation/growth/careerResults";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  executeGrowthEntityMutation,
} from "../executeEntityMutation";

import type {
  GrowthEntityMutationExecutionWithResult,
  GrowthEntityTransactionDependencies,
} from "../executeEntityMutation";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  executeGrowthCareerDirection,
  executeGrowthCareerRole,
} from "./careerPlanningExecution";

import {
  executeGrowthCreateCareerHistory,
  executeGrowthCorrectCareerHistory,
  executeGrowthVoidCareerHistory,
  executeGrowthRestoreCareerHistory,
} from "./careerHistoryExecution";

/* =========================================================
   Transaction contracts
========================================================= */

export interface ExecuteGrowthCareerMutationInput {
  readonly userId: string;
  readonly request: unknown;
}

export interface GrowthCareerMutationIdentifiers {
  readonly entityId: string;
  readonly revisionId?: string;
}

/* =========================================================
   Trusted identifier allocation
========================================================= */

function allocateCareerMutationIdentifiers(
  database: Firestore,
  userId: string,
  request: GrowthCareerRequest,
): GrowthCareerMutationIdentifiers {
  switch (request.operationType) {
    case "career.createDirection":
      return {
        entityId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
        ).id,
      };

    case "career.createRole":
      return {
        entityId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_CAREER_ROLES,
        ).id,
      };

    case "career.createHistory":
      return {
        entityId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_CAREER_HISTORY,
        ).id,

        revisionId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_RECORD_REVISIONS,
        ).id,
      };

    case "career.correctHistory":
    case "career.voidHistory":
    case "career.restoreHistory":
      return {
        entityId: request.payload.entityId,

        revisionId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_RECORD_REVISIONS,
        ).id,
      };

    case "career.updateDirection":
    case "career.changeDirectionStatus":
    case "career.archiveDirection":
    case "career.restoreDirection":
    case "career.updateRole":
    case "career.archiveRole":
    case "career.restoreRole":
      return {
        entityId: request.payload.entityId,
      };
  }
}

/* =========================================================
   Historical identifier integrity
========================================================= */

function requireCareerRevisionId(
  identifiers: GrowthCareerMutationIdentifiers,
): string {
  if (
    typeof identifiers.revisionId !== "string" ||
    identifiers.revisionId.length === 0
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history execution requires a revision identifier.",
    );
  }

  return identifiers.revisionId;
}

/* =========================================================
   Career operation dispatch
========================================================= */

async function executeCareerOperation(
  context: GrowthPersistenceContext,
  request: GrowthCareerRequest,
  identifiers: GrowthCareerMutationIdentifiers,
): Promise<GrowthCareerMutationResult> {
  if (
    "entityId" in request.payload &&
    request.payload.entityId !== identifiers.entityId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career execution target identifier is inconsistent.",
    );
  }

  switch (request.operationType) {
    /* -----------------------------------------------------
       Career directions
    ----------------------------------------------------- */

    case "career.createDirection":
    case "career.updateDirection":
    case "career.changeDirectionStatus":
    case "career.archiveDirection":
    case "career.restoreDirection":
      return executeGrowthCareerDirection(
        context,
        request,
        identifiers,
      );

    /* -----------------------------------------------------
       Career roles
    ----------------------------------------------------- */

    case "career.createRole":
    case "career.updateRole":
    case "career.archiveRole":
    case "career.restoreRole":
      return executeGrowthCareerRole(
        context,
        request,
        identifiers,
      );

    /* -----------------------------------------------------
       Career history
    ----------------------------------------------------- */

    case "career.createHistory":
      return executeGrowthCreateCareerHistory(
        context,
        request,
        {
          entityId: identifiers.entityId,
          revisionId: requireCareerRevisionId(
            identifiers,
          ),
        },
      );

    case "career.correctHistory":
      return executeGrowthCorrectCareerHistory(
        context,
        request,
        {
          revisionId: requireCareerRevisionId(
            identifiers,
          ),
        },
      );

    case "career.voidHistory":
      return executeGrowthVoidCareerHistory(
        context,
        request,
        {
          revisionId: requireCareerRevisionId(
            identifiers,
          ),
        },
      );

    case "career.restoreHistory":
      return executeGrowthRestoreCareerHistory(
        context,
        request,
        {
          revisionId: requireCareerRevisionId(
            identifiers,
          ),
        },
      );
  }
}

/* =========================================================
   Shared transaction execution configuration
========================================================= */

const careerMutationExecution:
  GrowthEntityMutationExecutionWithResult<
    GrowthCareerRequest,
    GrowthCareerMutationIdentifiers,
    GrowthCareerMutationResult
  > = {
    parseRequest: parseGrowthCareerRequest,

    allocateIdentifiers:
      allocateCareerMutationIdentifiers,

    execute: executeCareerOperation,

    resultSchemaFor: (request) =>
      GROWTH_CAREER_RESULT_SCHEMAS[
        request.operationType
      ],
  };

/* =========================================================
   Career transaction entry point
========================================================= */

export function executeGrowthCareerMutation(
  input: ExecuteGrowthCareerMutationInput,
  dependencies: GrowthEntityTransactionDependencies,
): Promise<GrowthCareerMutationResult> {
  return executeGrowthEntityMutation(
    input,
    dependencies,
    careerMutationExecution,
  );
}
