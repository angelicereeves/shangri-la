import "server-only";

import { COLLECTIONS } from "@/config/database";

import {
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseGrowthPathRequest,
} from "@/lib/validation/growth/pathDispatch";

import type {
  GrowthPathRequest,
} from "@/lib/validation/growth/pathMutations";

import {
  getGrowthPathResultSchema,
  type GrowthPathResult,
} from "@/lib/validation/growth/pathResultRegistry";

import {
  executeGrowthEntityMutation,
} from "../executeEntityMutation";

import type {
  GrowthEntityTransactionDependencies,
  GrowthEntityMutationExecutionWithResult,
} from "../executeEntityMutation";

import {
  executeGrowthPathEntityMutation,
  type GrowthPathExecutionIdentifiers,
} from "./pathEntityExecution";

import {
  executeGrowthPathStepMutation,
} from "./pathStepExecution";

const execution: GrowthEntityMutationExecutionWithResult<
  GrowthPathRequest,
  GrowthPathExecutionIdentifiers,
  GrowthPathResult
> = {
  parseRequest: parseGrowthPathRequest,

  resultSchemaFor(request) {
    return getGrowthPathResultSchema(
      request.operationType,
    );
  },

  allocateIdentifiers(
    database,
    userId,
    request,
  ) {
    const entityId =
      request.operationType === "path.createPath"
        ? newGrowthAdminDocument(
            database,
            userId,
            COLLECTIONS.GROWTH_PATHS,
          ).id
        : request.operationType === "path.createStep"
          ? newGrowthAdminDocument(
              database,
              userId,
              COLLECTIONS.GROWTH_PATH_STEPS,
            ).id
          : request.payload.entityId;

    const eventId = newGrowthAdminDocument(
      database,
      userId,
      COLLECTIONS.GROWTH_PATH_EVENTS,
    ).id;

    return {
      entityId,
      eventId,
    };
  },

  async execute(
    context,
    request,
    identifiers,
  ) {
    switch (request.operationType) {
      case "path.createPath":
      case "path.updatePath":
      case "path.setStatus":
      case "path.archivePath":
      case "path.restorePath":
        return executeGrowthPathEntityMutation(
          context,
          request,
          identifiers,
        );

      case "path.createStep":
      case "path.updateStep":
      case "path.setStepStatus":
      case "path.archiveStep":
      case "path.restoreStep":
      case "path.reorderStep":
      case "path.setStepDependencies":
        return executeGrowthPathStepMutation(
          context,
          request,
          identifiers,
        );
    }
  },
};

export function executeGrowthPathMutation(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthEntityTransactionDependencies,
): Promise<GrowthPathResult> {
  return executeGrowthEntityMutation(
    input,
    dependencies,
    execution,
  );
}
