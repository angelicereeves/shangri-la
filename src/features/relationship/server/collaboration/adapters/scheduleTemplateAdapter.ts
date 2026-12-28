import "server-only";

import { createHash } from "node:crypto";

import {
  FieldValue,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  scheduleTemplateSchema,
} from "@/lib/validation/schedule";

import {
  scheduleRecordWithoutApproval,
} from "@/lib/validation/scheduleLibraryWrites";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import {
  SCHEDULE_TEMPLATE_OPERATIONS,
  type ScheduleTemplateOperation,
} from "../../../shared/collaboration/scheduleTemplate";

import {
  buildScheduleTemplateCandidate,
} from "../../../shared/collaboration/scheduleTemplateCandidate";

import {
  readOwnedResourceData,
} from "../../resources/adapters/adapterUtilities";

import {
  readTemplateDependencies,
} from "../schedule/scheduleDependencies";

import {
  prepareScheduleRevisionIncrement,
} from "../schedule/scheduleRevision";

import {
  assertCollaborativeScheduleLibraryTransition,
} from "../schedule/scheduleLibrarySafeguards";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

const ACTION_LABELS: Record<
  ScheduleTemplateOperation,
  string
> = {
  "template.update": "Updated Schedule template",
  "activity.add": "Added template activity",
  "activity.update": "Updated template activity",
  "activity.remove": "Removed template activity",
  "activity.reorder": "Reordered template activities",
};

function createScheduleTemplateMutationAdapter(
  operation: ScheduleTemplateOperation,
): CollaborativeMutationAdapter {
  const configuration =
    SCHEDULE_TEMPLATE_OPERATIONS[operation];

  return {
    definition: {
      module: "schedule",
      resourceType: "template",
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
        context.resource.resourceType !== "template" ||
        context.resource.ownerUserId !==
          context.ownerUserId ||
        context.operation !== operation ||
        context.capability !== configuration.capability
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid collaborative Schedule template context.",
        );
      }

      const reference = getFirebaseAdminFirestore()
        .collection(COLLECTIONS.USERS)
        .doc(context.ownerUserId)
        .collection(COLLECTIONS.SCHEDULE_TEMPLATES)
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
          "The Schedule template is unavailable.",
        );
      }

      const parsed = scheduleTemplateSchema.safeParse(
        scheduleRecordWithoutApproval(data),
      );

      if (!parsed.success) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid stored Schedule template.",
        );
      }

      const existing = parsed.data;

      if (existing.archived) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "Archived templates cannot be edited.",
        );
      }

      if (
        existing.version !== input.expectedVersion
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The template has changed. Refresh before editing.",
        );
      }

      const dependencies = configuration.structural
        ? await readTemplateDependencies(
            transaction,
            context.ownerUserId,
            existing.id,
          )
        : null;

      const newActivityId = createHash("sha256")
        .update(
          JSON.stringify([
            context.actorUserId,
            context.ownerUserId,
            existing.id,
            context.mutationId,
          ]),
        )
        .digest("hex");

      const candidate =
        buildScheduleTemplateCandidate(
          existing,
          operation,
          input,
          {
            occurredAt: context.occurredAt,
            newActivityId,
            hasDependencies:
              dependencies?.hasDependencies ?? false,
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

      assertCollaborativeScheduleLibraryTransition(
        "scheduleTemplates",
        existing.id,
        existing,
        candidate.template,
      );

      const serialized =
        JSON.stringify(candidate.template);

      if (
        Buffer.byteLength(serialized, "utf8") >
        500 * 1024
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The Schedule template is too large to modify.",
        );
      }

      const revision =
        await prepareScheduleRevisionIncrement(
          transaction,
          context.ownerUserId,
        );

      const next = JSON.parse(
        serialized,
      ) as typeof candidate.template;

      return {
        outcome: {
          changed: true,

          change: {
            actionLabel: ACTION_LABELS[operation],
            resourceTitle: next.name,
            changedFields: candidate.changedFields,
          },
        },

        apply(writeTransaction) {
          writeTransaction.update(reference, {
            name: next.name,
            description:
              next.description ?? FieldValue.delete(),
            color: next.color,
            icon: next.icon,
            activities: next.activities,
            version: next.version,
            updatedAt: FieldValue.serverTimestamp(),

            // Any previous client approval is bound
            // to the old document version.
            libraryValidationId: FieldValue.delete(),
          });

          revision.apply(writeTransaction);
        },
      };
    },
  };
}

export const scheduleTemplateMutationAdapters =
  (
    Object.keys(
      SCHEDULE_TEMPLATE_OPERATIONS,
    ) as ScheduleTemplateOperation[]
  ).map(createScheduleTemplateMutationAdapter);
