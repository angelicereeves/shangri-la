import "server-only";

import { ZodError } from "zod";

import {
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import type {
  NotificationApiErrorCode,
  NotificationApiFailure,
} from "@/types/notifications/api";

interface MappedNotificationError {
  readonly status: number;
  readonly body: NotificationApiFailure;
}

function failure(
  status: number,
  code: NotificationApiErrorCode,
  message: string,
): MappedNotificationError {
  return {
    status,

    body: {
      ok: false,
      error: {
        code,
        message,
      },
    },
  };
}

export function mapNotificationApiError(
  error: unknown,
): MappedNotificationError {
  if (
    error instanceof ServerAuthenticationError
  ) {
    return failure(
      401,
      "UNAUTHENTICATED",
      "Please sign in again.",
    );
  }

  if (error instanceof ZodError) {
    return failure(
      400,
      "VALIDATION_FAILED",
      "Invalid notification request.",
    );
  }

  if (
    error instanceof RelationshipDomainError
  ) {
    switch (error.code) {
      case "UNAUTHENTICATED":
        return failure(
          401,
          "UNAUTHENTICATED",
          "Please sign in again.",
        );

      case "ACCOUNT_UNAVAILABLE":
      case "EMAIL_VERIFICATION_REQUIRED":
        return failure(
          403,
          "ACCOUNT_UNAVAILABLE",
          "Your account is unavailable.",
        );

      case "VALIDATION_FAILED":
        return failure(
          400,
          "VALIDATION_FAILED",
          "Invalid notification request.",
        );

      case "PERMISSION_DENIED":
        return failure(
          403,
          "PERMISSION_DENIED",
          "This operation is not permitted.",
        );

      case "NOT_FOUND":
        return failure(
          404,
          "NOT_FOUND",
          "Notification not found.",
        );

      case "CONFLICT":
        return failure(
          409,
          "CONFLICT",
          "The notification state has changed.",
        );

      case "REQUEST_TOO_LARGE":
        return failure(
          413,
          "REQUEST_TOO_LARGE",
          "The notification request is too large.",
        );

      case "RATE_LIMITED":
        return failure(
          429,
          "RATE_LIMITED",
          "Too many requests. Please try again shortly.",
        );

      case "TEMPORARILY_UNAVAILABLE":
        return failure(
          503,
          "TEMPORARILY_UNAVAILABLE",
          "Notifications are temporarily unavailable.",
        );
    }
  }

  return failure(
    500,
    "INTERNAL_ERROR",
    "Unable to complete the notification operation.",
  );
}
