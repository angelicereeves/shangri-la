import "server-only";

import type {
  CollaborativeActivityRecord,
} from "@/types/relationship/collaborativeActivity";

import type {
  CollaborativeMutationContext,
  CollaborativeChangeSummary,
} from "@/types/relationship/collaboration";

import {
  collaborativeActivityRecordSchema,
} from "@/lib/validation/relationship/collaborativeActivity";

import {
  collaborativeMutationContextSchema,
  collaborativeChangeSummarySchema,
} from "@/lib/validation/relationship/collaboration";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createCollaborativeActivityId,
  createCollaborativeReceiptId,
  createCollaborativeNotificationId,
} from "./mutationIdentity";

export function parseStoredCollaborativeActivity(
  input: unknown,
  expectedOwnerUserId: string,
  expectedActivityId: string,
): CollaborativeActivityRecord {
  const parsed =
    collaborativeActivityRecordSchema.safeParse(
      input,
    );

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid collaborative activity record.",
    );
  }

  const activity = parsed.data;

  const activityId =
    createCollaborativeActivityId(
      activity.actorUserId,
      activity.mutationId,
    );

  const receiptId =
    createCollaborativeReceiptId(
      activity.actorUserId,
      activity.mutationId,
    );

  const notificationId =
    createCollaborativeNotificationId(
      activity.ownerUserId,
      activity.actorUserId,
      activity.mutationId,
    );

  if (
    activity.ownerUserId !==
      expectedOwnerUserId ||
    activity.id !==
      expectedActivityId ||
    activity.id !== activityId ||
    activity.receiptId !== receiptId ||
    activity.notificationId !== notificationId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Collaborative activity identity mismatch.",
    );
  }

  return activity;
}

export function buildCollaborativeActivity(
  input: CollaborativeMutationContext,
  changeInput: CollaborativeChangeSummary,
): CollaborativeActivityRecord {
  const context =
    collaborativeMutationContextSchema.parse(
      input,
    );

  const change =
    collaborativeChangeSummarySchema.parse(
      changeInput,
    );

  const id =
    createCollaborativeActivityId(
      context.actorUserId,
      context.mutationId,
    );

  return parseStoredCollaborativeActivity(
    {
      id,

      mutationId:
        context.mutationId,

      receiptId:
        createCollaborativeReceiptId(
          context.actorUserId,
          context.mutationId,
        ),

      notificationId:
        createCollaborativeNotificationId(
          context.ownerUserId,
          context.actorUserId,
          context.mutationId,
        ),

      actorUserId:
        context.actorUserId,

      ownerUserId:
        context.ownerUserId,

      connectionId:
        context.connectionId,

      grantId:
        context.grantId,

      grantRevision:
        context.grantRevision,

      resource:
        context.resource,

      operation:
        context.operation,

      capability:
        context.capability,

      change,

      occurredAt:
        context.occurredAt,
    },
    context.ownerUserId,
    id,
  );
}
