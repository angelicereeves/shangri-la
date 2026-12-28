import "server-only";

import { isDeepStrictEqual } from "node:util";

import {
  scheduleRecordWithoutApproval,
} from "@/lib/validation/scheduleLibraryWrites";

import { FieldValue } from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  dailyScheduleRecordSchema,
} from "@/lib/validation/schedule";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import {
  applyCollaborativeScheduleProgress,
  collaborativeScheduleProgressSchema,
  SCHEDULE_PROGRESS_OPERATION,
  SCHEDULE_PROGRESS_CAPABILITY,
} from "../../../shared/collaboration/scheduleProgress";

import {
  readOwnedResourceData,
} from "../../resources/adapters/adapterUtilities";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

export const scheduleProgressMutationAdapter:
  CollaborativeMutationAdapter = {
    definition: {
      module: "schedule",
      resourceType: "daily-record",
      operation: SCHEDULE_PROGRESS_OPERATION,
      requiredCapability: SCHEDULE_PROGRESS_CAPABILITY,
    },

    validatePayload(payload) {
      return collaborativeScheduleProgressSchema.parse(payload);
    },

    async prepareMutation(transaction, context, payload) {
      const input =
        collaborativeScheduleProgressSchema.parse(payload);

      if (
        context.resource.module !== "schedule" ||
        context.resource.resourceType !== "daily-record" ||
        context.resource.ownerUserId !== context.ownerUserId ||
        context.operation !== SCHEDULE_PROGRESS_OPERATION ||
        context.capability !== SCHEDULE_PROGRESS_CAPABILITY
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid collaborative Schedule context.",
        );
      }

      const reference = getFirebaseAdminFirestore()
        .collection(COLLECTIONS.USERS)
        .doc(context.ownerUserId)
        .collection(COLLECTIONS.DAILY_RECORDS)
        .doc(context.resource.resourceId);

      const snapshot = await transaction.get(reference);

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

      const parsed =
        dailyScheduleRecordSchema.safeParse(
          scheduleRecordWithoutApproval(data),
        );

      if (
        !parsed.success ||
        parsed.data.dateKey !== reference.id
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid daily schedule record.",
        );
      }

      const record = parsed.data;

      if (record.finalizedAt) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "A finalized daily schedule cannot be modified.",
        );
      }

      const matchingActivities = record.activities.filter(
        (item) =>
          item.activity.occurrenceId === input.occurrenceId,
      );

      if (matchingActivities.length !== 1) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The requested activity is unavailable.",
        );
      }

      const existing = matchingActivities[0];

      if (
        existing.activity.link ||
        existing.progress.linkedRecordId
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "Linked activities require owner-managed updates.",
        );
      }

      const progress = applyCollaborativeScheduleProgress(
        existing.progress,
        input,
        context.occurredAt,
      );

      if (isDeepStrictEqual(existing.progress, progress)) {
        return {
          outcome: {
            changed: false,
            change: null,
          },
          apply() {},
        };
      }

      const candidate = dailyScheduleRecordSchema.parse({
        ...record,
        updatedAt: context.occurredAt,
        activities: record.activities.map((item) =>
          item.activity.occurrenceId === input.occurrenceId
            ? { ...item, progress }
            : item,
        ),
      });

      const serialized = JSON.stringify(candidate);

      if (Buffer.byteLength(serialized, "utf8") > 500 * 1024) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The daily schedule is too large to modify.",
        );
      }

      const activities = JSON.parse(
        JSON.stringify(candidate.activities),
      ) as typeof candidate.activities;

      return {
        outcome: {
          changed: true,
          change: {
            actionLabel: "Updated activity progress",
            resourceTitle: `Schedule — ${record.dateKey}`,
            changedFields: ["activities.progress"],
          },
        },

        apply(writeTransaction) {
          writeTransaction.update(reference, {
            activities,
            updatedAt: FieldValue.serverTimestamp(),
          });
        },
      };
    },
  };
