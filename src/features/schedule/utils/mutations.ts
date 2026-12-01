import { generateId } from "@/lib/utils/id";

import {
  normalizeScheduleError,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleMutation,
  ScheduleMutationMap,
} from "@/types/scheduleState";

import type {
  ScheduleMutationMetadata,
  ActiveScheduleMutationRegistry,
} from "@/types/scheduleMutation";

/* =========================================================
   Conflict error
========================================================= */

export class ScheduleMutationConflictError
  extends Error {
  readonly code = "mutation-conflict";

  constructor(
    message =
      "Another schedule operation is already in progress. Please wait a moment."
  ) {
    super(message);

    this.name =
      "ScheduleMutationConflictError";
  }
}

/* =========================================================
   Session error
========================================================= */

export class ScheduleMutationSessionError
  extends Error {
  readonly code = "session-changed";

  constructor() {
    super(
      "Your session changed before the schedule operation finished."
    );

    this.name =
      "ScheduleMutationSessionError";
  }
}

/* =========================================================
   Conflict key helpers
========================================================= */

export function getTemplateConflictKey(
  templateId: EntityId
): string {
  return `template:${templateId}`;
}

export function getAssignmentConflictKey(
  assignmentId: EntityId
): string {
  return `assignment:${assignmentId}`;
}

export function getDayConflictKey(
  dateKey: DateKey
): string {
  return `day:${dateKey}`;
}

/* =========================================================
   Normalize conflict keys
========================================================= */

export function normalizeConflictKeys(
  keys: readonly string[] = []
): string[] {
  return [
    ...new Set(
      keys
        .map((key) => key.trim())
        .filter(Boolean)
    ),
  ].sort();
}

/* =========================================================
   Create pending mutation
========================================================= */

export function createPendingScheduleMutation(
  metadata: ScheduleMutationMetadata
): ScheduleMutation {
  return {
    id: generateId(),

    type: metadata.type,

    status: "pending",

    entityId: metadata.entityId,

    dateKey: metadata.dateKey,

    occurrenceId: metadata.occurrenceId,

    startedAt:
      new Date().toISOString(),
  };
}

/* =========================================================
   Mark mutation successful
========================================================= */

export function completeScheduleMutation(
  mutation: ScheduleMutation
): ScheduleMutation {
  return {
    ...mutation,

    status: "success",

    finishedAt:
      new Date().toISOString(),

    error: undefined,
  };
}

/* =========================================================
   Mark mutation failed
========================================================= */

export function failScheduleMutation(
  mutation: ScheduleMutation,
  error: unknown
): ScheduleMutation {
  return {
    ...mutation,

    status: "error",

    finishedAt:
      new Date().toISOString(),

    error:
      normalizeScheduleError(error),
  };
}

/* =========================================================
   Find conflicting mutations
========================================================= */

export function findConflictingMutation(
  registry: ActiveScheduleMutationRegistry,
  conflictKeys: readonly string[]
): string | null {
  const requestedKeys = new Set(
    normalizeConflictKeys(conflictKeys)
  );

  if (requestedKeys.size === 0) {
    return null;
  }

  for (const mutation of registry.values()) {
    const hasConflict =
      mutation.conflictKeys.some(
        (key) => requestedKeys.has(key)
      );

    if (hasConflict) {
      return mutation.id;
    }
  }

  return null;
}

/* =========================================================
   Register active mutation
========================================================= */

export function registerActiveMutation(
  registry: ActiveScheduleMutationRegistry,
  mutationId: string,
  conflictKeys: readonly string[]
): void {
  const normalizedKeys =
    normalizeConflictKeys(conflictKeys);

  const conflict =
    findConflictingMutation(
      registry,
      normalizedKeys
    );

  if (conflict) {
    throw new ScheduleMutationConflictError();
  }

  registry.set(mutationId, {
    id: mutationId,

    conflictKeys: normalizedKeys,
  });
}

/* =========================================================
   Release active mutation
========================================================= */

export function releaseActiveMutation(
  registry: ActiveScheduleMutationRegistry,
  mutationId: string
): void {
  registry.delete(mutationId);
}

/* =========================================================
   Remove expired mutation history
========================================================= */

export function removeExpiredMutations(
  mutations: ScheduleMutationMap,
  successfulRetentionMs: number,
  failedRetentionMs: number,
  now = Date.now()
): ScheduleMutationMap {
  return Object.fromEntries(
    Object.entries(mutations).filter(
      ([, mutation]) => {
        if (mutation.status === "pending") {
          return true;
        }

        const finishedAt = Date.parse(
          mutation.finishedAt ??
          mutation.startedAt
        );

        if (!Number.isFinite(finishedAt)) {
          return false;
        }

        const retention =
          mutation.status === "success"
            ? successfulRetentionMs
            : failedRetentionMs;

        return now - finishedAt < retention;
      }
    )
  );
}