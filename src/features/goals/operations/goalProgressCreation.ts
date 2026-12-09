import { z } from "zod";

import {
  goalEntityIdSchema,
  goalTimestampSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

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
  goalProgressOperationSchema,
} from "@/lib/validation/goalProgressOperation";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

const creationInputSchema = z.strictObject({
  operationId: goalEntityIdSchema,
  effectiveDateKey: goalDateKeySchema,
  operation: goalProgressOperationSchema,
});

const creationMetadataSchema = z.strictObject({
  recordId: goalEntityIdSchema,
  revisionId: goalEntityIdSchema,
  timestamp: goalTimestampSchema,
  sequence: goalVersionSchema,
  expectedVersion: goalVersionSchema,
  notesId: goalEntityIdSchema.optional(),
});

export interface GoalProgressCreationInput {
  readonly goal: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
}

export function createGoalProgressRecord(
  request: Readonly<GoalProgressCreationInput>,
) {
  const parsedGoal =
    goalDocumentSchema.safeParse(request.goal);

  const parsedInput =
    creationInputSchema.safeParse(request.input);

  const parsedMetadata =
    creationMetadataSchema.safeParse(request.metadata);

  if (
    !parsedGoal.success ||
    !parsedInput.success ||
    !parsedMetadata.success
  ) {
    return {
      status: "error" as const,
      errorCode: "invalid_creation_input",
    };
  }

  const goal = parsedGoal.data;
  const input = parsedInput.data;
  const metadata = parsedMetadata.data;

  if (goal.version !== metadata.expectedVersion) {
    return {
      status: "error" as const,
      errorCode: "version_conflict",
    };
  }

  if (goal.archivedAt !== undefined) {
    return {
      status: "error" as const,
      errorCode: "goal_archived",
    };
  }

  if (goal.status !== "active") {
    return {
      status: "error" as const,
      errorCode: "goal_not_active",
    };
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) <
      Date.parse(goal.updatedAt)
  ) {
    return {
      status: "error" as const,
      errorCode: "timestamp_conflict",
    };
  }

  const record = goalProgressRecordSchema.safeParse({
    id: metadata.recordId,

    userId: goal.userId,
    goalId: goal.id,

    operationId: input.operationId,
    sequence: metadata.sequence,
    version: 1,

    measurementRevision: goal.measurementRevision,

    effectiveDateKey: input.effectiveDateKey,

    recordedAt: metadata.timestamp,
    createdAt: metadata.timestamp,
    updatedAt: metadata.timestamp,

    operation: input.operation,

    status: "effective",
    currentRevision: 1,

    ...(metadata.notesId !== undefined
      ? { notesId: metadata.notesId }
      : {}),
  });

  if (!record.success) {
    return {
      status: "error" as const,
      errorCode: "invalid_progress_record",
    };
  }

  const revision =
    goalProgressRecordRevisionSchema.safeParse({
      id: metadata.revisionId,

      userId: goal.userId,
      goalId: goal.id,
      recordId: metadata.recordId,

      operationId: input.operationId,

      revision: 1,
      revisionType: "original",

      measurementRevision: goal.measurementRevision,

      effectiveDateKey: input.effectiveDateKey,

      operation: input.operation,
      status: "effective",

      createdAt: metadata.timestamp,

      ...(metadata.notesId !== undefined
        ? { notesId: metadata.notesId }
        : {}),
    });

  if (!revision.success) {
    return {
      status: "error" as const,
      errorCode: "invalid_progress_revision",
    };
  }

  return {
    status: "success" as const,

    record: record.data,
    revision: revision.data,

    previousHistoryVersion: goal.historyVersion,
    historyVersion: goal.historyVersion + 1,
  };
}
