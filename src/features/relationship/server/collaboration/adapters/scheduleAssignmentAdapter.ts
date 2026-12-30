import "server-only";

import {
  FieldValue,
} from "firebase-admin/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  scheduleAssignmentSchema,
  scheduleTemplateSchema,
} from "@/lib/validation/schedule";

import {
  scheduleRecordWithoutApproval,
} from "@/lib/validation/scheduleLibraryWrites";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import {
  SCHEDULE_ASSIGNMENT_OPERATIONS,
  type ScheduleAssignmentOperation,
} from "../../../shared/collaboration/scheduleAssignment";

import {
  buildScheduleAssignmentCandidate,
} from "../../../shared/collaboration/scheduleAssignmentCandidate";

import {
  readOwnedResourceData,
} from "../../resources/adapters/adapterUtilities";

import {
  prepareScheduleRevisionIncrement,
} from "../schedule/scheduleRevision";

import {
  readScheduleOwnerDate,
} from "../schedule/scheduleOwnerDate";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

const ACTION_LABELS: Record<
  ScheduleAssignmentOperation,
  string
> = {
  "assignment.update": "Updated Schedule assignment",
  "recurrence.update": "Updated assignment recurrence",
};

function createScheduleAssignmentMutationAdapter(
  operation: ScheduleAssignmentOperation,
): CollaborativeMutationAdapter {
  const configuration =
    SCHEDULE_ASSIGNMENT_OPERATIONS[operation];

  return {
    definition: {
      module: "schedule",
      resourceType: "assignment",
      operation,
      requiredCapability: configuration.capability,
    },

    validatePayload(payload) {
      return configuration.schema.parse(payload);
    },

    async prepareMutation(
      transaction,
      context,
      payload,
    ) {
      const input =
        configuration.schema.parse(payload);

      if (
        context.resource.module !== "schedule" ||
        context.resource.resourceType !== "assignment" ||
        context.resource.ownerUserId !==
          context.ownerUserId ||
        context.operation !== operation ||
        context.capability !== configuration.capability
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid collaborative Schedule assignment context.",
        );
      }

      const owner = getFirebaseAdminFirestore()
        .collection(COLLECTIONS.USERS)
        .doc(context.ownerUserId);

      const reference = owner
        .collection(COLLECTIONS.SCHEDULE_ASSIGNMENTS)
        .doc(context.resource.resourceId);

      const snapshot =
        await transaction.get(reference);

      const data = readOwnedResourceData(
        snapshot,
        context.ownerUserId,
      );

      if (data === null) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
          "The Schedule assignment is unavailable.",
        );
      }

      const parsed =
        scheduleAssignmentSchema.safeParse(data);

      if (!parsed.success) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid stored Schedule assignment.",
        );
      }

      const existing = parsed.data;

      if (
        existing.updatedAt !== input.expectedUpdatedAt
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The assignment has changed. Refresh before editing.",
        );
      }

      const referenceDate =
        await readScheduleOwnerDate(
          transaction,
          context.ownerUserId,
          context.occurredAt,
        );

      const candidate =
        buildScheduleAssignmentCandidate(
          existing,
          operation,
          input,
          {
            occurredAt: context.occurredAt,
            referenceDate,
          },
        );

      if (!candidate.changed) {
        return {
          outcome: {
            changed: false,
            change: null,
          },

          apply() {},
        };
      }

      const templateReference = owner
        .collection(COLLECTIONS.SCHEDULE_TEMPLATES)
        .doc(existing.templateId);

      const templateSnapshot =
        await transaction.get(templateReference);

      const templateData =
        readOwnedResourceData(
          templateSnapshot,
          context.ownerUserId,
        );

      if (templateData === null) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The assigned Schedule template is unavailable.",
        );
      }

      const template =
        scheduleTemplateSchema.safeParse(
          scheduleRecordWithoutApproval(templateData),
        );

      if (!template.success) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid assigned Schedule template.",
        );
      }

      if (template.data.archived) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "Assignments using archived templates cannot be edited collaboratively.",
        );
      }

      const serialized =
        JSON.stringify(candidate.assignment);

      if (
        Buffer.byteLength(serialized, "utf8") >
        500 * 1024
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The Schedule assignment is too large to modify.",
        );
      }

      const next = JSON.parse(
        serialized,
      ) as typeof candidate.assignment;

      const revision =
        await prepareScheduleRevisionIncrement(
          transaction,
          context.ownerUserId,
        );

      return {
        outcome: {
          changed: true,

          change: {
            actionLabel: ACTION_LABELS[operation],
            resourceTitle:
              next.label?.trim() ||
              "Schedule assignment",
            changedFields: candidate.changedFields,
          },
        },

        apply(writeTransaction) {
          writeTransaction.update(reference, {
            label:
              next.label ?? FieldValue.delete(),
            priority: next.priority,
            recurrence: next.recurrence,
            updatedAt: FieldValue.serverTimestamp(),
          });

          revision.apply(writeTransaction);
        },
      };
    },
  };
}

export const scheduleAssignmentMutationAdapters =
  (
    Object.keys(
      SCHEDULE_ASSIGNMENT_OPERATIONS,
    ) as ScheduleAssignmentOperation[]
  ).map(createScheduleAssignmentMutationAdapter);
