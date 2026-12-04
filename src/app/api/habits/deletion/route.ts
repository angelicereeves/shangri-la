import { NextResponse } from "next/server";

import { ZodError } from "zod";

import {
  requireAuthenticatedUser,
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import {
  habitDeletionApiRequestSchema,
} from "@/lib/validation/habitDeletionApi";

import {
  HabitDeletionConflictError,
  HabitDeletionIntegrityError,
  HabitDeletionPhaseError,
} from "@/features/habits/utils/deletion";

import {
  beginServerHabitDeletion,
} from "@/services/server/habitDeletionInitiationService";

import {
  getServerHabitDeletionStatus,
} from "@/services/server/habitDeletionStatusService";

import {
  processHabitDeletionBatch,
} from "@/services/server/habitDeletionCleanupService";

import {
  finalizeHabitDeletion,
} from "@/services/server/habitDeletionFinalizationService";

/* =========================================================
   Route Configuration
========================================================= */

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

/* =========================================================
   Response Helpers
========================================================= */

function successResponse(data: unknown) {
  return NextResponse.json(
    {
      success: true,
      data,
    },
    {
      status: 200,

      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

function errorResponse(
  status: number,
  code: string,
  message: string
) {
  return NextResponse.json(
    {
      success: false,

      error: {
        code,
        message,
      },
    },
    {
      status,

      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

/* =========================================================
   Permanent Habit Deletion API
========================================================= */

export async function POST(
  request: Request
) {
  try {
    /* -------------------------------------------------
       Authenticate Before Accessing User Data
    ------------------------------------------------- */

    const uid =
      await requireAuthenticatedUser(request);

    /* -------------------------------------------------
       Parse Request Body
    ------------------------------------------------- */

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return errorResponse(
        400,
        "INVALID_JSON",
        "The request body must contain valid JSON."
      );
    }

    const input =
      habitDeletionApiRequestSchema.parse(body);

    /* -------------------------------------------------
       Dispatch Requested Operation
    ------------------------------------------------- */

    switch (input.action) {
      case "begin": {
        const result =
          await beginServerHabitDeletion(uid, {
            habitId: input.habitId,

            expectation: input.expectation,
          });

        return successResponse(result);
      }

      case "status": {
        const result =
          await getServerHabitDeletionStatus(
            uid,
            input.habitId
          );

        return successResponse(result);
      }

      case "process": {
        const result =
          await processHabitDeletionBatch(uid, {
            habitId: input.habitId,

            operationId: input.operationId,

            expectedVersion: input.expectedVersion,

            batchSize: input.batchSize,
          });

        return successResponse(result);
      }

      case "finalize": {
        const result =
          await finalizeHabitDeletion(uid, {
            habitId: input.habitId,

            operationId: input.operationId,

            expectedVersion: input.expectedVersion,
          });

        return successResponse(result);
      }
    }
  } catch (error) {
    /* -------------------------------------------------
       Authentication Errors
    ------------------------------------------------- */

    if (
      error instanceof ServerAuthenticationError
    ) {
      return errorResponse(
        401,
        "UNAUTHENTICATED",
        error.message
      );
    }

    /* -------------------------------------------------
       Request Validation Errors
    ------------------------------------------------- */

    if (error instanceof ZodError) {
      return errorResponse(
        400,
        "INVALID_REQUEST",
        "The deletion request or stored data is invalid."
      );
    }

    /* -------------------------------------------------
       Concurrency Conflicts
    ------------------------------------------------- */

    if (
      error instanceof HabitDeletionConflictError
    ) {
      return errorResponse(
        409,
        "DELETION_CONFLICT",
        error.message
      );
    }

    /* -------------------------------------------------
       Invalid Deletion Phase
    ------------------------------------------------- */

    if (
      error instanceof HabitDeletionPhaseError
    ) {
      return errorResponse(
        409,
        "INVALID_DELETION_PHASE",
        error.message
      );
    }

    /* -------------------------------------------------
       Stored Data Integrity Errors
    ------------------------------------------------- */

    if (
      error instanceof HabitDeletionIntegrityError
    ) {
      return errorResponse(
        409,
        "DELETION_INTEGRITY_ERROR",
        error.message
      );
    }

    /* -------------------------------------------------
       Unexpected Server Errors
    ------------------------------------------------- */

    console.error(
      "Unexpected habit deletion API failure.",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "The deletion operation could not be completed."
    );
  }
}