import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";
import { HABIT_LIMITS } from "@/config/habits";
import { getDateKey } from "@/lib/utils/datetime";
import {
  planHabitUpdate,
  HabitUpdateConflictError,
  HabitPendingRevisionError,
  HabitUnsupportedTransitionError,
} from "@/features/habits/utils/updates";

import { RelationshipDomainError } from "../../../shared/relationshipError";

import {
  collaborativeHabitConfigurationSchema,
  HABIT_CONFIGURATION_CAPABILITY,
  HABIT_CONFIGURATION_OPERATION,
} from "../../../shared/collaboration/habitConfiguration";

import {
  assertHabitAdminMutationAllowed,
  habitReference,
  readHabitDeletionLockInAdminTransaction,
  readHabitRevisionsInTransaction,
  readHabitSnapshot,
} from "../../resources/adapters/habitAdapterUtilities";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

export const habitConfigurationMutationAdapter:
  CollaborativeMutationAdapter = {
    definition: {
      module: "habits",
      resourceType: "habit",
      operation: HABIT_CONFIGURATION_OPERATION,
      requiredCapability: HABIT_CONFIGURATION_CAPABILITY,
    },

    validatePayload(payload) {
      return collaborativeHabitConfigurationSchema.parse(payload);
    },

    async prepareMutation(transaction, context, payload) {
      const input =
        collaborativeHabitConfigurationSchema.parse(payload);

      if (
        context.resource.module !== "habits" ||
        context.resource.resourceType !== "habit" ||
        context.resource.ownerUserId !== context.ownerUserId ||
        context.operation !== HABIT_CONFIGURATION_OPERATION ||
        context.capability !== HABIT_CONFIGURATION_CAPABILITY
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid collaborative Habit configuration context.",
        );
      }

      const reference = habitReference(
        context.ownerUserId,
        context.resource.resourceId,
      );

      const snapshot = await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
          "The habit is unavailable.",
        );
      }

      const habit = readHabitSnapshot(
        snapshot,
        context.ownerUserId,
      );

      if (habit.status === "archived") {
        throw new RelationshipDomainError(
          "NOT_FOUND",
          "The habit is unavailable.",
        );
      }

      const lock =
        await readHabitDeletionLockInAdminTransaction(
          transaction,
          context.ownerUserId,
          habit.id,
        );

      assertHabitAdminMutationAllowed(habit, lock);

      if (habit.version !== input.expectedVersion) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The habit has changed. Refresh before continuing.",
        );
      }

      const revisions = await readHabitRevisionsInTransaction(
        transaction,
        context.ownerUserId,
        habit,
      );

      const ownerReference = reference.parent.parent;

      if (!ownerReference) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid Habit ownership path.",
        );
      }

      const revisionReference = ownerReference
        .collection(COLLECTIONS.HABIT_REVISIONS)
        .doc();

      const today = getDateKey(
        new Date(context.occurredAt),
        habit.timezone,
      );

      const plan = (() => {
        try {
          return planHabitUpdate({
            habit,
            revisions,
            updates: input.updates,
            expectedVersion: input.expectedVersion,
            revisionId: revisionReference.id,
            today,
            timestamp: context.occurredAt,
          });
        } catch (error) {
          if (
            error instanceof HabitUpdateConflictError ||
            error instanceof HabitPendingRevisionError ||
            error instanceof HabitUnsupportedTransitionError
          ) {
            throw new RelationshipDomainError(
              "CONFLICT",
              error.message,
            );
          }

          throw error;
        }
      })();

      if (
        plan.changes.structural ||
        plan.changes.status
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Collaborative Habit updates cannot change structural configuration.",
        );
      }

      if (!plan.changed) {
        return {
          outcome: {
            changed: false,
            change: null,
          },
          apply() {},
        };
      }

      if (revisions.length >= HABIT_LIMITS.MAX_PAGE_SIZE) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "This Habit has reached the supported collaborative revision limit.",
        );
      }

      const next = plan.habit;
      const revision = plan.revision;

      const presentationFields = [
        "name",
        "description",
        "category",
        "customCategory",
        "color",
        "icon",
      ] as const;

      const changedFields = presentationFields.filter(
        (field) => habit[field] !== next[field],
      );

      return {
        outcome: {
          changed: true,
          change: {
            actionLabel: "Updated Habit configuration",
            resourceTitle: next.name,
            changedFields: changedFields.map(
              (field) => `configuration.${field}`,
            ),
          },
        },

        apply(writeTransaction) {
          writeTransaction.create(revisionReference, {
            ...revision,
            createdAt: FieldValue.serverTimestamp(),
          });

          writeTransaction.update(reference, {
            name: next.name,
            description: next.description,
            category: next.category,
            customCategory: next.customCategory,
            color: next.color,
            icon: next.icon,
            currentRevisionId: next.currentRevisionId,
            version: next.version,
            updatedAt: FieldValue.serverTimestamp(),
          });
        },
      };
    },
  };
