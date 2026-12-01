import { Timestamp } from "firebase/firestore";

import type { ISODateTime } from "@/types/common";

export function toISOString(
  value: unknown
): ISODateTime {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }

  if (
    value instanceof Date &&
    !Number.isNaN(value.getTime())
  ) {
    return value.toISOString();
  }

  if (typeof value === "string") {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }

  throw new Error("Invalid timestamp value.");
}

export function toOptionalISOString(
  value: unknown
): ISODateTime | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return toISOString(value);
}

export function toFirestoreTimestamp(
  value: ISODateTime
): Timestamp {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid ISO date string.");
  }

  return Timestamp.fromDate(date);
}

export function currentISOString(): ISODateTime {
  return new Date().toISOString();
}