import {
  scheduleAssignmentSchema,
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import type {
  ScheduleAssignment,
} from "@/types/schedule";

import {
  RelationshipDomainError,
} from "../relationshipError";

import {
  collaborativeAssignmentUpdateSchema,
  collaborativeRecurrenceUpdateSchema,
  type ScheduleAssignmentOperation,
} from "./scheduleAssignment";

import {
  getAssignmentStateFingerprint,
  projectCollaborativeAssignmentState,
} from "./scheduleAssignmentState";

export interface ScheduleAssignmentCandidateOptions {
  occurredAt: string;
  referenceDate: string;
}

export interface ScheduleAssignmentCandidate {
  changed: boolean;
  assignment: ScheduleAssignment;
  changedFields: string[];
}

function conflict(message: string): never {
  throw new RelationshipDomainError(
    "CONFLICT",
    message,
  );
}

export function buildScheduleAssignmentCandidate(
  existing: ScheduleAssignment,
  operation: ScheduleAssignmentOperation,
  payload: unknown,
  options: ScheduleAssignmentCandidateOptions,
): ScheduleAssignmentCandidate {
  const referenceDate =
    scheduleDateKeySchema.parse(
      options.referenceDate,
    );

  if (!existing.enabled) {
    conflict(
      "Disabled assignments require owner-managed editing.",
    );
  }

  if (
    existing.recurrence.endDate &&
    existing.recurrence.endDate < referenceDate
  ) {
    conflict(
      "Historical assignments cannot be edited collaboratively.",
    );
  }

  let candidate = existing;
  let expectedUpdatedAt: string;
  let expectedStateFingerprint: string;
  let changedFields: string[];

  switch (operation) {
    case "assignment.update": {
      const input =
        collaborativeAssignmentUpdateSchema.parse(
          payload,
        );

      expectedUpdatedAt =
        input.expectedUpdatedAt;

      expectedStateFingerprint =
        input.expectedStateFingerprint;

      candidate = {
        ...existing,
        ...input.changes,
      };

      changedFields =
        Object.keys(input.changes);

      break;
    }

    case "recurrence.update": {
      const input =
        collaborativeRecurrenceUpdateSchema.parse(
          payload,
        );

      expectedUpdatedAt =
        input.expectedUpdatedAt;

      expectedStateFingerprint =
        input.expectedStateFingerprint;

      candidate = {
        ...existing,
        recurrence: input.recurrence,
      };

      changedFields = ["recurrence"];

      break;
    }

    default: {
      const exhaustive: never = operation;

      throw new Error(
        `Unsupported assignment operation: ${exhaustive}`,
      );
    }
  }

  if (
    existing.updatedAt !== expectedUpdatedAt ||
    getAssignmentStateFingerprint(existing) !==
      expectedStateFingerprint
  ) {
    conflict(
      "The assignment has changed. Refresh before editing.",
    );
  }

  const validated =
    scheduleAssignmentSchema.parse(candidate);

  if (
    areScheduleEditValuesEqual(
      projectCollaborativeAssignmentState(existing),
      projectCollaborativeAssignmentState(validated),
    )
  ) {
    return {
      changed: false,
      assignment: existing,
      changedFields: [],
    };
  }

  const affectsScheduleResolution =
    existing.priority !== validated.priority ||
    !areScheduleEditValuesEqual(
      projectCollaborativeAssignmentState(existing)
        .recurrence,
      projectCollaborativeAssignmentState(validated)
        .recurrence,
    );

  if (affectsScheduleResolution) {
    if (
      existing.recurrence.startDate <=
      referenceDate
    ) {
      conflict(
        "Current assignments require owner-managed effective-date editing.",
      );
    }

    if (
      validated.recurrence.startDate <=
      referenceDate
    ) {
      conflict(
        "Collaborative assignment changes must remain in the future.",
      );
    }
  }

  return {
    changed: true,

    assignment: scheduleAssignmentSchema.parse({
      ...validated,

      id: existing.id,
      userId: existing.userId,
      templateId: existing.templateId,
      enabled: existing.enabled,

      createdAt: existing.createdAt,
      updatedAt: options.occurredAt,
    }),

    changedFields: changedFields.filter(
      (field) => {
        if (field === "label") {
          return existing.label !== validated.label;
        }

        if (field === "priority") {
          return existing.priority !== validated.priority;
        }

        return field === "recurrence";
      },
    ),
  };
}
