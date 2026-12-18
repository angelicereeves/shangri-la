import "server-only";

import { COLLECTIONS } from "@/config/database";

import {
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseGrowthLearningRequest,
} from "@/lib/validation/growth/learningDispatch";

import type {
  GrowthLearningRequest,
} from "@/lib/validation/growth/learningMutations";

import {
  executeGrowthEntityMutation,
} from "../executeEntityMutation";

import type {
  GrowthEntityTransactionDependencies,
  GrowthEntityMutationExecution,
} from "../executeEntityMutation";

import {
  executeGrowthLearningItemMutation,
} from "./itemMutations";

import type {
  GrowthLearningMutationIdentifiers,
  GrowthLearningMutationResult,
} from "./itemMutations";

import {
  executeGrowthLearningUnitMutation,
} from "./unitMutations";

/* =========================================================
   Learning transaction execution configuration
========================================================= */

const execution: GrowthEntityMutationExecution<
  GrowthLearningRequest,
  GrowthLearningMutationIdentifiers
> = {
  parseRequest: parseGrowthLearningRequest,

  allocateIdentifiers(
    database,
    userId,
    request,
  ) {
    const entityId =
      request.operationType === "learning.createItem"
        ? newGrowthAdminDocument(
            database,
            userId,
            COLLECTIONS.GROWTH_LEARNING_ITEMS,
          ).id
        : request.operationType === "learning.createUnit"
          ? newGrowthAdminDocument(
              database,
              userId,
              COLLECTIONS.GROWTH_LEARNING_UNITS,
            ).id
          : request.payload.entityId;

    const eventId = newGrowthAdminDocument(
      database,
      userId,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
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
      case "learning.createItem":
      case "learning.updateItem":
      case "learning.archiveItem":
      case "learning.restoreItem":
      case "learning.setProgress":
      case "learning.setProgressMode":
      case "learning.setStatus":
        return executeGrowthLearningItemMutation(
          context,
          request,
          identifiers,
        );

      case "learning.createUnit":
      case "learning.updateUnit":
      case "learning.archiveUnit":
      case "learning.restoreUnit":
        return executeGrowthLearningUnitMutation(
          context,
          request,
          identifiers,
        );
    }
  },
};

/* =========================================================
   Public Learning mutation execution
========================================================= */

export function executeGrowthLearningMutation(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthEntityTransactionDependencies,
): Promise<GrowthLearningMutationResult> {
  return executeGrowthEntityMutation(
    input,
    dependencies,
    execution,
  );
}
