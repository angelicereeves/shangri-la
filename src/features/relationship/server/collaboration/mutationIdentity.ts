import "server-only";

import {
  createHash,
} from "node:crypto";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  collaborativeMutationRequestSchema,
} from "@/lib/validation/relationship/collaboration";

import {
  validateSharedResourceContent,
} from "../resources/sharedContentIntegrity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

function sha256(value: string): string {
  return createHash("sha256")
    .update(value, "utf8")
    .digest("hex");
}

function canonicalJson(
  value: SharedResourceValue,
): string {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return (
      "[" +
      value.map(canonicalJson).join(",") +
      "]"
    );
  }

  const object = value as {
    readonly [key: string]: SharedResourceValue;
  };

  return (
    "{" +
    Object.keys(object)
      .sort()
      .map(
        (key) =>
          JSON.stringify(key) +
          ":" +
          canonicalJson(object[key]),
      )
      .join(",") +
    "}"
  );
}

export function createCollaborativeReceiptId(
  actorUserId: string,
  mutationId: string,
): string {
  const actor =
    relationshipIdentifierSchema.parse(
      actorUserId,
    );

  const mutation =
    relationshipIdentifierSchema.parse(
      mutationId,
    );

  return sha256(
    JSON.stringify([
      "collaborative-mutation-receipt-v1",
      actor,
      mutation,
    ]),
  );
}

export function createCollaborativeRequestFingerprint(
  input: unknown,
): string {
  const request =
    collaborativeMutationRequestSchema.parse(
      input,
    );

  let payload:
    ReturnType<typeof validateSharedResourceContent>;

  try {
    payload =
      validateSharedResourceContent(
        request.payload,
      );
  } catch (error) {
    if (
      error instanceof RelationshipDomainError &&
      error.code === "INTEGRITY_ERROR"
    ) {
      throw new RelationshipDomainError(
        "VALIDATION_FAILED",
        "Invalid collaborative mutation payload.",
      );
    }

    throw error;
  }

  return sha256(
    canonicalJson([
      "collaborative-mutation-request-v1",
      request.mutationId,
      request.grantId,
      request.expectedGrantRevision,
      request.resource.ownerUserId,
      request.resource.module,
      request.resource.resourceType,
      request.resource.resourceId,
      request.operation,
      payload,
    ]),
  );
}

export function createCollaborativeNotificationId(
  ownerUserId: string,
  actorUserId: string,
  mutationId: string,
): string {
  const owner =
    relationshipIdentifierSchema.parse(
      ownerUserId,
    );

  const receiptId =
    createCollaborativeReceiptId(
      actorUserId,
      mutationId,
    );

  return sha256(
    JSON.stringify([
      "collaborative-owner-notification-v1",
      owner,
      receiptId,
    ]),
  );
}

export function createCollaborativeActivityId(
  actorUserId: string,
  mutationId: string,
): string {
  const receiptId =
    createCollaborativeReceiptId(
      actorUserId,
      mutationId,
    );

  return sha256(
    JSON.stringify([
      "collaborative-activity-v1",
      receiptId,
    ]),
  );
}
