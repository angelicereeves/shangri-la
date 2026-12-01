import {
  normalizeScheduleError,
} from "@/features/schedule/utils/scheduleState";

import type {
  ScheduleError,
} from "@/types/scheduleState";

/* =========================================================
   Mutation failure categories
========================================================= */

export type ScheduleMutationFailureCategory =
  | "conflict"
  | "authentication"
  | "permission"
  | "validation"
  | "network"
  | "quota"
  | "session"
  | "unknown";

/* =========================================================
   Recovery actions
========================================================= */

export type ScheduleMutationRecoveryAction =
  | "wait"
  | "sign-in"
  | "correct-input"
  | "refresh"
  | "reconnect"
  | "try-later"
  | "none";

/* =========================================================
   Recovery information
========================================================= */

export interface ScheduleMutationRecovery {
  error: ScheduleError;

  category: ScheduleMutationFailureCategory;

  action: ScheduleMutationRecoveryAction;

  message: string;

  requiresRefresh: boolean;

  outcomeUncertain: boolean;

  canRetryImmediately: boolean;
}

/* =========================================================
   Classify mutation failure
========================================================= */

export function getScheduleMutationRecovery(
  error: unknown
): ScheduleMutationRecovery {
  const normalizedError =
    normalizeScheduleError(error);

  const { code } = normalizedError;

  switch (code) {
    /* -----------------------------------------------------
       Local mutation conflict
    ----------------------------------------------------- */

    case "mutation-conflict":
      return {
        error: normalizedError,

        category: "conflict",

        action: "wait",

        message:
          "Another change is currently being saved. Please wait for it to finish.",

        requiresRefresh: false,

        outcomeUncertain: false,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Authentication
    ----------------------------------------------------- */

    case "unauthenticated":
      return {
        error: normalizedError,

        category: "authentication",

        action: "sign-in",

        message:
          "Your session needs to be renewed. Sign in and refresh your schedule before trying again.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Permissions
    ----------------------------------------------------- */

    case "permission-denied":
      return {
        error: normalizedError,

        category: "permission",

        action: "refresh",

        message:
          "The application could not confirm this change with your current permissions. Refresh your schedule before continuing.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Invalid input
    ----------------------------------------------------- */

    case "invalid-argument":
      return {
        error: normalizedError,

        category: "validation",

        action: "correct-input",

        message:
          "Some of the supplied information is invalid. Review your changes before trying again.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Database state conflicts
    ----------------------------------------------------- */

    case "failed-precondition":
    case "not-found":
    case "already-exists":
      return {
        error: normalizedError,

        category: "conflict",

        action: "refresh",

        message:
          "Your schedule may have changed. Refresh the latest information before trying again.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Network and service interruption
    ----------------------------------------------------- */

    case "unavailable":
    case "deadline-exceeded":
    case "aborted":
    case "cancelled":
    case "network-request-failed":
      return {
        error: normalizedError,

        category: "network",

        action: "reconnect",

        message:
          "The connection was interrupted before the change could be confirmed. Refresh your schedule before repeating the action.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Firebase quota or resource exhaustion
    ----------------------------------------------------- */

    case "resource-exhausted":
      return {
        error: normalizedError,

        category: "quota",

        action: "try-later",

        message:
          "The scheduling service has temporarily reached a resource limit. Try again later and refresh before repeating your changes.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Account or request lifecycle change
    ----------------------------------------------------- */

    case "session-changed":
    case "request-cancelled":
      return {
        error: normalizedError,

        category: "session",

        action: "none",

        message:
          "The original scheduling session is no longer active.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };

    /* -----------------------------------------------------
       Unknown error
    ----------------------------------------------------- */

    default:
      return {
        error: normalizedError,

        category: "unknown",

        action: "refresh",

        message:
          "The change could not be confirmed. Refresh your schedule before trying again.",

        requiresRefresh: true,

        outcomeUncertain: true,

        canRetryImmediately: false,
      };
  }
}