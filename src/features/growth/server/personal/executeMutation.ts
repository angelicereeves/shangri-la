import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseGrowthPersonalRequest,
} from "@/lib/validation/growth/personalDispatch";

import type {
  GrowthPersonalRequest,
} from "@/lib/validation/growth/personalMutations";

import {
  getGrowthPersonalResultSchema,
} from "@/lib/validation/growth/personalResultRegistry";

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
  executeGrowthCreateInterest,
  executeGrowthUpdateInterest,
  executeGrowthArchiveInterest,
  executeGrowthRestoreInterest,
  executeGrowthCreateDevelopmentArea,
  executeGrowthUpdateDevelopmentArea,
  executeGrowthArchiveDevelopmentArea,
  executeGrowthRestoreDevelopmentArea,
} from "./personalEntityExecution";

import type {
  GrowthPersonalMutationIdentifiers,
  GrowthPersonalMutationResult,
} from "./personalEntityExecution";

/* =========================================================
   Personal mutation input
========================================================= */

export interface ExecuteGrowthPersonalMutationInput {
  readonly userId: string;
  readonly request: unknown;
}

/* =========================================================
   Trusted identifier allocation
========================================================= */

function allocatePersonalMutationIdentifiers(
  database: Firestore,
  userId: string,
  request: GrowthPersonalRequest,
): GrowthPersonalMutationIdentifiers {
  switch (request.operationType) {
    case "personal.createInterest":
      return {
        entityId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_INTERESTS,
        ).id,
      };

    case "personal.createDevelopmentArea":
      return {
        entityId: newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
        ).id,
      };

    case "personal.updateInterest":
    case "personal.archiveInterest":
    case "personal.restoreInterest":
    case "personal.updateDevelopmentArea":
    case "personal.archiveDevelopmentArea":
    case "personal.restoreDevelopmentArea":
      return {
        entityId: request.payload.entityId,
      };
  }
}

/* =========================================================
   Personal operation execution
========================================================= */

async function executePersonalOperation(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequest,
  identifiers: GrowthPersonalMutationIdentifiers,
): Promise<GrowthPersonalMutationResult> {
  switch (request.operationType) {
    case "personal.createInterest":
      return executeGrowthCreateInterest(
        context,
        request,
        identifiers,
      );

    case "personal.updateInterest":
      return executeGrowthUpdateInterest(
        context,
        request,
      );

    case "personal.archiveInterest":
      return executeGrowthArchiveInterest(
        context,
        request,
      );

    case "personal.restoreInterest":
      return executeGrowthRestoreInterest(
        context,
        request,
      );

    case "personal.createDevelopmentArea":
      return executeGrowthCreateDevelopmentArea(
        context,
        request,
        identifiers,
      );

    case "personal.updateDevelopmentArea":
      return executeGrowthUpdateDevelopmentArea(
        context,
        request,
      );

    case "personal.archiveDevelopmentArea":
      return executeGrowthArchiveDevelopmentArea(
        context,
        request,
      );

    case "personal.restoreDevelopmentArea":
      return executeGrowthRestoreDevelopmentArea(
        context,
        request,
      );
  }
}

/* =========================================================
   Shared transaction execution configuration
========================================================= */

const personalMutationExecution:
  GrowthEntityMutationExecutionWithResult<
    GrowthPersonalRequest,
    GrowthPersonalMutationIdentifiers,
    GrowthPersonalMutationResult
  > = {
    parseRequest: parseGrowthPersonalRequest,

    allocateIdentifiers:
      allocatePersonalMutationIdentifiers,

    execute: executePersonalOperation,

    resultSchemaFor: (request) =>
      getGrowthPersonalResultSchema(
        request.operationType,
      ),
  };

/* =========================================================
   Personal transaction entry point
========================================================= */

export function executeGrowthPersonalMutation(
  input: ExecuteGrowthPersonalMutationInput,
  dependencies: GrowthEntityTransactionDependencies,
): Promise<GrowthPersonalMutationResult> {
  return executeGrowthEntityMutation(
    input,
    dependencies,
    personalMutationExecution,
  );
}
