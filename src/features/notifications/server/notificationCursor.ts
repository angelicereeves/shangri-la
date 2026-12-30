import "server-only";

import type {
  NotificationCursor,
} from "@/types/notifications/retrieval";

import {
  notificationCursorSchema,
  type ValidatedNotificationListOptions,
} from "@/lib/validation/notifications/retrieval";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

export function encodeNotificationCursor(
  input: NotificationCursor,
): string {
  const cursor =
    notificationCursorSchema.parse(input);

  return Buffer.from(
    JSON.stringify(cursor),
    "utf8",
  ).toString("base64url");
}

export function decodeNotificationCursor(
  input: string,
  recipientUserId: string,
  options: ValidatedNotificationListOptions,
): NotificationCursor {
  if (
    input.length > 2048 ||
    !/^[A-Za-z0-9_-]+$/.test(input)
  ) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
      "Invalid notification cursor.",
    );
  }

  let decoded: unknown;

  try {
    const buffer =
      Buffer.from(input, "base64url");

    if (
      buffer.toString("base64url") !== input
    ) {
      throw new Error("Invalid cursor encoding.");
    }

    decoded = JSON.parse(
      buffer.toString("utf8"),
    );
  } catch {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
      "Invalid notification cursor.",
    );
  }

  const parsed =
    notificationCursorSchema.safeParse(decoded);

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
      "Invalid notification cursor.",
    );
  }

  const cursor = parsed.data;

  if (
    cursor.recipientUserId !== recipientUserId ||
    cursor.unreadOnly !== options.unreadOnly ||
    cursor.type !== (options.type ?? null)
  ) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
      "Notification cursor does not match the query.",
    );
  }

  return cursor;
}
