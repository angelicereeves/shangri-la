import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  dailyScheduleRecordSchema,
  scheduleOverrideSchema,
} from "@/lib/validation/schedule";

import {
  scheduleRecordWithoutApproval,
} from "@/lib/validation/scheduleLibraryWrites";

import {
  getScheduleEditingPolicy,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import {
  buildCollaborativeTimingCandidate,
} from "../../../shared/collaboration/scheduleTimingCandidate";

import {
  collaborativeScheduleTimingSchema,
  SCHEDULE_TIMING_CAPABILITY,
  SCHEDULE_TIMING_OPERATION,
} from "../../../shared/collaboration/scheduleTiming";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import {
  readOwnedResourceData,
} from "../../resources/adapters/adapterUtilities";

import {
  assertCollaborativeScheduleLibraryTransition,
} from "../schedule/scheduleLibrarySafeguards";

import {
  prepareScheduleRevisionIncrement,
} from "../schedule/scheduleRevision";

import {
  readScheduleOwnerCalendarContext,
} from "../schedule/scheduleOwnerDate";

import type {
  ScheduleActivityOverride,
  ScheduleOverride,
  ResolvedScheduleActivity,
} from "@/types/schedule";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

function invalidSchedule(message: string): never {
  throw new RelationshipDomainError("CONFLICT", message);
}

function createOverrideCandidate(
  recordActivity: ResolvedScheduleActivity,
  existingOverride: ScheduleOverride | null,
  timing: ResolvedScheduleActivity["timing"],
  dateKey: string,
  ownerUserId: string,
  occurredAt: string,
): ScheduleOverride {
  const override = existingOverride
    ? structuredClone(existingOverride)
    : {
        id: dateKey,
        userId: ownerUserId,
        dateKey,
        mode: "modify" as const,
        activityOverrides: [],
        addedActivities: [],
        createdAt: occurredAt,
        updatedAt: occurredAt,
      };

  if (override.mode !== "modify") {
    invalidSchedule(
      "Timing edits are not supported for this Schedule override mode.",
    );
  }

  const sourceActivityId = recordActivity.sourceActivityId;

  if (sourceActivityId) {
    const existing = override.activityOverrides.find(
      (item) => item.activityId === sourceActivityId,
    );

    if (existing?.action === "remove") {
      invalidSchedule(
        "The requested activity is removed by the current Schedule override.",
      );
    }

    const nextActivityOverride: ScheduleActivityOverride = {
      activityId: sourceActivityId,
      action: "update",
      changes: {
        ...(existing?.changes ?? {}),
        timing,
      },
    };

    override.activityOverrides = existing
      ? override.activityOverrides.map((item) =>
          item.activityId === sourceActivityId
            ? nextActivityOverride
            : item,
        )
      : [...override.activityOverrides, nextActivityOverride];
  } else {
    const addedIndex = override.addedActivities.findIndex(
      (item) => item.id === recordActivity.id,
    );

    if (addedIndex < 0) {
      invalidSchedule(
        "The requested activity is unavailable in the current Schedule override.",
      );
    }

    override.addedActivities[addedIndex] = {
      ...override.addedActivities[addedIndex],
      timing,
      updatedAt: occurredAt,
    };
  }

  return scheduleOverrideSchema.parse({
    ...override,
    updatedAt: occurredAt,
  });
}

export const scheduleTimingMutationAdapter:
  CollaborativeMutationAdapter = {
    definition: {
      module: "schedule",
      resourceType: "daily-record",
      operation: SCHEDULE_TIMING_OPERATION,
      requiredCapability: SCHEDULE_TIMING_CAPABILITY,
    },

    validatePayload(payload) {
      return collaborativeScheduleTimingSchema.parse(payload);
    },

    async prepareMutation(transaction, context, payload) {
      const input =
        collaborativeScheduleTimingSchema.parse(payload);

      if (
        context.resource.module !== "schedule" ||
        context.resource.resourceType !== "daily-record" ||
        context.resource.ownerUserId !== context.ownerUserId ||
        context.operation !== SCHEDULE_TIMING_OPERATION ||
        context.capability !== SCHEDULE_TIMING_CAPABILITY
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid collaborative Schedule timing context.",
        );
      }

      const owner = getFirebaseAdminFirestore()
        .collection(COLLECTIONS.USERS)
        .doc(context.ownerUserId);

      const reference = owner
        .collection(COLLECTIONS.DAILY_RECORDS)
        .doc(context.resource.resourceId);

      const overrideReference = owner
        .collection(COLLECTIONS.SCHEDULE_OVERRIDES)
        .doc(context.resource.resourceId);

      const [snapshot, overrideSnapshot] = await Promise.all([
        transaction.get(reference),
        transaction.get(overrideReference),
      ]);

      const data = readOwnedResourceData(
        snapshot,
        context.ownerUserId,
      );

      if (data === null) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
          "The daily schedule is unavailable.",
        );
      }

      const parsed = dailyScheduleRecordSchema.safeParse(
        scheduleRecordWithoutApproval(data),
      );

      if (
        !parsed.success ||
        parsed.data.dateKey !== reference.id ||
        parsed.data.id !== reference.id ||
        parsed.data.userId !== context.ownerUserId
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid daily schedule record.",
        );
      }

      const record = parsed.data;
      const calendar = await readScheduleOwnerCalendarContext(
        transaction,
        context.ownerUserId,
        context.occurredAt,
      );

      if (
        calendar.dateKey !== record.dateKey ||
        calendar.dateKey !== reference.id ||
        record.timezone !== calendar.timezone
      ) {
        invalidSchedule(
          "Collaborative timing edits must target the owner's current calendar date.",
        );
      }

      const policy = getScheduleEditingPolicy({
        dateKey: record.dateKey,
        timezone: calendar.timezone,
        record,
        now: new Date(context.occurredAt),
      });

      if (!policy.scopes["this-day"].allowed) {
        invalidSchedule(
          policy.scopes["this-day"].reason ??
            "The daily Schedule cannot be edited.",
        );
      }

      let existingOverride: ScheduleOverride | null = null;

      if (overrideSnapshot.exists) {
        const overrideData = readOwnedResourceData(
          overrideSnapshot,
          context.ownerUserId,
        );

        if (overrideData === null) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
            "Invalid Schedule override ownership.",
          );
        }

        const parsedOverride = scheduleOverrideSchema.safeParse(
          scheduleRecordWithoutApproval(overrideData),
        );

        if (
          !parsedOverride.success ||
          parsedOverride.data.id !== reference.id ||
          parsedOverride.data.dateKey !== reference.id ||
          parsedOverride.data.userId !== context.ownerUserId
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
            "Invalid Schedule override.",
          );
        }

        existingOverride = parsedOverride.data;
      }

      const existing = record.activities.filter(
        (item) => item.activity.occurrenceId === input.occurrenceId,
      );

      if (existing.length !== 1) {
        invalidSchedule("The requested activity is unavailable.");
      }

      const candidate = buildCollaborativeTimingCandidate(
        existing[0],
        input,
        context.occurredAt,
      );

      if (!candidate.changed) {
        return {
          outcome: { changed: false, change: null },
          apply() {},
        };
      }

      const nextRecord = dailyScheduleRecordSchema.parse({
        ...record,
        updatedAt: context.occurredAt,
        activities: record.activities.map((item) =>
          item.activity.occurrenceId === input.occurrenceId
            ? candidate.activity
            : item,
        ),
      });

      const nextOverride = createOverrideCandidate(
        existing[0].activity,
        existingOverride,
        candidate.activity.activity.timing,
        record.dateKey,
        context.ownerUserId,
        context.occurredAt,
      );

      assertCollaborativeScheduleLibraryTransition(
        "dailyRecords",
        record.id,
        record,
        nextRecord,
      );

      assertCollaborativeScheduleLibraryTransition(
        "scheduleOverrides",
        nextOverride.id,
        existingOverride ?? {
          activityOverrides: [],
          addedActivities: [],
          customActivities: [],
        },
        nextOverride,
      );

      const serializedActivities = JSON.stringify(
        nextRecord.activities,
      );
      const serializedOverride = JSON.stringify(nextOverride);

      if (
        Buffer.byteLength(serializedActivities, "utf8") > 500 * 1024 ||
        Buffer.byteLength(serializedOverride, "utf8") > 500 * 1024
      ) {
        invalidSchedule("The Schedule is too large to modify.");
      }

      const revision = await prepareScheduleRevisionIncrement(
        transaction,
        context.ownerUserId,
      );

      const activities = JSON.parse(
        serializedActivities,
      ) as typeof nextRecord.activities;
      const override = JSON.parse(
        serializedOverride,
      ) as typeof nextOverride;

      return {
        outcome: {
          changed: true,
          change: {
            actionLabel: "Updated Schedule activity timing",
            resourceTitle: `Schedule — ${record.dateKey}`,
            changedFields: [
              "activities.activity.timing",
              "scheduleOverrides.activityOverrides",
            ],
          },
        },

        apply(writeTransaction) {
          writeTransaction.update(reference, {
            activities,
            updatedAt: FieldValue.serverTimestamp(),
          });

          if (existingOverride) {
            writeTransaction.update(overrideReference, {
              activityOverrides: override.activityOverrides,
              addedActivities: override.addedActivities,
              updatedAt: FieldValue.serverTimestamp(),
            });
          } else {
            writeTransaction.create(overrideReference, {
              ...override,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          revision.apply(writeTransaction);
        },
      };
    },
  };
