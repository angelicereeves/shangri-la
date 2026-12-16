import "server-only";

import { randomUUID } from "node:crypto";

import { COLLECTIONS } from "@/config/database";

import {
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseGrowthPracticeRequest,
} from "@/lib/validation/growth/practiceDispatch";

import type {
  GrowthPracticeRequest,
} from "@/lib/validation/growth/practiceMutations";

import {
  executeGrowthEntityMutation,
} from "../executeEntityMutation";

import type {
  GrowthEntityTransactionDependencies,
  GrowthEntityMutationExecution,
  GrowthEntityMutationResult,
} from "../executeEntityMutation";

import {
  executeGrowthPracticeSessionMutation,
} from "./sessionMutations";

import {
  executeGrowthPracticeTimerMutation,
} from "./timerMutations";

/* =========================================================
   Stable transaction identifiers
========================================================= */

interface GrowthPracticeMutationIdentifiers {
  readonly sessionId?: string;
  readonly timerId?: string;
  readonly revisionId: string;
}

/* =========================================================
   Practice transaction execution configuration
========================================================= */

const execution: GrowthEntityMutationExecution<
  GrowthPracticeRequest,
  GrowthPracticeMutationIdentifiers
> = {
  parseRequest: parseGrowthPracticeRequest,

  allocateIdentifiers(
    database,
    userId,
    request,
  ) {
    const createsSession =
      request.operationType === "practice.recordSession" ||
      request.operationType === "practice.finishTimer";

    const sessionId = createsSession
      ? newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        ).id
      : undefined;

    const timerId =
      request.operationType === "practice.startTimer"
        ? randomUUID()
        : undefined;

    const revisionId = newGrowthAdminDocument(
      database,
      userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ).id;

    return {
      ...(sessionId !== undefined
        ? { sessionId }
        : {}),

      ...(timerId !== undefined
        ? { timerId }
        : {}),

      revisionId,
    };
  },

  async execute(
    context,
    request,
    identifiers,
  ) {
    switch (request.operationType) {
      case "practice.recordSession":
      case "practice.correctSession":
      case "practice.voidSession":
      case "practice.restoreSession":
        return executeGrowthPracticeSessionMutation(
          context,
          request,
          identifiers,
        );

      case "practice.startTimer":
      case "practice.pauseTimer":
      case "practice.resumeTimer":
      case "practice.finishTimer":
      case "practice.discardTimer":
        return executeGrowthPracticeTimerMutation(
          context,
          request,
          identifiers,
        );
    }
  },
};

/* =========================================================
   Public Practice mutation execution
========================================================= */

export function executeGrowthPracticeMutation(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthEntityTransactionDependencies,
): Promise<GrowthEntityMutationResult> {
  return executeGrowthEntityMutation(
    input,
    dependencies,
    execution,
  );
}
