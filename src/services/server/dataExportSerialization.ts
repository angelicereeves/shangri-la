import {
  Timestamp,
  GeoPoint,
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  DocumentSnapshot,
} from "firebase-admin/firestore";

import type {
  ExportJsonValue,
  ExportJsonObject,
  ExportedTimestamp,
  ExportedDocument,
} from "@/types/dataExport";

import {
  DataExportError,
} from "@/features/dataManagement/utils/dataExportError";

/* =========================================================
   Timestamp Serialization
========================================================= */

export function serializeExportTimestamp(
  timestamp: Timestamp
): ExportedTimestamp {
  return {
    seconds: timestamp.seconds,
    nanoseconds: timestamp.nanoseconds,
    iso: timestamp.toDate().toISOString(),
  };
}

/* =========================================================
   Firestore Value Serialization
========================================================= */

export function serializeExportValue(
  value: unknown,
  depth = 0
): ExportJsonValue {
  if (depth > 100) {
    throw new DataExportError(
      "UNSUPPORTED_DATA",
      "Export data exceeds the supported nesting depth."
    );
  }

  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (Number.isFinite(value)) {
      return value;
    }

    return {
      $type: "number",
      value: String(value),
    };
  }

  if (typeof value === "bigint") {
    return {
      $type: "integer",
      value: value.toString(),
    };
  }

  if (value instanceof Timestamp) {
    return {
      $type: "timestamp",
      ...serializeExportTimestamp(value),
    };
  }

  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) {
      throw new DataExportError(
        "UNSUPPORTED_DATA",
        "An invalid date was encountered."
      );
    }

    return {
      $type: "date",
      iso: value.toISOString(),
    };
  }

  if (value instanceof GeoPoint) {
    return {
      $type: "geopoint",
      latitude: value.latitude,
      longitude: value.longitude,
    };
  }

  if (value instanceof DocumentReference) {
    return {
      $type: "reference",
      path: value.path,
    };
  }

  if (value instanceof Uint8Array) {
    return {
      $type: "bytes",
      encoding: "base64",
      value: Buffer.from(value).toString("base64"),
    };
  }

  if (Array.isArray(value)) {
    return value.map(
      (item) =>
        serializeExportValue(item, depth + 1)
    );
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (
      prototype !== Object.prototype &&
      prototype !== null
    ) {
      throw new DataExportError(
        "UNSUPPORTED_DATA",
        "An unsupported Firestore value was encountered."
      );
    }

    const result: ExportJsonObject =
      Object.create(null);

    for (const [key, item] of Object.entries(value)) {
      result[key] = serializeExportValue(
        item,
        depth + 1
      );
    }

    return result;
  }

  throw new DataExportError(
    "UNSUPPORTED_DATA",
    "An unsupported data value was encountered."
  );
}

/* =========================================================
   Document Serialization
========================================================= */

export function serializeExportDocument(
  snapshot: DocumentSnapshot
): ExportedDocument {
  const data = snapshot.data();

  if (!snapshot.exists || !data) {
    throw new DataExportError(
      "UNSUPPORTED_DATA",
      "An unavailable document was encountered."
    );
  }

  const serialized = serializeExportValue(data);

  if (
    serialized === null ||
    typeof serialized !== "object" ||
    Array.isArray(serialized)
  ) {
    throw new DataExportError(
      "UNSUPPORTED_DATA",
      "A document contains invalid data."
    );
  }

  return {
    id: snapshot.id,
    path: snapshot.ref.path,

    createdAt: snapshot.createTime
      ? serializeExportTimestamp(snapshot.createTime)
      : null,

    updatedAt: snapshot.updateTime
      ? serializeExportTimestamp(snapshot.updateTime)
      : null,

    data: serialized,
  };
}
