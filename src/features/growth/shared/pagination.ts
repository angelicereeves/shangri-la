import {
  GROWTH_PAGINATION,
} from "@/config/growth";

import type {
  GrowthEntityId,
} from "@/types/growth/common";

import type {
  GrowthPage,
  GrowthPaginationCursor,
} from "@/types/growth/queries";

import {
  GrowthDomainError,
} from "./mutationError";

/* =========================================================
   Page size validation
========================================================= */

export function isValidGrowthPageSize(
  value: unknown,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= GROWTH_PAGINATION.maximumPageSize
  );
}

/* =========================================================
   Page size resolution
========================================================= */

export function resolveGrowthPageSize(
  requestedPageSize?: number,
  defaultPageSize: number =
    GROWTH_PAGINATION.defaultPageSize,
): number {
  if (!isValidGrowthPageSize(defaultPageSize)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The configured page size is invalid.",
    );
  }

  if (requestedPageSize === undefined) {
    return defaultPageSize;
  }

  if (!isValidGrowthPageSize(requestedPageSize)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "The requested page size is invalid.",
    );
  }

  return requestedPageSize;
}

/* =========================================================
   Firestore query limit
========================================================= */

export function getGrowthQueryLimit(
  pageSize: number,
): number {
  const validatedPageSize =
    resolveGrowthPageSize(pageSize);

  return (
    validatedPageSize +
    GROWTH_PAGINATION.lookaheadCount
  );
}

/* =========================================================
   Cursor compatibility
========================================================= */

export function assertGrowthCursorCompatibility(
  cursor: GrowthPaginationCursor,
  queryFingerprint: string,
): void {
  if (
    cursor.queryFingerprint !== queryFingerprint
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "The pagination cursor does not match the query.",
    );
  }
}

/* =========================================================
   Page construction
========================================================= */

/**
 * Records must already be ordered according to the
 * authoritative database query.
 *
 * The cursor factory must use the final visible record.
 */
export function buildGrowthPage<Entity>(
  records: readonly Entity[],
  pageSize: number,
  createCursor: (
    entity: Entity,
  ) => GrowthPaginationCursor,
): GrowthPage<Entity> {
  const validatedPageSize =
    resolveGrowthPageSize(pageSize);

  if (
    records.length >
    getGrowthQueryLimit(validatedPageSize)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The query exceeded its configured limit.",
    );
  }

  const items = records.slice(
    0,
    validatedPageSize,
  );

  if (records.length <= validatedPageSize) {
    return {
      items,
      hasMore: false,
    };
  }

  const lastVisible = items[items.length - 1];

  return {
    items,
    hasMore: true,
    nextCursor: createCursor(lastVisible),
  };
}

/* =========================================================
   Page merging
========================================================= */

/**
 * Preserves the first observed position of each entity.
 *
 * Incoming records replace existing records with the same
 * identifier. The caller must reject stale responses
 * before merging.
 *
 * This function does not restore global database ordering
 * if records change between page requests.
 */
export function mergeGrowthPageItems<
  Entity extends { id: GrowthEntityId },
>(
  existing: readonly Entity[],
  incoming: readonly Entity[],
): Entity[] {
  const records = new Map<GrowthEntityId, Entity>();

  for (const entity of existing) {
    records.set(entity.id, entity);
  }

  for (const entity of incoming) {
    records.set(entity.id, entity);
  }

  return [...records.values()];
}
