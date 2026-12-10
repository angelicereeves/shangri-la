import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  prepareGoalMeasurementHistory,
} from "./goalMeasurementHistoryPreparation";

import type {
  GoalMeasurementHistoryPreparationInput,
  FailedGoalMeasurementHistoryPreparation,
} from "./goalMeasurementHistoryPreparation";

import {
  executeGoalMeasurementTransition,
} from "./goalMeasurementTransition";

import type {
  GoalMeasurementTransitionErrorCode,
} from "./goalMeasurementTransition";

import {
  replayGoalMeasurementProgress,
} from "./goalMeasurementReplay";

import type {
  SuccessfulGoalMeasurementReplay,
  FailedGoalMeasurementReplay,
} from "./goalMeasurementReplay";

/* =========================================================
   Historical structural evidence contracts
   ========================================================= */

export interface GoalHistoricalDerivationEvidence {
  readonly measurementRevision: number;
  readonly structuralRevision: unknown;
  readonly completionEvidence: unknown;
}

/* =========================================================
   Historical replay contracts
   ========================================================= */

export interface GoalMeasurementHistoryReplayInput
  extends GoalMeasurementHistoryPreparationInput {
  readonly derivationEvidence?: unknown;
}

export interface GoalMeasurementHistoryReplaySegment
  extends SuccessfulGoalMeasurementReplay {
  measurementRevision: number;
  transitionType:
    GoalMeasurementRevision["transition"]["type"];
}

export interface SuccessfulGoalMeasurementHistoryReplay {
  status: "success";
  initialState: GoalMeasurementState;
  finalState: GoalMeasurementState;
  finalMeasurementRevision: number;
  revisionCount: number;
  appliedRecordCount: number;
  excludedRecordCount: number;
  segments: GoalMeasurementHistoryReplaySegment[];
}

export type FailedGoalMeasurementHistoryReplay =
  | {
      status: "error";
      errorCode: "history_preparation_failure";
      cause: FailedGoalMeasurementHistoryPreparation;
    }
  | {
      status: "error";
      errorCode:
        | "invalid_derivation_evidence"
        | "duplicate_derivation_evidence"
        | "unexpected_derivation_evidence"
        | "missing_derivation_evidence";
      measurementRevision?: number;
    }
  | {
      status: "error";
      errorCode: "transition_failure";
      measurementRevision: number;
      transitionErrorCode:
        GoalMeasurementTransitionErrorCode;
    }
  | {
      status: "error";
      errorCode: "revision_replay_failure";
      measurementRevision: number;
      cause: FailedGoalMeasurementReplay;
    }
  | {
      status: "error";
      errorCode: "empty_prepared_history";
    };

export type GoalMeasurementHistoryReplayResult =
  | SuccessfulGoalMeasurementHistoryReplay
  | FailedGoalMeasurementHistoryReplay;

/* =========================================================
   Historical derivation evidence indexing
   ========================================================= */

type EvidencePreparationResult =
  | {
      status: "success";
      evidence: Map<
        number,
        GoalHistoricalDerivationEvidence
      >;
    }
  | FailedGoalMeasurementHistoryReplay;

function prepareDerivationEvidence(
  input: unknown,
  revisions: readonly GoalMeasurementRevision[],
): EvidencePreparationResult {
  const candidates =
    input === undefined ? [] : input;

  if (!Array.isArray(candidates)) {
    return {
      status: "error",
      errorCode: "invalid_derivation_evidence",
    };
  }

  const requiredRevisions = new Set(
    revisions
      .filter(
        (revision) =>
          revision.transition.type === "derived",
      )
      .map((revision) => revision.revision),
  );

  const evidence = new Map<
    number,
    GoalHistoricalDerivationEvidence
  >();

  for (const candidate of candidates) {
    if (
      typeof candidate !== "object" ||
      candidate === null ||
      Array.isArray(candidate)
    ) {
      return {
        status: "error",
        errorCode: "invalid_derivation_evidence",
      };
    }

    const validation = goalVersionSchema.safeParse(
      candidate.measurementRevision,
    );

    if (
      !validation.success ||
      !Object.prototype.hasOwnProperty.call(
        candidate,
        "structuralRevision",
      ) ||
      !Object.prototype.hasOwnProperty.call(
        candidate,
        "completionEvidence",
      )
    ) {
      return {
        status: "error",
        errorCode: "invalid_derivation_evidence",
      };
    }

    const measurementRevision = validation.data;

    if (evidence.has(measurementRevision)) {
      return {
        status: "error",
        errorCode: "duplicate_derivation_evidence",
        measurementRevision,
      };
    }

    if (!requiredRevisions.has(measurementRevision)) {
      return {
        status: "error",
        errorCode: "unexpected_derivation_evidence",
        measurementRevision,
      };
    }

    evidence.set(measurementRevision, {
      measurementRevision,
      structuralRevision:
        candidate.structuralRevision,
      completionEvidence:
        candidate.completionEvidence,
    });
  }

  for (const measurementRevision of requiredRevisions) {
    if (!evidence.has(measurementRevision)) {
      return {
        status: "error",
        errorCode: "missing_derivation_evidence",
        measurementRevision,
      };
    }
  }

  return {
    status: "success",
    evidence,
  };
}

/* =========================================================
   Independent state snapshots
   ========================================================= */

function cloneMeasurementState(
  state: Readonly<GoalMeasurementState>,
): GoalMeasurementState {
  if (state.type === "hybrid") {
    return {
      ...state,
      milestoneComponent: {
        ...state.milestoneComponent,
      },
      secondaryComponent: {
        ...state.secondaryComponent,
      },
    };
  }

  return { ...state };
}

/* =========================================================
   Multi-revision historical replay
   ========================================================= */

/**
 * Reconstructs measurement state across a complete
 * supplied measurement revision history.
 *
 * Measurement revisions execute in revision order.
 * Each revision applies its transition before replaying
 * its associated authoritative progress records.
 *
 * Inherited, converted, and derived hybrid transitions
 * receive reconstructed preceding measurement state.
 *
 * Derived transitions require independently established
 * historical completion evidence for their exact
 * measurement revision boundary.
 *
 * This function reconstructs currently authoritative
 * history. It does not resolve point-in-time versions,
 * authenticate historical evidence, establish database
 * completeness, or authorize persisted mutations.
 *
 * No caller-owned documents are mutated.
 * No partial successful result is returned on failure.
 */
export function replayGoalMeasurementHistory(
  input: Readonly<GoalMeasurementHistoryReplayInput>,
): GoalMeasurementHistoryReplayResult {
  /* -----------------------------------------------------
     Prepare authoritative measurement history
     ----------------------------------------------------- */

  const preparation =
    prepareGoalMeasurementHistory(input);

  if (preparation.status === "error") {
    return {
      status: "error",
      errorCode: "history_preparation_failure",
      cause: preparation,
    };
  }

  /* -----------------------------------------------------
     Prepare historical derivation evidence
     ----------------------------------------------------- */

  const evidencePreparation =
    prepareDerivationEvidence(
      input.derivationEvidence,
      preparation.revisions.map(
        (partition) => partition.revision,
      ),
    );

  if (evidencePreparation.status === "error") {
    return evidencePreparation;
  }

  /* -----------------------------------------------------
     Establish sequential replay state
     ----------------------------------------------------- */

  const segments:
    GoalMeasurementHistoryReplaySegment[] = [];

  let previousRevision:
    GoalMeasurementRevision | undefined;

  let previousState:
    GoalMeasurementState | undefined;

  let appliedRecordCount = 0;
  let excludedRecordCount = 0;

  /* -----------------------------------------------------
     Execute measurement revision history
     ----------------------------------------------------- */

  for (const partition of preparation.revisions) {
    const { revision, records } = partition;

    const historicalEvidence =
      evidencePreparation.evidence.get(
        revision.revision,
      );

    /* ---------------------------------------------------
       Execute the governing measurement transition
       --------------------------------------------------- */

    const transition =
      executeGoalMeasurementTransition({
        revision,

        sourceRevision: previousRevision,
        sourceState: previousState,

        structuralRevision:
          historicalEvidence?.structuralRevision,

        completionEvidence:
          historicalEvidence?.completionEvidence,
      });

    if (transition.status === "error") {
      return {
        status: "error",
        errorCode: "transition_failure",
        measurementRevision: revision.revision,
        transitionErrorCode: transition.errorCode,
      };
    }

    /* ---------------------------------------------------
       Replay authoritative revision progress
       --------------------------------------------------- */

    const replay = replayGoalMeasurementProgress({
      configuration: revision.configuration,
      measurementRevision: revision.revision,
      initialState: transition.state,
      records,
    });

    if (replay.status === "error") {
      return {
        status: "error",
        errorCode: "revision_replay_failure",
        measurementRevision: revision.revision,
        cause: replay,
      };
    }

    /* ---------------------------------------------------
       Preserve revision-level reconstruction results
       --------------------------------------------------- */

    segments.push({
      ...replay,
      measurementRevision: revision.revision,
      transitionType: revision.transition.type,
    });

    appliedRecordCount += replay.appliedRecordCount;

    excludedRecordCount += replay.excludedRecordCount;

    /* ---------------------------------------------------
       Establish the next transition's historical source
       --------------------------------------------------- */

    previousRevision = revision;

    previousState = cloneMeasurementState(
      replay.finalState,
    );
  }

  /* -----------------------------------------------------
     Establish complete historical replay result
     ----------------------------------------------------- */

  const firstSegment = segments[0];

  const finalSegment =
    segments[segments.length - 1];

  if (
    firstSegment === undefined ||
    finalSegment === undefined
  ) {
    return {
      status: "error",
      errorCode: "empty_prepared_history",
    };
  }

  return {
    status: "success",

    initialState: cloneMeasurementState(
      firstSegment.initialState,
    ),

    finalState: cloneMeasurementState(
      finalSegment.finalState,
    ),

    finalMeasurementRevision:
      finalSegment.measurementRevision,

    revisionCount: segments.length,

    appliedRecordCount,

    excludedRecordCount,

    segments,
  };
}
