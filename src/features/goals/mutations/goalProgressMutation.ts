import {
  goalEntityIdSchema,
  goalUserIdSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  correctGoalProgressInputSchema,
  voidGoalProgressInputSchema,
  restoreGoalProgressInputSchema,
} from "@/lib/validation/goalProgressInput";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import {
  replayGoalMeasurementHistory,
} from "../calculation/goalMeasurementHistoryReplay";

import type {
  FailedGoalMeasurementHistoryReplay,
  SuccessfulGoalMeasurementHistoryReplay,
} from "../calculation/goalMeasurementHistoryReplay";

import {
  validateGoalProgressMutationHistory,
} from "./goalProgressMutationHistory";

import type {
  FailedGoalProgressMutationHistory,
  ValidatedGoalProgressMutationHistory,
} from "./goalProgressMutationHistory";

import {
  prepareGoalProgressMutation,
} from "./goalProgressMutationPreparation";

import type {
  GoalProgressMutationPreparationErrorCode,
} from "./goalProgressMutationPreparation";

import type {
  GoalProgressMutationContext,
  GoalProgressMutationRequest,
} from "./goalProgressMutationEligibility";

/* =========================================================
   Integrated mutation contracts
   ========================================================= */

export interface GoalProgressMutationInput {
  readonly type: unknown;
  readonly input: unknown;
  readonly context: unknown;
  readonly metadata: unknown;

  readonly records: unknown;
  readonly revisions: unknown;
  readonly measurementRevisions: unknown;

  readonly derivationEvidence?: unknown;
}

export interface SuccessfulGoalProgressMutation {
  status: "success";

  record: GoalProgressRecord;
  revision: GoalProgressRecordRevision;

  previousHistoryVersion: number;
  historyVersion: number;

  previousReplay: SuccessfulGoalMeasurementHistoryReplay;
  replay: SuccessfulGoalMeasurementHistoryReplay;
}

export type FailedGoalProgressMutation =
  | {
      status: "error";
      errorCode:
        | "invalid_mutation_engine_input"
        | "invalid_context"
        | "invalid_mutation_type"
        | "invalid_mutation_input"
        | "goal_identity_mismatch"
        | "measurement_revision_conflict"
        | "history_version_conflict"
        | "record_not_found"
        | "current_revision_not_found"
        | "duplicate_operation_id";
    }
  | {
      status: "error";
      errorCode: "existing_history_failure";
      cause: FailedGoalProgressMutationHistory;
    }
  | {
      status: "error";
      errorCode: "mutation_preparation_failure";
      cause: GoalProgressMutationPreparationErrorCode;
    }
  | {
      status: "error";
      errorCode: "candidate_history_failure";
      cause: FailedGoalProgressMutationHistory;
    }
  | {
      status: "error";
      errorCode: "existing_replay_failure";
      cause: FailedGoalMeasurementHistoryReplay;
    }
  | {
      status: "error";
      errorCode: "candidate_replay_failure";
      cause: FailedGoalMeasurementHistoryReplay;
    };

export type GoalProgressMutationResult =
  | SuccessfulGoalProgressMutation
  | FailedGoalProgressMutation;

/* =========================================================
   Runtime context validation
   ========================================================= */

function parseContext(
  input: unknown,
): GoalProgressMutationContext | null {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return null;
  }

  const candidate =
    input as Record<string, unknown>;

  const userId =
    goalUserIdSchema.safeParse(candidate.userId);

  const goalId =
    goalEntityIdSchema.safeParse(candidate.goalId);

  const measurementRevision =
    goalVersionSchema.safeParse(
      candidate.measurementRevision,
    );

  const historyVersion =
    goalVersionSchema.safeParse(
      candidate.historyVersion,
    );

  if (
    !userId.success ||
    !goalId.success ||
    !measurementRevision.success ||
    !historyVersion.success
  ) {
    return null;
  }

  return {
    userId: userId.data,
    goalId: goalId.data,
    measurementRevision: measurementRevision.data,
    historyVersion: historyVersion.data,
  };
}

/* =========================================================
   Runtime request validation
   ========================================================= */

function parseRequest(
  type: unknown,
  input: unknown,
): GoalProgressMutationRequest | null {
  switch (type) {
    case "correct": {
      const result =
        correctGoalProgressInputSchema.safeParse(input);

      return result.success
        ? { type, input: result.data }
        : null;
    }

    case "void": {
      const result =
        voidGoalProgressInputSchema.safeParse(input);

      return result.success
        ? { type, input: result.data }
        : null;
    }

    case "restore": {
      const result =
        restoreGoalProgressInputSchema.safeParse(input);

      return result.success
        ? { type, input: result.data }
        : null;
    }

    default:
      return null;
  }
}

/* =========================================================
   Authoritative replay projection
   ========================================================= */

function replayValidatedHistory(
  context: GoalProgressMutationContext,
  history: ValidatedGoalProgressMutationHistory,
  derivationEvidence: unknown,
) {
  return replayGoalMeasurementHistory({
    userId: context.userId,
    goalId: context.goalId,

    measurementRevisions:
      history.measurementRevisions,

    records: history.records.map((record) => ({
      id: record.id,
      sequence: record.sequence,
      measurementRevision:
        record.measurementRevision,
      effectiveDateKey:
        record.effectiveDateKey,
      operation: record.operation,
      status: record.status,
    })),

    derivationEvidence,
  });
}

/* =========================================================
   Unified historical progress mutation
   ========================================================= */

/**
 * Produces a validated correction, void, or restoration
 * proposal and reconstructs its resulting measurement
 * state across the supplied measurement history.
 *
 * Both existing and candidate histories must be valid.
 * Both must replay successfully.
 *
 * The supplied history must originate from a trusted,
 * complete, goal-scoped collection.
 *
 * Authorization, database completeness, text reference
 * authenticity, operation deduplication outside the
 * supplied progress history, and transactional
 * persistence remain caller responsibilities.
 *
 * No caller-owned documents are mutated.
 * No successful mutation proposal is returned on failure.
 */
export function executeGoalProgressMutation(
  input: GoalProgressMutationInput,
): GoalProgressMutationResult {
  /* -----------------------------------------------------
     Validate runtime input
     ----------------------------------------------------- */

  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return {
      status: "error",
      errorCode: "invalid_mutation_engine_input",
    };
  }

  const context = parseContext(input.context);

  if (context === null) {
    return {
      status: "error",
      errorCode: "invalid_context",
    };
  }

  if (
    input.type !== "correct" &&
    input.type !== "void" &&
    input.type !== "restore"
  ) {
    return {
      status: "error",
      errorCode: "invalid_mutation_type",
    };
  }

  const request = parseRequest(
    input.type,
    input.input,
  );

  if (request === null) {
    return {
      status: "error",
      errorCode: "invalid_mutation_input",
    };
  }

  if (request.input.goalId !== context.goalId) {
    return {
      status: "error",
      errorCode: "goal_identity_mismatch",
    };
  }

  if (
    request.input.expectation.measurementRevision !==
    context.measurementRevision
  ) {
    return {
      status: "error",
      errorCode: "measurement_revision_conflict",
    };
  }

  if (
    request.input.expectation.historyVersion !==
    context.historyVersion
  ) {
    return {
      status: "error",
      errorCode: "history_version_conflict",
    };
  }

  /* -----------------------------------------------------
     Validate complete existing history
     ----------------------------------------------------- */

  const history =
    validateGoalProgressMutationHistory({
      userId: context.userId,
      goalId: context.goalId,

      records: input.records,
      revisions: input.revisions,
      measurementRevisions:
        input.measurementRevisions,
    });

  if (history.status === "error") {
    return {
      status: "error",
      errorCode: "existing_history_failure",
      cause: history,
    };
  }

  /* -----------------------------------------------------
     Verify current measurement context
     ----------------------------------------------------- */

  const latestMeasurementRevision =
    history.measurementRevisions[
      history.measurementRevisions.length - 1
    ];

  if (
    latestMeasurementRevision === undefined ||
    latestMeasurementRevision.revision !==
      context.measurementRevision
  ) {
    return {
      status: "error",
      errorCode: "measurement_revision_conflict",
    };
  }

  /*
   * Every historical measurement revision must remain
   * within the authoritative history version boundary.
   *
   * Measurement revision ordering alone does not establish
   * history version consistency.
   */
  for (const revision of history.measurementRevisions) {
    if (
      revision.historyVersion >
      context.historyVersion
    ) {
      return {
        status: "error",
        errorCode: "history_version_conflict",
      };
    }
  }

  /* -----------------------------------------------------
     Resolve authoritative mutation target
     ----------------------------------------------------- */

  const record = history.records.find(
    (candidate) =>
      candidate.id === request.input.recordId,
  );

  if (record === undefined) {
    return {
      status: "error",
      errorCode: "record_not_found",
    };
  }

  const currentRevision = history.revisions.find(
    (candidate) =>
      candidate.recordId === record.id &&
      candidate.revision === record.currentRevision,
  );

  if (currentRevision === undefined) {
    return {
      status: "error",
      errorCode: "current_revision_not_found",
    };
  }

  /* -----------------------------------------------------
     Reject previously used progress operation IDs
     ----------------------------------------------------- */

  const operationId = request.input.operationId;

  if (
    history.records.some(
      (candidate) =>
        candidate.operationId === operationId,
    ) ||
    history.revisions.some(
      (candidate) =>
        candidate.operationId === operationId,
    )
  ) {
    return {
      status: "error",
      errorCode: "duplicate_operation_id",
    };
  }

  /* -----------------------------------------------------
     Prepare the proposed mutation
     ----------------------------------------------------- */

  const preparation = prepareGoalProgressMutation({
    type: request.type,
    input: request.input,
    context,
    record,
    currentRevision,
    metadata: input.metadata,
  });

  if (preparation.status === "error") {
    return {
      status: "error",
      errorCode: "mutation_preparation_failure",
      cause: preparation.errorCode,
    };
  }

  /* -----------------------------------------------------
     Construct independent candidate history
     ----------------------------------------------------- */

  const candidateHistory =
    validateGoalProgressMutationHistory({
      userId: context.userId,
      goalId: context.goalId,

      records: history.records.map(
        (candidate) =>
          candidate.id === record.id
            ? preparation.record
            : candidate,
      ),

      revisions: [
        ...history.revisions,
        preparation.revision,
      ],

      measurementRevisions:
        history.measurementRevisions,
    });

  if (candidateHistory.status === "error") {
    return {
      status: "error",
      errorCode: "candidate_history_failure",
      cause: candidateHistory,
    };
  }

  /* -----------------------------------------------------
     Reconstruct existing authoritative measurement state
     ----------------------------------------------------- */

  const previousReplay = replayValidatedHistory(
    context,
    history,
    input.derivationEvidence,
  );

  if (previousReplay.status === "error") {
    return {
      status: "error",
      errorCode: "existing_replay_failure",
      cause: previousReplay,
    };
  }

  /* -----------------------------------------------------
     Reconstruct proposed measurement state
     ----------------------------------------------------- */

  const replay = replayValidatedHistory(
    context,
    candidateHistory,
    input.derivationEvidence,
  );

  if (replay.status === "error") {
    return {
      status: "error",
      errorCode: "candidate_replay_failure",
      cause: replay,
    };
  }

  /* -----------------------------------------------------
     Return complete validated mutation proposal
     ----------------------------------------------------- */

  return {
    status: "success",

    record: preparation.record,
    revision: preparation.revision,

    previousHistoryVersion:
      preparation.previousHistoryVersion,

    historyVersion:
      preparation.historyVersion,

    previousReplay,
    replay,
  };
}
