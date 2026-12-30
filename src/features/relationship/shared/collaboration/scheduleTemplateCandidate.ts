import {
  scheduleActivitySchema,
  scheduleTemplateSchema,
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import type {
  ScheduleActivity,
  ScheduleTemplate,
} from "@/types/schedule";

import {
  normalizeActivityOrder,
  normalizeActivityTiming,
} from "@/features/schedule/utils/activities";

import {
  RelationshipDomainError,
} from "../relationshipError";

import {
  collaborativeTemplateUpdateSchema,
  collaborativeTemplateActivityAddSchema,
  collaborativeTemplateActivityUpdateSchema,
  collaborativeTemplateActivityRemoveSchema,
  collaborativeTemplateActivityReorderSchema,
  type ScheduleTemplateOperation,
} from "./scheduleTemplate";

interface CandidateOptions {
  occurredAt: string;
  newActivityId: string;
  hasDependencies: boolean;
}

export interface ScheduleTemplateCandidate {
  changed: boolean;
  template: ScheduleTemplate;
  changedFields: string[];
}

function conflict(message: string): never {
  throw new RelationshipDomainError(
    "CONFLICT",
    message,
  );
}

function findActivity(
  template: ScheduleTemplate,
  activityId: string,
): ScheduleActivity {
  const activity = template.activities.find(
    (item) => item.id === activityId,
  );

  if (!activity) {
    return conflict("The requested activity is unavailable.");
  }

  return activity;
}

function assertEditableActivity(
  activity: ScheduleActivity,
): void {
  if (activity.link || activity.reminder) {
    conflict(
      "Linked activities and activities with reminders require owner-managed editing.",
    );
  }
}

export function buildScheduleTemplateCandidate(
  existing: ScheduleTemplate,
  operation: ScheduleTemplateOperation,
  payload: unknown,
  options: CandidateOptions,
): ScheduleTemplateCandidate {
  if (existing.archived) {
    conflict("Archived templates cannot be edited.");
  }

  let candidate = existing;
  let changedFields: string[] = [];
  let expectedVersion: number;

  switch (operation) {
    case "template.update": {
      const input =
        collaborativeTemplateUpdateSchema.parse(payload);

      expectedVersion = input.expectedVersion;

      candidate = {
        ...existing,
        ...input.changes,
      };

      changedFields = Object.keys(input.changes);

      break;
    }

    case "activity.add": {
      const input =
        collaborativeTemplateActivityAddSchema.parse(payload);

      expectedVersion = input.expectedVersion;

      const id = scheduleEntityIdSchema.parse(
        options.newActivityId,
      );

      if (
        existing.activities.some(
          (activity) => activity.id === id,
        )
      ) {
        conflict("The activity identifier is already in use.");
      }

      const activity = scheduleActivitySchema.parse({
        ...input.activity,
        timing: normalizeActivityTiming(
          input.activity.timing,
        ),
        id,
        sortOrder: existing.activities.length,
        createdAt: options.occurredAt,
        updatedAt: options.occurredAt,
      });

      candidate = {
        ...existing,
        activities: normalizeActivityOrder([
          ...existing.activities,
          activity,
        ]),
      };

      changedFields = ["activities"];

      break;
    }

    case "activity.update": {
      const input =
        collaborativeTemplateActivityUpdateSchema.parse(
          payload,
        );

      expectedVersion = input.expectedVersion;

      const activity = findActivity(
        existing,
        input.activityId,
      );

      assertEditableActivity(activity);

      const updated = scheduleActivitySchema.parse({
        ...activity,
        ...input.changes,
        timing: input.changes.timing
          ? normalizeActivityTiming(input.changes.timing)
          : activity.timing,
      });

      const changed = !areScheduleEditValuesEqual(
        activity,
        updated,
      );

      candidate = {
        ...existing,
        activities: existing.activities.map((item) =>
          item.id === input.activityId && changed
            ? {
                ...updated,
                updatedAt: options.occurredAt,
              }
            : item,
        ),
      };

      changedFields = ["activities"];

      break;
    }

    case "activity.remove": {
      const input =
        collaborativeTemplateActivityRemoveSchema.parse(
          payload,
        );

      expectedVersion = input.expectedVersion;

      const activity = findActivity(
        existing,
        input.activityId,
      );

      assertEditableActivity(activity);

      if (activity.notes?.trim()) {
        conflict(
          "Activities containing private notes require owner-managed removal.",
        );
      }

      candidate = {
        ...existing,
        activities: normalizeActivityOrder(
          existing.activities.filter(
            (item) => item.id !== input.activityId,
          ),
        ),
      };

      changedFields = ["activities"];

      break;
    }

    case "activity.reorder": {
      const input =
        collaborativeTemplateActivityReorderSchema.parse(
          payload,
        );

      expectedVersion = input.expectedVersion;

      if (
        input.activityIds.length !==
        existing.activities.length
      ) {
        conflict("The activity order is incomplete.");
      }

      candidate = {
        ...existing,
        activities: normalizeActivityOrder(
          input.activityIds.map((id) =>
            findActivity(existing, id),
          ),
        ),
      };

      changedFields = ["activities"];

      break;
    }

    default: {
      const exhaustive: never = operation;
      throw new Error(
        `Unsupported template operation: ${exhaustive}`,
      );
    }
  }

  if (existing.version !== expectedVersion) {
    conflict(
      "The template has changed. Refresh before editing.",
    );
  }

  const validated =
    scheduleTemplateSchema.parse(candidate);

  if (
    areScheduleEditValuesEqual(
      existing,
      validated,
    )
  ) {
    return {
      changed: false,
      template: existing,
      changedFields: [],
    };
  }

  const structuralChange =
    !areScheduleEditValuesEqual(
      existing.activities,
      validated.activities,
    );

  if (structuralChange && options.hasDependencies) {
    conflict(
      "Templates used by active schedules require owner-managed structural editing.",
    );
  }

  if (existing.version >= Number.MAX_SAFE_INTEGER) {
    conflict("The template version limit has been reached.");
  }

  return {
    changed: true,

    template: scheduleTemplateSchema.parse({
      ...validated,
      id: existing.id,
      userId: existing.userId,
      createdAt: existing.createdAt,
      updatedAt: options.occurredAt,
      version: existing.version + 1,
    }),

    changedFields,
  };
}
