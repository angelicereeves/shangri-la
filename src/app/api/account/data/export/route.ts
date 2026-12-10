import {
  requireAuthenticatedUser,
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import { readDataExportRequest } from "@/services/server/readDataExportRequest";

import {
  exportUserData,
} from "@/services/server/userDataExportService";

import {
  DataExportError,
} from "@/features/dataManagement/utils/dataExportError";

import type {
  DataExportErrorCode,
} from "@/types/dataExport";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

/* =========================================================
   Response Configuration
========================================================= */

const responseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
};

const errorStatuses: Record<
  DataExportErrorCode,
  number
> = {
  UNAUTHENTICATED: 401,
  INVALID_REQUEST: 400,
  PROFILE_NOT_FOUND: 404,
  EXPORT_LIMIT_EXCEEDED: 413,
  UNSUPPORTED_DATA: 422,
  EXPORT_FAILED: 500,
};

function errorResponse(
  code: DataExportErrorCode,
  message: string
): Response {
  return Response.json(
    {
      error: {
        code,
        message,
      },
    },
    {
      status: errorStatuses[code],
      headers: responseHeaders,
    }
  );
}

/* =========================================================
   Authenticated Data Export
========================================================= */

export async function POST(
  request: Request
): Promise<Response> {
  try {
    const uid =
      await requireAuthenticatedUser(request);

    const input = await readDataExportRequest(request);
    const result = await exportUserData(uid, input, request.signal);

    const date =
      result.manifest.exportedAt.slice(0, 10);

    const filename =
      `shangri-la-export-${date}.json`;

    return new Response(
      JSON.stringify(result),
      {
        status: 200,

        headers: {
          ...responseHeaders,

          "Content-Type":
            "application/json; charset=utf-8",

          "Content-Disposition":
            `attachment; filename="${filename}"`,
        },
      }
    );
  } catch (error) {
    if (request.signal.aborted) {
      return new Response(null, { status: 499, headers: responseHeaders });
    }

    if (
      error instanceof ServerAuthenticationError
    ) {
      return errorResponse(
        "UNAUTHENTICATED",
        "Please sign in again before exporting your data."
      );
    }

    if (error instanceof DataExportError) {
      return errorResponse(
        error.code,
        error.message
      );
    }

    console.error(
      "Personal data export failed:",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return errorResponse(
      "EXPORT_FAILED",
      "Your data could not be exported. Please try again."
    );
  }
}
