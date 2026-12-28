import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { shiftHabitDate } from "@/features/habits/utils/calendar";
import {
  HABIT_SHARED_HISTORY_DAYS,
} from "../../../shared/collaboration/habitHistoryPolicy";
import { habitDateKeySchema } from "@/lib/validation/habits";
import { getDateKey } from "@/lib/utils/datetime";
import { planHabitRecordSave } from "@/features/habits/utils/records";
import { createHabitRecordId } from "@/lib/utils/habitIdentifiers";
import { RelationshipDomainError } from "../../../shared/relationshipError";
import {
  collaborativeHabitProgressSchema,
  collaborativeHabitCorrectionSchema,
  HABIT_CORRECTION_CAPABILITY,
  HABIT_CORRECTION_OPERATION,
  HABIT_PROGRESS_CAPABILITY,
  HABIT_PROGRESS_OPERATION,
} from "../../../shared/collaboration/habitProgress";
import {
  assertHabitAdminMutationAllowed,
  habitRecordReference,
  habitReference,
  readHabitDeletionLockInAdminTransaction,
  readHabitRecordSnapshot,
  readHabitRevisionsInTransaction,
  readHabitSnapshot,
} from "../../resources/adapters/habitAdapterUtilities";
import type { CollaborativeMutationAdapter } from "../collaborativeMutationAdapter";

function createHabitProgressMutationAdapter(
  historical: boolean,
): CollaborativeMutationAdapter {
  const operation = historical
    ? HABIT_CORRECTION_OPERATION
    : HABIT_PROGRESS_OPERATION;

  const capability = historical
    ? HABIT_CORRECTION_CAPABILITY
    : HABIT_PROGRESS_CAPABILITY;

  const schema = historical
    ? collaborativeHabitCorrectionSchema
    : collaborativeHabitProgressSchema;

  return {
  definition: {
    module: "habits",
    resourceType: "habit",
    operation,
    requiredCapability: capability,
  },

  validatePayload(payload) {
    return schema.parse(payload);
  },

  async prepareMutation(transaction, context, payload) {
    const input = schema.parse(payload);
    if (
      context.resource.module !== "habits" ||
      context.resource.resourceType !== "habit" ||
      context.resource.ownerUserId !== context.ownerUserId ||
      context.operation !== operation ||
      context.capability !== capability
    ) {
      throw new RelationshipDomainError("INTEGRITY_ERROR", "Invalid collaborative Habit context.");
    }

    const habitSnapshot = await transaction.get(
      habitReference(context.ownerUserId, context.resource.resourceId),
    );
    if (!habitSnapshot.exists) {
      throw new RelationshipDomainError("NOT_FOUND", "The habit is unavailable.");
    }
    const habit = readHabitSnapshot(habitSnapshot, context.ownerUserId);
    if (habit.status === "archived") {
      throw new RelationshipDomainError("NOT_FOUND", "The habit is unavailable.");
    }

    const lock = await readHabitDeletionLockInAdminTransaction(
      transaction,
      context.ownerUserId,
      habit.id,
    );
    assertHabitAdminMutationAllowed(habit, lock);

    const revisions = await readHabitRevisionsInTransaction(
      transaction,
      context.ownerUserId,
      habit,
    );
    const today = getDateKey(new Date(context.occurredAt), habit.timezone);
    const dateKey = habitDateKeySchema.parse(input.dateKey);

    if (historical ? dateKey >= today : dateKey !== today) {
      throw new RelationshipDomainError(
        "CONFLICT",
        historical
          ? "Historical Habit corrections require a past local date."
          : "Collaborative Habit progress is limited to the owner's current local date.",
      );
    }

    if (
      historical &&
      dateKey < shiftHabitDate(
        today,
        -(HABIT_SHARED_HISTORY_DAYS - 1),
      )
    ) {
      throw new RelationshipDomainError(
        "CONFLICT",
        "The record is outside the shared Habit history window.",
      );
    }

    const recordReference = habitRecordReference(
      context.ownerUserId,
      createHabitRecordId(habit.id, input.dateKey),
    );
    const recordSnapshot = await transaction.get(recordReference);
    const existingRecord = recordSnapshot.exists
      ? readHabitRecordSnapshot(recordSnapshot, context.ownerUserId)
      : null;

    if (historical && existingRecord === null) {
      throw new RelationshipDomainError(
        "CONFLICT",
        "Historical Habit corrections require an existing record.",
      );
    }

    if (existingRecord?.source === "schedule") {
      throw new RelationshipDomainError(
        "CONFLICT",
        "Schedule-origin Habit records require owner-managed updates.",
      );
    }

    const expectedRecord = input.expectedRecord;
    if (existingRecord === null && expectedRecord !== null) {
      throw new RelationshipDomainError("CONFLICT", "The Habit record no longer exists.");
    }
    if (existingRecord !== null && expectedRecord === null) {
      throw new RelationshipDomainError("CONFLICT", "The Habit record already exists.");
    }
    if (
      existingRecord !== null &&
      (existingRecord.version !== expectedRecord?.version ||
        existingRecord.createdAt !== expectedRecord?.createdAt)
    ) {
      throw new RelationshipDomainError("CONFLICT", "The Habit record has changed. Refresh before continuing.");
    }

    const plan = planHabitRecordSave({
      habit,
      revisions,
      input: {
        habitId: habit.id,
        dateKey: input.dateKey,
        value: input.value,
        notes: existingRecord?.notes ?? "",
        source: "manual",
      },
      existingRecord,
      expectedVersion: expectedRecord?.version ?? null,
      today,
      timestamp: context.occurredAt,
    });

    if (!plan.changed) {
      return { outcome: { changed: false, change: null }, apply() {} };
    }

    const record = plan.record;
    return {
      outcome: {
        changed: true,
        change: {
          actionLabel: historical
            ? "Corrected historical Habit progress"
            : "Updated Habit progress",
          resourceTitle: habit.name,
          changedFields: ["progress.value"],
        },
      },
      apply(writeTransaction) {
        const fields = {
          habitId: record.habitId,
          habitRevisionId: record.habitRevisionId,
          dateKey: record.dateKey,
          timezone: record.timezone,
          value: record.value,
          notes: record.notes,
          source: record.source,
          version: record.version,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (existingRecord === null) {
          writeTransaction.create(recordReference, {
            id: record.id,
            userId: record.userId,
            ...fields,
            createdAt: FieldValue.serverTimestamp(),
          });
        } else {
          writeTransaction.update(recordReference, fields);
        }
      },
    };
  },
};
}

export const habitProgressMutationAdapter =
  createHabitProgressMutationAdapter(false);

export const habitCorrectionMutationAdapter =
  createHabitProgressMutationAdapter(true);
