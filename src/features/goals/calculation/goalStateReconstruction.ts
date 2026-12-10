import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  goalEntityIdSchema,
  goalUserIdSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  validateGoalProgressMutationHistory,
  type ValidatedGoalProgressMutationHistory,
  type FailedGoalProgressMutationHistory,
} from "../mutations/goalProgressMutationHistory";

import {
  replayGoalMeasurementHistory,
  type SuccessfulGoalMeasurementHistoryReplay,
  type FailedGoalMeasurementHistoryReplay,
} from "./goalMeasurementHistoryReplay";

/* =========================================================
   Reconstruction input contracts
   ========================================================= */

export interface GoalStateReconstructionContext {
  readonly userId: string;
  readonly goalId: string;
  readonly measurementRevision: number;
  readonly historyVersion: number;
}

export interface GoalStateReconstructionInput {
  readonly context: unknown;

  readonly records: unknown;
  readonly revisions: unknown;
  readonly measurementRevisions: unknown;

  readonly derivationEvidence?: unknown;
}

/* =========================================================
   Reconstruction result contracts
   ========================================================= */

export interface SuccessfulGoalStateReconstruction {
  status: "success";

  context: GoalStateReconstructionContext;

  measurementRevision: GoalMeasurementRevision;

  state: GoalMeasurementState;

  history: ValidatedGoalProgressMutationHistory;

  replay: SuccessfulGoalMeasurementHistoryReplay;
}

export type FailedGoalStateReconstruction =
  | {
      status: "error";

      errorCode:
        | "invalid_reconstruction_input"
        | "invalid_context"
        | "measurement_revision_conflict"
        | "history_version_conflict";
    }
  | {
      status: "error";
      errorCode: "history_validation_failure";
      cause: FailedGoalProgressMutationHistory;
    }
  | {
      status: "error";
      errorCode: "history_replay_failure";
      cause: FailedGoalMeasurementHistoryReplay;
    };

export type GoalStateReconstructionResult =
  | SuccessfulGoalStateReconstruction
  | FailedGoalStateReconstruction;

/* =========================================================
   Reconstruction context validation
   ========================================================= */

function parseReconstructionContext(
  input: unknown,
): GoalStateReconstructionContext | null {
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
    measurementRevision:
      measurementRevision.data,
    historyVersion: historyVersion.data,
  };
}

/* =========================================================
   Authoritative historical state reconstruction
   ========================================================= */

/**
 * Reconstructs measurement state from supplied authoritative
 * progress records and historical measurement revisions.
 *
 * Stored measurement projections are deliberately excluded
 * from the reconstruction input.
 *
 * The supplied context must originate from an independently
 * established authoritative goal snapshot.
 *
 * Successful reconstruction establishes internal consistency
 * of the supplied progress history and measurement replay.
 *
 * It does not establish database collection completeness,
 * authenticated authorization, lifecycle event completeness,
 * or historical structural evidence authenticity.
 *
 * No caller-owned documents are mutated.
 * No partial successful result is returned on failure.
 */
export function reconstructGoalMeasurementState(
  input: Readonly<GoalStateReconstructionInput>,
): GoalStateReconstructionResult {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return {
      status: "error",
      errorCode: "invalid_reconstruction_input",
    };
  }

  /* -----------------------------------------------------
     Independently established reconstruction context
     ----------------------------------------------------- */

  const context =
    parseReconstructionContext(input.context);

  if (context === null) {
    return {
      status: "error",
      errorCode: "invalid_context",
    };
  }

  /* -----------------------------------------------------
     Authoritative progress history validation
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
      errorCode: "history_validation_failure",
      cause: history,
    };
  }

  /* -----------------------------------------------------
     Authoritative measurement revision boundary
     ----------------------------------------------------- */

  const latestRevision =
    history.measurementRevisions[
      history.measurementRevisions.length - 1
    ];

  if (
    latestRevision === undefined ||
    latestRevision.revision !==
      context.measurementRevision
  ) {
    return {
      status: "error",
      errorCode: "measurement_revision_conflict",
    };
  }

  /* -----------------------------------------------------
     Authoritative history version boundary
     ----------------------------------------------------- */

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
     Deterministic historical replay
     ----------------------------------------------------- */

  const replay = replayGoalMeasurementHistory({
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

    derivationEvidence:
      input.derivationEvidence,
  });

  if (replay.status === "error") {
    return {
      status: "error",
      errorCode: "history_replay_failure",
      cause: replay,
    };
  }

  /* -----------------------------------------------------
     Defensive reconstructed revision consistency
     ----------------------------------------------------- */

  if (
    replay.finalMeasurementRevision !==
    context.measurementRevision
  ) {
    return {
      status: "error",
      errorCode: "measurement_revision_conflict",
    };
  }

  /* -----------------------------------------------------
     Independent reconstructed result
     ----------------------------------------------------- */

  return {
    status: "success",

    context,

    measurementRevision:
      structuredClone(latestRevision),

    state:
      structuredClone(replay.finalState),

    history,

    replay,
  };
}
