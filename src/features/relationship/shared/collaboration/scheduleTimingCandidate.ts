import {
  dailyActivityRecordSchema,
  scheduleTimestampSchema,
} from "@/lib/validation/schedule";

import type {
  DailyScheduleRecord,
} from "@/types/schedule";

import {
  RelationshipDomainError,
} from "../relationshipError";

import {
  collaborativeScheduleTimingSchema,
  getTimingStateFingerprint,
  normalizeCollaborativeTiming,
} from "./scheduleTiming";

type DailyActivity =
  DailyScheduleRecord["activities"][number];

export interface CollaborativeTimingCandidate {
  changed: boolean;
  activity: DailyActivity;
}

export function buildCollaborativeTimingCandidate(
  existing: DailyActivity,
  payload: unknown,
  occurredAt: string,
): CollaborativeTimingCandidate {
  const input =
    collaborativeScheduleTimingSchema.parse(payload);

  const timestamp =
    scheduleTimestampSchema.parse(occurredAt);

  if (
    existing.activity.occurrenceId !==
    input.occurrenceId
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "The requested activity is unavailable.",
    );
  }

  if (
    existing.activity.link ||
    existing.progress.linkedRecordId ||
    existing.activity.reminder
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "Protected activities require owner-managed updates.",
    );
  }

  const currentFingerprint =
    getTimingStateFingerprint(
      existing.activity.timing,
    );

  if (
    currentFingerprint !==
    input.expectedTimingFingerprint
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "The activity timing has changed. Refresh before continuing.",
    );
  }

  const timing =
    normalizeCollaborativeTiming(input.timing);

  if (
    getTimingStateFingerprint(timing) ===
    currentFingerprint
  ) {
    return {
      changed: false,
      activity: existing,
    };
  }

  const activity = dailyActivityRecordSchema.parse({
    ...existing,

    activity: {
      ...existing.activity,
      timing,
      updatedAt: timestamp,
    },
  });

  return {
    changed: true,
    activity,
  };
}
