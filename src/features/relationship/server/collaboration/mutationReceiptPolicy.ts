import "server-only";

import type {
  CollaborativeMutationContext,
  CollaborativeMutationResult,
} from "@/types/relationship/collaboration";

import type {
  CollaborativeMutationReceipt,
} from "@/types/relationship/collaborativeMutationReceipts";

import {
  collaborativeMutationContextSchema,
  collaborativeMutationResultSchema,
} from "@/lib/validation/relationship/collaboration";

import {
  collaborativeMutationReceiptSchema,
  collaborativeDigestSchema,
} from "@/lib/validation/relationship/collaborativeMutationReceipts";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createCollaborativeReceiptId,
  createCollaborativeNotificationId,
} from "./mutationIdentity";

export function parseStoredCollaborativeReceipt(
  data: unknown,
  expectedReceiptId: string,
): CollaborativeMutationReceipt {
  const parsed =
    collaborativeMutationReceiptSchema.safeParse(
      data,
    );

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid collaborative mutation receipt.",
    );
  }

  const receipt = parsed.data;

  const canonicalId =
    createCollaborativeReceiptId(
      receipt.actorUserId,
      receipt.mutationId,
    );

  if (
    receipt.id !== expectedReceiptId ||
    receipt.id !== canonicalId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Collaborative receipt identity mismatch.",
    );
  }

  if (receipt.result.changed) {
    const notificationId =
      createCollaborativeNotificationId(
        receipt.ownerUserId,
        receipt.actorUserId,
        receipt.mutationId,
      );

    if (
      receipt.result.notificationId !==
        notificationId
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Collaborative notification identity mismatch.",
      );
    }
  }

  return receipt;
}

export function buildCollaborativeMutationReceipt(
  input: CollaborativeMutationContext,
  requestFingerprint: string,
  mutationResult: CollaborativeMutationResult,
): CollaborativeMutationReceipt {
  const context =
    collaborativeMutationContextSchema.parse(
      input,
    );

  const fingerprint =
    collaborativeDigestSchema.parse(
      requestFingerprint,
    );

  const result =
    collaborativeMutationResultSchema.parse(
      mutationResult,
    );

  const resource = context.resource;

  if (
    result.mutationId !== context.mutationId ||
    result.operation !== context.operation ||
    result.resource.ownerUserId !== resource.ownerUserId ||
    result.resource.module !== resource.module ||
    result.resource.resourceType !== resource.resourceType ||
    result.resource.resourceId !== resource.resourceId ||
    result.completedAt !== context.occurredAt
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Collaborative mutation result mismatch.",
    );
  }

  const id =
    createCollaborativeReceiptId(
      context.actorUserId,
      context.mutationId,
    );

  return parseStoredCollaborativeReceipt(
    {
      id,
      mutationId: context.mutationId,
      actorUserId: context.actorUserId,
      ownerUserId: context.ownerUserId,
      connectionId: context.connectionId,
      grantId: context.grantId,
      grantRevision: context.grantRevision,

      requestFingerprint: fingerprint,

      result,

      createdAt: result.completedAt,
    },
    id,
  );
}

export function resolveCollaborativeMutationReplay(
  receipt: CollaborativeMutationReceipt,
  actorUserId: string,
  mutationId: string,
  requestFingerprint: string,
): CollaborativeMutationResult {
  const id =
    createCollaborativeReceiptId(
      actorUserId,
      mutationId,
    );

  const current =
    parseStoredCollaborativeReceipt(
      receipt,
      id,
    );

  if (
    current.actorUserId !== actorUserId ||
    current.mutationId !== mutationId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Collaborative replay identity mismatch.",
    );
  }

  if (
    current.requestFingerprint !==
      requestFingerprint
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "Mutation identifier was already used for a different request.",
    );
  }

  return current.result;
}
