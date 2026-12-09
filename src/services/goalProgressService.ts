import {
  runTransaction,
  type DocumentReference,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  goalDocument,
  goalChildDocument,
  newGoalChildDocument,
} from "@/lib/firebase/goalReferences";

import {
  serializeGoalData,
  serializeGoalDocument,
  deserializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  createGoalProgressInputSchema,
  correctGoalProgressInputSchema,
  voidGoalProgressInputSchema,
  restoreGoalProgressInputSchema,
} from "@/lib/validation/goalProgressInput";

import {
  createGoalProgressRecord,
} from "@/features/goals/operations/goalProgressCreation";

import {
  executeGoalProgressMutation,
} from "@/features/goals/mutations/goalProgressMutation";

import {
  calculateGoalMeasurementProgress,
} from "@/features/goals/calculation/goalMeasurementCalculation";

import {
  loadGoalProgressHistory,
} from "./goalHistoryService";

import {
  loadGoalChildren,
} from "./goalChildService";

import {
  rebuildPersistedGoalProjection,
} from "./goalProjectionService";

import {
  readTransactionGoal,
  assertDocumentsAbsent,
  GoalConflictError,
  GoalOperationError,
} from "./goalService";

import type {
  Goal,
} from "@/types/goals";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import type {
  GoalHistoryEvent,
  GoalHistoryEventBase,
  GoalHistoricalMeasurementSnapshot,
} from "@/types/goalHistory";

/* =========================================================
   Public contracts
========================================================= */

export type GoalProgressWriteType =
  | "create"
  | "correct"
  | "void"
  | "restore";

export interface GoalProgressWriteParameters {
  expectedGoalVersion: number;
  asOfDateKey: string;
  input: unknown;
}

export interface GoalProgressWriteResult {
  goal: Goal;
  record: GoalProgressRecord;
  revision: GoalProgressRecordRevision;
}

/* =========================================================
   Request validation
========================================================= */

function parseRequest(
  type: GoalProgressWriteType,
  input: unknown,
) {
  switch (type) {
    case "create":
      return {
        type,
        input: createGoalProgressInputSchema.parse(input),
      } as const;

    case "correct":
      return {
        type,
        input: correctGoalProgressInputSchema.parse(input),
      } as const;

    case "void":
      return {
        type,
        input: voidGoalProgressInputSchema.parse(input),
      } as const;

    case "restore":
      return {
        type,
        input: restoreGoalProgressInputSchema.parse(input),
      } as const;
  }
}

/* =========================================================
   Historical measurement snapshots
========================================================= */

function measurementSnapshot(
  goal: Goal,
): GoalHistoricalMeasurementSnapshot {
  if (goal.measurementProjection.status !== "ready") {
    throw new GoalOperationError(
      "projection_not_ready",
    );
  }

  return {
    measurementRevision: goal.measurementRevision,
    historyVersion: goal.historyVersion,

    state: structuredClone(
      goal.measurementProjection.state,
    ),

    progress: calculateGoalMeasurementProgress({
      configuration: goal.measurement,
      state: goal.measurementProjection.state,
    }).progress,
  };
}

/* =========================================================
   Shared progress persistence
========================================================= */

export async function persistGoalProgress(
  uid: string,
  goalId: string,
  type: GoalProgressWriteType,
  parameters: GoalProgressWriteParameters,
): Promise<GoalProgressWriteResult> {
  const request = parseRequest(
    type,
    parameters.input,
  );

  const asOfDateKey = goalDateKeySchema.parse(
    parameters.asOfDateKey,
  );

  if (request.input.goalId !== goalId) {
    throw new GoalOperationError(
      "goal_identity_mismatch",
    );
  }

  const history = await loadGoalProgressHistory(
    uid,
    goalId,
  );

  const children = await loadGoalChildren(
    uid,
    goalId,
  );

  if (
    history.goal.version !==
      parameters.expectedGoalVersion ||
    history.goal.measurementRevision !==
      request.input.expectation.measurementRevision ||
    history.goal.historyVersion !==
      request.input.expectation.historyVersion
  ) {
    throw new GoalConflictError();
  }

  const operationId = request.input.operationId;

  if (
    history.records.some(
      (record) => record.operationId === operationId,
    ) ||
    history.revisions.some(
      (revision) => revision.operationId === operationId,
    )
  ) {
    throw new GoalOperationError(
      "duplicate_operation_id",
    );
  }

  const notes =
    "notes" in request.input
      ? request.input.notes
      : undefined;

  const reason =
    "reason" in request.input
      ? request.input.reason
      : undefined;

  const parentReference = goalDocument(uid, goalId);

  const recordReference =
    request.type === "create"
      ? newGoalChildDocument(
          uid, goalId, "progressRecords",
        )
      : goalChildDocument(
          uid,
          goalId,
          "progressRecords",
          request.input.recordId,
        );

  const revisionReference = newGoalChildDocument(
    uid, goalId, "progressRevisions",
  );

  const eventReference = goalChildDocument(uid, goalId, "historyEvents", `event-${parameters.expectedGoalVersion + 1}`);

  const notesReference =
    notes === undefined
      ? undefined
      : newGoalChildDocument(
          uid, goalId, "progressText",
        );

  const reasonReference =
    reason === undefined
      ? undefined
      : newGoalChildDocument(
          uid, goalId, "progressText",
        );

  return runTransaction(db, async (transaction) => {
    const goal = await readTransactionGoal(
      transaction,
      parentReference,
      uid,
      parameters.expectedGoalVersion,
    );

    if (
      goal.measurementRevision !==
        request.input.expectation.measurementRevision ||
      goal.historyVersion !==
        request.input.expectation.historyVersion
    ) {
      throw new GoalConflictError();
    }

    if (goal.archivedAt !== undefined) {
      throw new GoalOperationError("goal_archived");
    }

    const recordSnapshot = await transaction.get(
      recordReference,
    );

    const timestamp = new Date().toISOString();

    if (
      Date.parse(timestamp) <
      Date.parse(goal.updatedAt)
    ) {
      throw new GoalOperationError(
        "timestamp_conflict",
      );
    }

    let record: GoalProgressRecord;
    let revision: GoalProgressRecordRevision;
    let previousRecord: GoalProgressRecord | null = null;

    /* -----------------------------------------------------
       Create a new progress record
    ----------------------------------------------------- */

    if (request.type === "create") {
      if (recordSnapshot.exists()) {
        throw new GoalConflictError();
      }

      if (
        request.input.effectiveDateKey > asOfDateKey
      ) {
        throw new GoalOperationError(
          "future_progress_date",
        );
      }

      const sequence =
        history.records.reduce(
          (maximum, item) =>
            Math.max(maximum, item.sequence),
          0,
        ) + 1;

      const result = createGoalProgressRecord({
        goal,

        input: {
          operationId,
          operation: request.input.operation,
          effectiveDateKey:
            request.input.effectiveDateKey,
        },

        metadata: {
          recordId: recordReference.id,
          revisionId: revisionReference.id,
          timestamp,
          sequence,
          expectedVersion: goal.version,

          ...(notesReference
            ? { notesId: notesReference.id }
            : {}),
        },
      });

      if (result.status !== "success") {
        throw new GoalOperationError(
          result.errorCode,
        );
      }

      record = result.record;
      revision = result.revision;
    } else {
      /* ---------------------------------------------------
         Correct, void, or restore existing progress
      --------------------------------------------------- */

      if (!recordSnapshot.exists()) {
        throw new GoalOperationError(
          "record_not_found",
        );
      }

      previousRecord = deserializeGoalDocument(
        recordSnapshot,
        goalProgressRecordSchema,
        uid,
        goalId,
      );

      const historicalRecord = history.records.find(
        (item) => item.id === previousRecord?.id,
      );

      if (
        !historicalRecord ||
        historicalRecord.version !==
          previousRecord.version ||
        previousRecord.version !==
          request.input.expectation.recordVersion
      ) {
        throw new GoalConflictError();
      }

      if (
        request.type === "correct" &&
        request.input.correctedEffectiveDateKey &&
        request.input.correctedEffectiveDateKey >
          asOfDateKey
      ) {
        throw new GoalOperationError(
          "future_progress_date",
        );
      }

      const result = executeGoalProgressMutation({
        type: request.type,
        input: request.input,

        context: {
          userId: uid,
          goalId,
          measurementRevision:
            goal.measurementRevision,
          historyVersion: goal.historyVersion,
        },

        metadata: {
          revisionId: revisionReference.id,
          timestamp,

          ...(notesReference
            ? { notesId: notesReference.id }
            : {}),

          ...(reasonReference
            ? { reasonId: reasonReference.id }
            : {}),
        },

        records: history.records,
        revisions: history.revisions,
        measurementRevisions:
          history.measurementRevisions,
        derivationEvidence:
          history.derivationEvidence,
      });

      if (result.status !== "success") {
        throw new GoalOperationError(
          result.errorCode,
        );
      }

      record = result.record;
      revision = result.revision;
    }

    /* -----------------------------------------------------
       Construct candidate authoritative history
    ----------------------------------------------------- */

    const records = [
      ...history.records.filter(
        (item) => item.id !== record.id,
      ),
      record,
    ];

    const revisions = [
      ...history.revisions,
      revision,
    ];

    /* -----------------------------------------------------
       Maintain-range assessment evidence
    ----------------------------------------------------- */

    let assessmentEvidence: unknown;

    if (
      goal.measurement.type === "numerical" &&
      goal.measurement.mode === "maintain_range"
    ) {
      const firstRevision =
        history.measurementRevisions[0];

      if (!firstRevision) {
        throw new GoalOperationError(
          "missing_measurement_revision",
        );
      }

      const startDateKey =
        goal.planning.plannedStartDate ??
        firstRevision.effectiveDateKey;

      const endDateKey =
        goal.planning.targetDate ??
        asOfDateKey;

      assessmentEvidence = {
        period: {
          startDateKey,
          endDateKey,
          asOfDateKey,
        },

        expectedProgressRecordCount:
          records.length,
      };
    }

    /* -----------------------------------------------------
       Rebuild the parent projection
    ----------------------------------------------------- */

    const updatedGoal =
      rebuildPersistedGoalProjection({
        goal,
        history,
        records,
        revisions,
        milestones: children.milestones,
        timestamp,

        ...(assessmentEvidence !== undefined
          ? { assessmentEvidence }
          : {}),
      });

    /* -----------------------------------------------------
       Historical event
    ----------------------------------------------------- */

    const eventBase: GoalHistoryEventBase = {
      id: eventReference.id,
      userId: uid,
      goalId,
      operationId,

      sequence: updatedGoal.version,

      effectiveDateKey: record.effectiveDateKey,
      recordedAt: timestamp,

      configurationRevision:
        updatedGoal.configurationRevision,

      measurementRevision:
        updatedGoal.measurementRevision,

      planningRevision:
        updatedGoal.planningRevision,

      structuralVersion:
        updatedGoal.structuralVersion,

      historyVersion:
        updatedGoal.historyVersion,

      ...(reasonReference
        ? { reasonId: reasonReference.id }
        : {}),
    };

    const measurementChange = {
      before: measurementSnapshot(goal),
      after: measurementSnapshot(updatedGoal),
    };

    let event: GoalHistoryEvent;

    if (request.type === "create") {
      event = {
        ...eventBase,

        type: "progress_recorded",
        category: "progress",

        recordId: record.id,
        progressOperationType: record.operation.type,

        measurementChange,
      };
    } else {
      if (
        !previousRecord ||
        revision.revisionType === "original"
      ) {
        throw new GoalOperationError(
          "invalid_progress_revision",
        );
      }

      event = {
        ...eventBase,

        type: "progress_corrected",
        category: "correction",

        recordId: record.id,

        previousRecordRevision:
          previousRecord.currentRevision,

        resultingRecordRevision:
          record.currentRevision,

        correctionType: revision.revisionType,

        measurementChange,
      };
    }

    /* -----------------------------------------------------
       Immutable text and history documents
    ----------------------------------------------------- */

    const immutableWrites: {
      reference: DocumentReference;
      data: object;
    }[] = [
      {
        reference: revisionReference,
        data: serializeGoalDocument(
          revision,
          goalProgressRecordRevisionSchema,
        ),
      },
      {
        reference: eventReference,
        data: event,
      },
    ];

    if (notesReference && notes !== undefined) {
      immutableWrites.push({
        reference: notesReference,

        data: {
          id: notesReference.id,
          userId: uid,
          goalId,
          recordId: record.id,
          operationId,
          type: "notes",
          text: notes,
          createdAt: timestamp,
        },
      });
    }

    if (reasonReference && reason !== undefined) {
      immutableWrites.push({
        reference: reasonReference,

        data: {
          id: reasonReference.id,
          userId: uid,
          goalId,
          recordId: record.id,
          operationId,
          type: "reason",
          text: reason,
          createdAt: timestamp,
        },
      });
    }

    await assertDocumentsAbsent(
      transaction,
      immutableWrites.map(
        (write) => write.reference,
      ),
    );

    /* -----------------------------------------------------
       Atomic persistence
    ----------------------------------------------------- */

    transaction.set(
      parentReference,
      serializeGoalDocument(
        updatedGoal,
        goalDocumentSchema,
      ),
    );

    transaction.set(
      recordReference,
      serializeGoalDocument(
        record,
        goalProgressRecordSchema,
      ),
    );

    for (const write of immutableWrites) {
      transaction.set(
        write.reference,
        serializeGoalData(write.data),
      );
    }

    return {
      goal: updatedGoal,
      record,
      revision,
    };
  });
}

/* =========================================================
   Public operations
========================================================= */

export function recordGoalProgress(
  uid: string,
  goalId: string,
  parameters: GoalProgressWriteParameters,
) {
  return persistGoalProgress(
    uid, goalId, "create", parameters,
  );
}

export function correctGoalProgress(
  uid: string,
  goalId: string,
  parameters: GoalProgressWriteParameters,
) {
  return persistGoalProgress(
    uid, goalId, "correct", parameters,
  );
}

export function voidGoalProgress(
  uid: string,
  goalId: string,
  parameters: GoalProgressWriteParameters,
) {
  return persistGoalProgress(
    uid, goalId, "void", parameters,
  );
}

export function restoreGoalProgress(
  uid: string,
  goalId: string,
  parameters: GoalProgressWriteParameters,
) {
  return persistGoalProgress(
    uid, goalId, "restore", parameters,
  );
}
