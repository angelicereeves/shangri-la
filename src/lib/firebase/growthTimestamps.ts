import { z } from "zod";

import type {
  ISODateTime,
} from "@/types/common";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Timestamp validation
========================================================= */

export const growthTimestampInputSchema =
  z.iso.datetime({
    offset: true,
    precision: 3,
  }).refine(
    (value) => Number.isFinite(Date.parse(value)),
    "Invalid Growth timestamp.",
  );

const CANONICAL_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isCanonicalGrowthTimestamp(
  value: unknown,
): value is ISODateTime {
  if (
    typeof value !== "string" ||
    !CANONICAL_TIMESTAMP_PATTERN.test(value) ||
    value.startsWith("0000-")
  ) {
    return false;
  }

  const milliseconds = Date.parse(value);

  if (!Number.isFinite(milliseconds)) {
    return false;
  }

  return (
    new Date(milliseconds).toISOString() === value
  );
}

export const growthCanonicalTimestampSchema =
  z.string().refine(
    isCanonicalGrowthTimestamp,
    "Expected a canonical UTC Growth timestamp.",
  );

/* =========================================================
   Timestamp normalization
========================================================= */

export function normalizeGrowthTimestamp(
  value: unknown,
): ISODateTime {
  const parsed =
    growthTimestampInputSchema.safeParse(value);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth timestamp.",
    );
  }

  const normalized =
    new Date(parsed.data).toISOString();

  if (!isCanonicalGrowthTimestamp(normalized)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Growth timestamp is outside the supported range.",
    );
  }

  return normalized;
}

/* =========================================================
   Trusted timestamp generation
========================================================= */

export function currentGrowthTimestamp(
  now: Date = new Date(),
): ISODateTime {
  if (
    !(now instanceof Date) ||
    !Number.isFinite(now.getTime())
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth clock value.",
    );
  }

  const timestamp = now.toISOString();

  if (!isCanonicalGrowthTimestamp(timestamp)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth clock value is outside the supported range.",
    );
  }

  return timestamp;
}

/* =========================================================
   Stored timestamp integrity
========================================================= */

export function assertCanonicalGrowthTimestamp(
  value: unknown,
): asserts value is ISODateTime {
  if (!isCanonicalGrowthTimestamp(value)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored Growth timestamp is not canonical.",
    );
  }
}

/* =========================================================
   Chronological comparisons
========================================================= */

export function compareGrowthTimestamps(
  first: ISODateTime,
  second: ISODateTime,
): -1 | 0 | 1 {
  assertCanonicalGrowthTimestamp(first);
  assertCanonicalGrowthTimestamp(second);

  if (first < second) {
    return -1;
  }

  if (first > second) {
    return 1;
  }

  return 0;
}

export function growthTimestampMilliseconds(
  value: ISODateTime,
): number {
  assertCanonicalGrowthTimestamp(value);

  return Date.parse(value);
}

export function growthElapsedMilliseconds(
  startedAt: ISODateTime,
  endedAt: ISODateTime,
): number {
  const start =
    growthTimestampMilliseconds(startedAt);

  const end =
    growthTimestampMilliseconds(endedAt);

  if (end < start) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "The ending timestamp precedes the starting timestamp.",
    );
  }

  return end - start;
}
