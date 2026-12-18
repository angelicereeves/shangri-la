import type {
  DateKey,
} from "@/types/common";

import type {
  GrowthEntityId,
  GrowthOrganizationReference,
} from "./common";

import type {
  GrowthArchiveState,
} from "./lifecycle";

/* =========================================================
   Query direction
========================================================= */

export const GROWTH_SORT_DIRECTIONS = [
  "asc",
  "desc",
] as const;

export type GrowthSortDirection =
  (typeof GROWTH_SORT_DIRECTIONS)[number];

/* =========================================================
   Archive filters
========================================================= */

export type GrowthArchiveFilter =
  | GrowthArchiveState
  | "all";

/* =========================================================
   Favorite filters
========================================================= */

export const GROWTH_FAVORITE_FILTERS = [
  "all",
  "favorites",
  "non-favorites",
] as const;

export type GrowthFavoriteFilter =
  (typeof GROWTH_FAVORITE_FILTERS)[number];

/* =========================================================
   Search contracts
========================================================= */

export const GROWTH_SEARCH_MODES = [
  "exact",
  "prefix",
] as const;

export type GrowthSearchMode =
  (typeof GROWTH_SEARCH_MODES)[number];

export interface GrowthSearchQuery {
  readonly text: string;

  readonly mode: GrowthSearchMode;
}

/* =========================================================
   Organization filters
========================================================= */

export interface GrowthOrganizationFilter {
  readonly reference: GrowthOrganizationReference;

  readonly includeDescendants: boolean;
}

/* =========================================================
   Tag filters
========================================================= */

/**
 * Initially supports a single selected tag.
 *
 * Multi-tag filtering requires explicit query support.
 */
export interface GrowthTagFilter {
  readonly tagId: GrowthEntityId;
}

/* =========================================================
   Regional date-range filters
========================================================= */

export interface GrowthDateRangeFilter {
  readonly startDate: DateKey;

  readonly endDate: DateKey;
}

/* =========================================================
   Composable query filters
========================================================= */

export interface GrowthArchiveQueryFields {
  readonly archive?: GrowthArchiveFilter;
}

export interface GrowthFavoriteQueryFields {
  readonly favorite?: GrowthFavoriteFilter;
}

export interface GrowthOrganizationQueryFields {
  readonly organization?: GrowthOrganizationFilter;

  readonly tag?: GrowthTagFilter;
}

export interface GrowthSearchQueryFields {
  readonly search?: GrowthSearchQuery;
}

export interface GrowthDateQueryFields {
  readonly dateRange?: GrowthDateRangeFilter;
}

export interface GrowthParentQueryFields {
  readonly parentId: GrowthEntityId;
}

/* =========================================================
   Common sorting fields
========================================================= */

export const GROWTH_COMMON_SORT_FIELDS = [
  "createdAt",
  "updatedAt",
  "normalizedTitle",
  "order",
] as const;

export type GrowthCommonSortField =
  (typeof GROWTH_COMMON_SORT_FIELDS)[number];

/* =========================================================
   Typed sorting
========================================================= */

export interface GrowthSort<
  Field extends string = GrowthCommonSortField,
> {
  readonly field: Field;

  readonly direction: GrowthSortDirection;
}

/* =========================================================
   Serializable cursor values
========================================================= */

/**
 * Domain-specific query implementations must validate
 * cursor values against the actual ordering fields.
 */
export type GrowthCursorValue =
  | string
  | number
  | boolean
  | null;

/* =========================================================
   Pagination cursor
========================================================= */

/**
 * Values correspond to the explicit ordered fields.
 * documentId provides the final ordering tie-breaker.
 *
 * The query fingerprint prevents cursor reuse with
 * incompatible filters or ordering.
 */
export interface GrowthPaginationCursor {
  readonly values: readonly GrowthCursorValue[];

  readonly documentId: GrowthEntityId;

  readonly queryFingerprint: string;
}

/* =========================================================
   Pagination request
========================================================= */

export interface GrowthPaginationRequest {
  readonly pageSize?: number;

  readonly cursor?: GrowthPaginationCursor;
}

/* =========================================================
   Pagination response
========================================================= */

export type GrowthPage<Entity> =
  | {
      readonly items: readonly Entity[];

      readonly hasMore: true;

      readonly nextCursor: GrowthPaginationCursor;
    }
  | {
      readonly items: readonly Entity[];

      readonly hasMore: false;

      readonly nextCursor?: never;
    };

/* =========================================================
   Query request foundation
========================================================= */

export interface GrowthPaginatedQuery<
  Filters,
  SortField extends string,
> extends GrowthPaginationRequest {
  readonly filters: Filters;

  readonly sort: GrowthSort<SortField>;
}

/* =========================================================
   Query status
========================================================= */

export const GROWTH_QUERY_STATUSES = [
  "idle",
  "loading",
  "success",
  "error",
] as const;

export type GrowthQueryStatus =
  (typeof GROWTH_QUERY_STATUSES)[number];

/* =========================================================
   Query error
========================================================= */

export interface GrowthQueryError {
  readonly message: string;

  readonly retryable: boolean;
}

/* =========================================================
   Client query state
========================================================= */

export interface GrowthQueryState<Entity> {
  readonly items: readonly Entity[];

  readonly status: GrowthQueryStatus;

  readonly isRefreshing: boolean;

  readonly isLoadingMore: boolean;

  readonly hasMore: boolean;

  readonly nextCursor?: GrowthPaginationCursor;

  readonly error?: GrowthQueryError;
}
