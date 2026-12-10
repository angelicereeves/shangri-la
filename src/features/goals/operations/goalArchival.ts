import { z } from "zod";

import type {
  GoalArchivedEvent,
  GoalRestoredEvent,
  GoalHistoryEventBase,
} from "@/types/goalHistory";

import {
  goalUserIdSchema,
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalVersionSchema,
  goalTimestampSchema,
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

export const goalArchivalInputSchema = z.strictObject({
  operation: z.enum(["archive", "restore"]),
});

const goalArchivalMetadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  operationId: goalOperationIdSchema,
  historyEventId: goalEntityIdSchema,

  expectedVersion: goalVersionSchema,
  eventSequence: goalVersionSchema,

  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,

  reasonId: goalEntityIdSchema.optional(),
});

export interface GoalArchivalInput {
  readonly goal: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
}

export type GoalArchivalErrorCode =
  | "invalid_archival_request"
  | "invalid_existing_goal"
  | "invalid_archival_input"
  | "invalid_archival_metadata"
  | "ownership_mismatch"
  | "goal_identity_mismatch"
  | "version_conflict"
  | "timestamp_conflict"
  | "already_archived"
  | "not_archived"
  | "invalid_updated_goal";

export interface FailedGoalArchival {
  status: "error";
  errorCode: GoalArchivalErrorCode;
}

export interface SuccessfulGoalArchival {
  status: "success";

  goal: z.infer<typeof goalDocumentSchema>;

  historyEvent:
    | GoalArchivedEvent
    | GoalRestoredEvent;
}

export type GoalArchivalResult =
  | SuccessfulGoalArchival
  | FailedGoalArchival;

function archivalError(
  errorCode: GoalArchivalErrorCode,
): FailedGoalArchival {
  return {
    status: "error",
    errorCode,
  };
}

export function changeGoalArchival(
  request: Readonly<GoalArchivalInput>,
): GoalArchivalResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return archivalError("invalid_archival_request");
  }

  const goalResult =
    goalDocumentSchema.safeParse(request.goal);

  if (!goalResult.success) {
    return archivalError("invalid_existing_goal");
  }

  const inputResult =
    goalArchivalInputSchema.safeParse(request.input);

  if (!inputResult.success) {
    return archivalError("invalid_archival_input");
  }

  const metadataResult =
    goalArchivalMetadataSchema.safeParse(request.metadata);

  if (!metadataResult.success) {
    return archivalError("invalid_archival_metadata");
  }

  const existing = goalResult.data;
  const input = inputResult.data;
  const metadata = metadataResult.data;

  if (existing.userId !== metadata.userId) {
    return archivalError("ownership_mismatch");
  }

  if (existing.id !== metadata.goalId) {
    return archivalError("goal_identity_mismatch");
  }

  if (existing.version !== metadata.expectedVersion) {
    return archivalError("version_conflict");
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) <
      Date.parse(existing.updatedAt)
  ) {
    return archivalError("timestamp_conflict");
  }

  const isArchived =
    existing.archivedAt !== undefined;

  if (input.operation === "archive" && isArchived) {
    return archivalError("already_archived");
  }

  if (input.operation === "restore" && !isArchived) {
    return archivalError("not_archived");
  }

  const candidate = structuredClone(existing);

  if (input.operation === "archive") {
    candidate.archivedAt = metadata.timestamp;
  } else {
    delete candidate.archivedAt;
  }

  candidate.version += 1;
  candidate.updatedAt = metadata.timestamp;

  const updatedResult =
    goalDocumentSchema.safeParse(candidate);

  if (!updatedResult.success) {
    return archivalError("invalid_updated_goal");
  }

  const eventBase: GoalHistoryEventBase = {
    id: metadata.historyEventId,

    userId: candidate.userId,
    goalId: candidate.id,
    operationId: metadata.operationId,

    sequence: metadata.eventSequence,

    effectiveDateKey: metadata.effectiveDateKey,
    recordedAt: metadata.timestamp,

    configurationRevision:
      candidate.configurationRevision,

    measurementRevision:
      candidate.measurementRevision,

    planningRevision:
      candidate.planningRevision,

    structuralVersion:
      candidate.structuralVersion,

    historyVersion:
      candidate.historyVersion,

    ...(metadata.reasonId !== undefined
      ? { reasonId: metadata.reasonId }
      : {}),
  };

  const historyEvent:
    | GoalArchivedEvent
    | GoalRestoredEvent =
    input.operation === "archive"
      ? {
          ...eventBase,

          type: "goal_archived",
          category: "archival",

          preservedStatus: candidate.status,
        }
      : {
          ...eventBase,

          type: "goal_restored",
          category: "archival",

          restoredStatus: candidate.status,
        };

  return {
    status: "success",
    goal: updatedResult.data,
    historyEvent,
  };
}
