import {
  Timestamp,
  FieldValue,
  GeoPoint,
  DocumentReference,
  Bytes,
} from "firebase/firestore";

/* =========================================================
   Remove undefined values
========================================================= */

function cleanValue(value: unknown): unknown {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (
    value instanceof Date ||
    value instanceof Timestamp ||
    value instanceof FieldValue ||
    value instanceof GeoPoint ||
    value instanceof DocumentReference ||
    value instanceof Bytes
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => cleanValue(item));
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (
      prototype !== Object.prototype &&
      prototype !== null
    ) {
      throw new Error(
        "Unsupported object encountered during Firestore serialization."
      );
    }

    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [
          key,
          cleanValue(item),
        ])
    );
  }

  return value;
}

/* =========================================================
   Prepare a document for Firestore
========================================================= */

export function prepareFirestoreData<T extends object>(
  data: T
): T {
  return cleanValue(data) as T;
}

/* =========================================================
   Estimate serialized document size
========================================================= */

export function estimateDocumentSize(
  data: object
): number {
  const serialized = JSON.stringify(
    prepareFirestoreData(data)
  );

  return new TextEncoder()
    .encode(serialized)
    .byteLength;
}

/* =========================================================
   Conservative document size guard
========================================================= */

export const SAFE_DOCUMENT_SIZE_BYTES =
  500 * 1024;

export function assertDocumentSize(
  data: object,
  maximumBytes = SAFE_DOCUMENT_SIZE_BYTES
): void {
  const size = estimateDocumentSize(data);

  if (size > maximumBytes) {
    throw new Error(
      "This record is too large to save. " +
        "Please reduce the amount of information " +
        "or divide it into smaller records."
    );
  }
}