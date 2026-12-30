import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeMutationContext,
  CollaborativeChangeSummary,
} from "@/types/relationship/collaboration";

import type {
  CollaborativeOwnerNotification,
} from "@/types/relationship/collaborationNotifications";

import {
  collaborativeOwnerNotificationSchema,
} from "@/lib/validation/relationship/collaborationNotifications";

import {
  collaborativeMutationContextSchema,
  collaborativeChangeSummarySchema,
} from "@/lib/validation/relationship/collaboration";

import {
  userNotificationAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  createCollaborativeNotificationId,
} from "../collaboration/mutationIdentity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export function buildCollaborativeOwnerNotification(
  input: CollaborativeMutationContext,
  changeInput: CollaborativeChangeSummary,
): CollaborativeOwnerNotification {
  const context =
    collaborativeMutationContextSchema.parse(
      input,
    );

  const change =
    collaborativeChangeSummarySchema.parse(
      changeInput,
    );

  const id =
    createCollaborativeNotificationId(
      context.ownerUserId,
      context.actorUserId,
      context.mutationId,
    );

  return collaborativeOwnerNotificationSchema.parse({
    id,

    type: "collaboration.resource.changed",

    recipientUserId: context.ownerUserId,
    actorUserId: context.actorUserId,
    connectionId: context.connectionId,
    mutationId: context.mutationId,

    resource: context.resource,
    operation: context.operation,

    change,

    mandatory: true,

    createdAt: context.occurredAt,
    readAt: null,
  });
}

export function parseStoredCollaborativeNotification(
  input: unknown,
  expectedOwnerUserId: string,
  expectedNotificationId: string,
): CollaborativeOwnerNotification {
  const parsed =
    collaborativeOwnerNotificationSchema.safeParse(
      input,
    );

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid collaborative owner notification.",
    );
  }

  const notification = parsed.data;

  const canonicalId =
    createCollaborativeNotificationId(
      notification.recipientUserId,
      notification.actorUserId,
      notification.mutationId,
    );

  if (
    notification.recipientUserId !==
      expectedOwnerUserId ||
    notification.id !==
      expectedNotificationId ||
    notification.id !== canonicalId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Collaborative notification identity mismatch.",
    );
  }

  return notification;
}

export function persistCollaborativeOwnerNotification(
  transaction: Transaction,
  input: CollaborativeOwnerNotification,
): void {
  const notification =
    parseStoredCollaborativeNotification(
      input,
      input.recipientUserId,
      input.id,
    );

  if (notification.readAt !== null) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "New notifications must be unread.",
    );
  }

  transaction.create(
    userNotificationAdminRef(
      notification.recipientUserId,
      notification.id,
    ),
    notification,
  );
}
