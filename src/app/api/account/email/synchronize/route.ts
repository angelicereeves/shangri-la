import { NextResponse } from "next/server";

import {
  requireAuthenticatedUser,
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import {
  synchronizeAccountEmail,
  AccountEmailSynchronizationError,
} from "@/services/server/accountEmailSynchronizationService";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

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

export async function POST(request: Request) {
  try {
    const uid = await requireAuthenticatedUser(request);

    const result = await synchronizeAccountEmail(uid);

    return NextResponse.json(
      {
        success: true,
        data: result,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof ServerAuthenticationError) {
      return errorResponse(
        401,
        "UNAUTHENTICATED",
        "Your authentication session is invalid or expired."
      );
    }

    if (
      error instanceof AccountEmailSynchronizationError
    ) {
      return errorResponse(
        409,
        "EMAIL_SYNCHRONIZATION_CONFLICT",
        error.message
      );
    }

    console.error(
      "Account email synchronization failed.",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Your account email could not be synchronized."
    );
  }
}
