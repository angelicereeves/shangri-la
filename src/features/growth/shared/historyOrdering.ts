import type {
  ISODateTime,
} from "@/types/common";

import type {
  GrowthHistoricalEvent,
} from "@/types/growth/history";

/* =========================================================
   Deterministic comparison primitives
========================================================= */

function compareNumbers(
  left: number,
  right: number,
): number {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
}

function compareIdentifiers(
  left: string,
  right: string,
): number {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
}

function compareTimestamps(
  left: ISODateTime,
  right: ISODateTime,
): number {
  const leftTime = Date.parse(left);
  const rightTime = Date.parse(right);

  if (
    !Number.isFinite(leftTime) ||
    !Number.isFinite(rightTime)
  ) {
    throw new RangeError(
      "Cannot compare invalid Growth timestamps.",
    );
  }

  return compareNumbers(leftTime, rightTime);
}

/* =========================================================
   Occurrence ordering
========================================================= */

/**
 * Oldest occurrence first.
 *
 * Recording time and identifier provide deterministic
 * tie-breaking.
 *
 * Input timestamps must satisfy the Growth timestamp schema.
 */
export function compareGrowthEventOccurrence(
  left: GrowthHistoricalEvent,
  right: GrowthHistoricalEvent,
): number {
  return (
    compareTimestamps(
      left.occurredAt,
      right.occurredAt,
    ) ||
    compareTimestamps(
      left.recordedAt,
      right.recordedAt,
    ) ||
    compareIdentifiers(left.id, right.id)
  );
}

/* =========================================================
   Recording ordering
========================================================= */

export function compareGrowthEventRecording(
  left: GrowthHistoricalEvent,
  right: GrowthHistoricalEvent,
): number {
  return (
    compareTimestamps(
      left.recordedAt,
      right.recordedAt,
    ) ||
    compareIdentifiers(left.id, right.id)
  );
}

/* =========================================================
   Entity-local sequence ordering
========================================================= */

/**
 * Only valid for events belonging to the same user and
 * authoritative entity history.
 *
 * Callers must also ensure the events originate from
 * the same event stream.
 */
export function compareGrowthEventSequence(
  left: GrowthHistoricalEvent,
  right: GrowthHistoricalEvent,
): number {
  if (
    left.userId !== right.userId ||
    left.entityId !== right.entityId
  ) {
    throw new Error(
      "Cannot compare sequences from different Growth histories.",
    );
  }

  return compareNumbers(
    left.sequence,
    right.sequence,
  );
}

/* =========================================================
   Non-mutating historical sorting
========================================================= */

export function sortGrowthEventsByOccurrence<
  Event extends GrowthHistoricalEvent,
>(
  events: readonly Event[],
): Event[] {
  return [...events].sort(
    compareGrowthEventOccurrence,
  );
}

export function sortGrowthEventsByRecording<
  Event extends GrowthHistoricalEvent,
>(
  events: readonly Event[],
): Event[] {
  return [...events].sort(
    compareGrowthEventRecording,
  );
}
