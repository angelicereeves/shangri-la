import { runTransaction } from "firebase/firestore";

import type {
  GoalMeasurementChangedEvent,
} from "@/types/goalHistory";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  calculateGoalMeasurementProgress,
} from "@/features/goals/calculation/goalMeasurementCalculation";

import { db } from "@/lib/firebase/client";

import {
  goalDocument,
  goalChildDocument,
} from "@/lib/firebase/goalReferences";

import {
  serializeGoalDocument,
  serializeGoalData,
} from "@/lib/firebase/goalSerialization";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalConfigurationRevisionSchema,
} from "@/lib/validation/goalConfigurationRevision";

import {
  supportsGoalLinearPacing,
} from "@/lib/validation/goals";

import {
  prepareGoalMeasurementEdit,
} from "@/features/goals/operations/goalMeasurementEditing";

import {
  GoalConflictError,
  GoalOperationError,
  readTransactionGoal,
  assertDocumentsAbsent,
} from "./goalService";

import {
  loadGoalProgressHistory,
} from "./goalHistoryService";

import {
  loadGoalChildren,
} from "./goalChildService";

import {
  rebuildPersistedGoalProjection,
} from "./goalProjectionService";

export interface GoalMeasurementEditingParameters {
  expectedVersion: number;
  configuration: unknown;
  effectiveDateKey: string;
}

export async function updateGoalMeasurement(
  uid: string,
  goalId: string,
  parameters: GoalMeasurementEditingParameters,
) {
  const history =
    await loadGoalProgressHistory(uid, goalId);

  const goal = history.goal;

  if (goal.version !== parameters.expectedVersion) {
    throw new GoalConflictError();
  }

  if (
    goal.status === "completed" ||
    goal.status === "abandoned"
  ) {
    throw new GoalOperationError(
      "terminal_goal_measurement_edit",
    );
  }

  if (
    goal.measurement.type === "numerical" &&
    goal.measurement.mode === "maintain_range"
  ) {
    throw new GoalOperationError(
      "assessment_measurement_edit_not_supported",
    );
  }

  if (goal.archivedAt !== undefined) {
    throw new GoalOperationError("goal_archived");
  }

  const parsedConfiguration =
    goalMeasurementConfigSchema.safeParse(
      parameters.configuration,
    );

  if (!parsedConfiguration.success) {
    throw new GoalOperationError(
      "invalid_measurement_configuration",
    );
  }

  function equalValues(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true;

    if (
      left === null ||
      right === null ||
      typeof left !== "object" ||
      typeof right !== "object" ||
      Array.isArray(left) !== Array.isArray(right)
    ) {
      return false;
    }

    const a = left as Record<string, unknown>;
    const b = right as Record<string, unknown>;

    return (
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every(
        (key) =>
          Object.prototype.hasOwnProperty.call(b, key) &&
          equalValues(a[key], b[key]),
      )
    );
  }

  if (
    equalValues(
      goal.measurement,
      parsedConfiguration.data,
    )
  ) {
    return goal;
  }

  const children =
    await loadGoalChildren(uid, goalId);

  const reference = goalDocument(uid, goalId);

  const measurementReference =
    goalChildDocument(uid, goalId, "measurementRevisions", `revision-${parameters.expectedVersion + 1}`);

  const configurationReference =
    goalChildDocument(uid, goalId, "configurationRevisions", `revision-${parameters.expectedVersion + 1}`);

  const eventReference =
    goalChildDocument(uid, goalId, "historyEvents", `event-${parameters.expectedVersion + 1}`);

  const timestamp = new Date().toISOString();

  const prepared = prepareGoalMeasurementEdit({
    goal,
    configuration: parsedConfiguration.data,

    reconstruction: {
      context: {
        userId: uid,
        goalId,
        measurementRevision:
          goal.measurementRevision,
        historyVersion: goal.historyVersion,
      },

      records: history.records,
      revisions: history.revisions,
      measurementRevisions:
        history.measurementRevisions,
      derivationEvidence:
        history.derivationEvidence,
    },

    metadata: {
      revisionId: measurementReference.id,
      operationId: configurationReference.id,
      timestamp,
      effectiveDateKey:
        parameters.effectiveDateKey,
    },
  });

  if (prepared.status !== "success") {
    throw new GoalOperationError(
      prepared.errorCode,
    );
  }

  if (
    goal.planning.linearPacingEnabled &&
    !supportsGoalLinearPacing(
      prepared.revision.configuration,
    )
  ) {
    throw new GoalOperationError(
      "unsupported_linear_pacing",
    );
  }

  const projected =
    rebuildPersistedGoalProjection({
      goal,
      history,
      records: history.records,
      revisions: history.revisions,
      milestones: children.milestones,
      timestamp,
      measurementRevision: prepared.revision,
    });

  const updated = goalDocumentSchema.parse({
    ...projected,
    configurationRevision:
      goal.configurationRevision + 1,
  });

  const configurationRevision =
    goalConfigurationRevisionSchema.parse({
      id: configurationReference.id,

      userId: uid,
      goalId,

      operationId: configurationReference.id,

      type: "configuration",

      revision: updated.configurationRevision,
      previousRevision:
        goal.configurationRevision,

      effectiveDateKey:
        parameters.effectiveDateKey,

      createdAt: timestamp,

      title: updated.title,
      associations: updated.associations,

      measurementRevision:
        updated.measurementRevision,

      planningRevision:
        updated.planningRevision,

      structuralVersion:
        updated.structuralVersion,
    });

  if (
    goal.measurementProjection.status !== "ready" ||
    updated.measurementProjection.status !== "ready"
  ) {
    throw new GoalOperationError(
      "measurement_projection_not_ready",
    );
  }

  const beforeProgress =
    calculateGoalMeasurementProgress({
      configuration: goal.measurement,
      state: goal.measurementProjection.state,
    });

  const afterProgress =
    calculateGoalMeasurementProgress({
      configuration: updated.measurement,
      state: updated.measurementProjection.state,
    });

  const historyEvent: GoalMeasurementChangedEvent = {
    id: eventReference.id,
    userId: uid,
    goalId,

    operationId: configurationReference.id,

    sequence: updated.version,

    type: "measurement_changed",
    category: "configuration",

    effectiveDateKey: parameters.effectiveDateKey,
    recordedAt: timestamp,

    configurationRevision:
      updated.configurationRevision,

    measurementRevision:
      updated.measurementRevision,

    planningRevision:
      updated.planningRevision,

    structuralVersion:
      updated.structuralVersion,

    historyVersion:
      updated.historyVersion,

    previousMeasurementRevision:
      goal.measurementRevision,

    resultingMeasurementRevision:
      updated.measurementRevision,

    measurementChange: {
      before: {
        measurementRevision: goal.measurementRevision,
        historyVersion: goal.historyVersion,
        state: goal.measurementProjection.state,
        progress: beforeProgress.progress,
      },

      after: {
        measurementRevision: updated.measurementRevision,
        historyVersion: updated.historyVersion,
        state: updated.measurementProjection.state,
        progress: afterProgress.progress,
      },
    },
  };

  return runTransaction(db, async (transaction) => {
    await readTransactionGoal(
      transaction,
      reference,
      uid,
      parameters.expectedVersion,
    );

    await assertDocumentsAbsent(transaction, [
      measurementReference,
      configurationReference,
      eventReference,
    ]);

    transaction.set(
      reference,
      serializeGoalDocument(
        updated,
        goalDocumentSchema,
      ),
    );

    transaction.set(
      measurementReference,
      serializeGoalData(prepared.revision),
    );

    transaction.set(
      configurationReference,
      serializeGoalData(configurationRevision),
    );

    transaction.set(
      eventReference,
      serializeGoalData(historyEvent),
    );

    return updated;
  });
}
