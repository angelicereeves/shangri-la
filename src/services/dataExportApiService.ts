import { auth } from "@/lib/firebase/client";

import {
  dataExportRequestSchema,
  type DataExportRequest,
} from "@/lib/validation/dataExport";

import {
  DATA_EXPORT_LIMITS,
} from "@/config/dataExport";

import type {
  DataExportErrorCode,
} from "@/types/dataExport";

/* =========================================================
   Client Export Errors
========================================================= */

export class DataExportApiError extends Error {
  readonly code: DataExportErrorCode;

  constructor(
    code: DataExportErrorCode,
    message: string
  ) {
    super(message);

    this.name = "DataExportApiError";
    this.code = code;
  }
}

const knownErrorCodes =
  new Set<DataExportErrorCode>([
    "UNAUTHENTICATED",
    "INVALID_REQUEST",
    "PROFILE_NOT_FOUND",
    "EXPORT_LIMIT_EXCEEDED",
    "UNSUPPORTED_DATA",
    "EXPORT_FAILED",
  ]);

/* =========================================================
   Download Contract
========================================================= */

export interface DataExportDownload {
  blob: Blob;
  filename: string;
}

export interface DataExportOptions {
  signal?: AbortSignal;
}

/* =========================================================
   Retrieve Personal Data Export
========================================================= */

export async function requestDataExport(
  expectedUid: string,
  input: DataExportRequest,
  options: DataExportOptions = {}
): Promise<DataExportDownload> {
  const request =
    dataExportRequestSchema.parse(input);

  const user = auth.currentUser;

  if (!user || user.uid !== expectedUid) {
    throw new DataExportApiError(
      "UNAUTHENTICATED",
      "Please sign in before exporting your data."
    );
  }

  function assertCurrentSession() {
    if (
      auth.currentUser !== user ||
      auth.currentUser?.uid !== expectedUid
    ) {
      throw new DataExportApiError(
        "UNAUTHENTICATED",
        "Your authentication session has changed."
      );
    }

    options.signal?.throwIfAborted();
  }

  assertCurrentSession();

  const token = await user.getIdToken(true);

  assertCurrentSession();

  const response = await fetch(
    "/api/account/data/export",
    {
      method: "POST",

      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },

      body: JSON.stringify(request),

      cache: "no-store",

      signal: options.signal,
    }
  );

  assertCurrentSession();

  if (!response.ok) {
    let code: DataExportErrorCode =
      response.status === 401
        ? "UNAUTHENTICATED"
        : "EXPORT_FAILED";

    let message =
      "Your data could not be exported.";

    try {
      const result = await response.json();

      if (
        knownErrorCodes.has(result?.error?.code)
      ) {
        code = result.error.code;
      }

      if (
        typeof result?.error?.message === "string"
      ) {
        message = result.error.message;
      }
    } catch {
      // Preserve the generic error response.
    }

    assertCurrentSession();

    throw new DataExportApiError(
      code,
      message
    );
  }

  const contentType =
    response.headers.get("content-type");

  if (
    !contentType?.toLowerCase()
      .startsWith("application/json")
  ) {
    throw new DataExportApiError(
      "EXPORT_FAILED",
      "The server returned an invalid export format."
    );
  }

  const blob = await response.blob();

  assertCurrentSession();

  if (
    blob.size === 0 ||
    blob.size > DATA_EXPORT_LIMITS.MAX_BYTES
  ) {
    throw new DataExportApiError(
      "EXPORT_FAILED",
      "The downloaded export has an invalid size."
    );
  }

  const disposition =
    response.headers.get("content-disposition");

  const filenameMatch =
    /filename="(shangri-la-export-\d{4}-\d{2}-\d{2}\.json)"/
      .exec(disposition ?? "");

  const filename =
    filenameMatch?.[1] ??
    `shangri-la-export-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;

  return {
    blob,
    filename,
  };
}

/* =========================================================
   Browser Download
========================================================= */

export function downloadDataExport(
  download: DataExportDownload
): void {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined"
  ) {
    throw new DataExportApiError(
      "EXPORT_FAILED",
      "Downloads require a browser."
    );
  }

  const url = URL.createObjectURL(
    download.blob
  );

  const anchor =
    document.createElement("a");

  anchor.href = url;
  anchor.download = download.filename;
  anchor.style.display = "none";

  try {
    document.body.appendChild(anchor);

    anchor.click();
  } finally {
    anchor.remove();

    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

/* =========================================================
   Complete Export Workflow
========================================================= */

export async function exportAndDownloadUserData(
  expectedUid: string,
  request: DataExportRequest,
  options: DataExportOptions = {}
): Promise<void> {
  const user = auth.currentUser;

  const download = await requestDataExport(
    expectedUid,
    request,
    options
  );

  if (
    !user ||
    auth.currentUser !== user ||
    auth.currentUser?.uid !== expectedUid
  ) {
    throw new DataExportApiError(
      "UNAUTHENTICATED",
      "Your authentication session has changed."
    );
  }

  options.signal?.throwIfAborted();

  downloadDataExport(download);
}
