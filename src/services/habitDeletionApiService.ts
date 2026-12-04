import { auth } from "@/lib/firebase/client";

import {
  habitDeletionApiRequestSchema,
  type HabitDeletionApiRequest,
} from "@/lib/validation/habitDeletionApi";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import type {
  BeginHabitDeletionParameters,
  HabitDeletionProgress,
  HabitPermanentDeletionResult,
} from "@/types/habitDeletion";

import type {
  HabitDeletionStatusResult,
} from "@/services/server/habitDeletionStatusService";

import type {
  HabitDeletionInitiationResult,
} from "@/services/server/habitDeletionInitiationService";

import type {
  HabitDeletionBatchResult,
  ProcessHabitDeletionBatchParameters,
} from "@/services/server/habitDeletionCleanupService";

import type {
  FinalizeHabitDeletionParameters,
} from "@/services/server/habitDeletionFinalizationService";

/* =========================================================
   API Error
========================================================= */

export class HabitDeletionApiError extends Error {
  readonly code: string;

  readonly status: number;

  constructor(
    message: string,
    code: string,
    status: number
  ) {
    super(message);

    this.name = "HabitDeletionApiError";
    this.code = code;
    this.status = status;
  }
}

/* =========================================================
   Authenticated API Request
========================================================= */

async function requestHabitDeletion<T>(
  uid: string,
  request: HabitDeletionApiRequest
): Promise<T> {
  const userId = habitEntityIdSchema.parse(uid);

  const input =
    habitDeletionApiRequestSchema.parse(request);

  const user = auth.currentUser;

  if (!user || user.uid !== userId) {
    throw new HabitDeletionApiError(
      "An authenticated session is required.",
      "UNAUTHENTICATED",
      401
    );
  }

  const token = await user.getIdToken();

  if (auth.currentUser !== user) {
    throw new HabitDeletionApiError(
      "The authenticated session has changed.",
      "SESSION_CHANGED",
      401
    );
  }

  const response = await fetch(
    "/api/habits/deletion",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },

      cache: "no-store",

      body: JSON.stringify(input),
    }
  );

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new HabitDeletionApiError(
      "The server returned an invalid response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  if (
    typeof body !== "object" ||
    body === null
  ) {
    throw new HabitDeletionApiError(
      "The server returned an invalid response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  if (
    !response.ok ||
    !("success" in body) ||
    body.success !== true
  ) {
    const error =
      "error" in body &&
      typeof body.error === "object" &&
      body.error !== null
        ? body.error
        : null;

    const code =
      error &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : "REQUEST_FAILED";

    const message =
      error &&
      "message" in error &&
      typeof error.message === "string"
        ? error.message
        : "The deletion request could not be completed.";

    throw new HabitDeletionApiError(
      message,
      code,
      response.status
    );
  }

  if (!("data" in body)) {
    throw new HabitDeletionApiError(
      "The server response contains missing data.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  if (auth.currentUser !== user) {
    throw new HabitDeletionApiError(
      "The authenticated session has changed.",
      "SESSION_CHANGED",
      401
    );
  }

  return body.data as T;
}

/* =========================================================
   Begin Permanent Deletion
========================================================= */

export async function beginHabitDeletionViaApi(
  uid: string,
  parameters: BeginHabitDeletionParameters
): Promise<HabitDeletionInitiationResult> {
  return requestHabitDeletion<HabitDeletionInitiationResult>(
    uid,
    {
      action: "begin",
      habitId: parameters.habitId,
      expectation: parameters.expectation,
    }
  );
}

/* =========================================================
   Retrieve Deletion Status
========================================================= */

export async function getHabitDeletionStatusViaApi(
  uid: string,
  habitId: string
): Promise<HabitDeletionStatusResult> {
  return requestHabitDeletion<HabitDeletionStatusResult>(
    uid,
    {
      action: "status",
      habitId,
    }
  );
}

/* =========================================================
   Process Cleanup Batch
========================================================= */

export async function processHabitDeletionBatchViaApi(
  uid: string,
  parameters: ProcessHabitDeletionBatchParameters
): Promise<HabitDeletionBatchResult> {
  return requestHabitDeletion<HabitDeletionBatchResult>(
    uid,
    {
      action: "process",
      habitId: parameters.habitId,
      operationId: parameters.operationId,
      expectedVersion: parameters.expectedVersion,
      batchSize: parameters.batchSize,
    }
  );
}

/* =========================================================
   Finalize Permanent Deletion
========================================================= */

export async function finalizeHabitDeletionViaApi(
  uid: string,
  parameters: FinalizeHabitDeletionParameters
): Promise<HabitPermanentDeletionResult> {
  return requestHabitDeletion<HabitPermanentDeletionResult>(
    uid,
    {
      action: "finalize",
      habitId: parameters.habitId,
      operationId: parameters.operationId,
      expectedVersion: parameters.expectedVersion,
    }
  );
}

/* =========================================================
   Retrieve Existing Deletion Progress
========================================================= */

export async function getHabitDeletionProgressViaApi(
  uid: string,
  habitId: string
): Promise<HabitDeletionProgress | null> {
  const result =
    await getHabitDeletionStatusViaApi(
      uid,
      habitId
    );

  return result.status === "in-progress"
    ? result.progress
    : null;
}