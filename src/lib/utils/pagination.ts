/* =========================================================
   Pagination types
========================================================= */

export interface PaginationResult<T> {
  items: T[];

  page: number;
  pageSize: number;

  totalItems: number;
  totalPages: number;

  firstItem: number;
  lastItem: number;

  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export type PaginationToken =
  | number
  | "start-ellipsis"
  | "end-ellipsis";

/* =========================================================
   Default configuration
========================================================= */

export const DEFAULT_PAGE_SIZE = 5;

export const DEFAULT_PAGE_SIZE_OPTIONS = [
  5,
  10,
  20,
] as const;

/* =========================================================
   Validation
========================================================= */

function assertPositiveInteger(
  value: number,
  label: string
): void {
  if (
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    throw new Error(
      `${label} must be a positive integer.`
    );
  }
}

function assertNonNegativeInteger(
  value: number,
  label: string
): void {
  if (
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new Error(
      `${label} must be a non-negative integer.`
    );
  }
}

/* =========================================================
   Page size validation
========================================================= */

export function isAllowedPageSize(
  value: unknown,
  options: readonly number[] =
    DEFAULT_PAGE_SIZE_OPTIONS
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    options.includes(value)
  );
}

/* =========================================================
   Calculate total pages
========================================================= */

export function getTotalPages(
  totalItems: number,
  pageSize: number
): number {
  assertNonNegativeInteger(
    totalItems,
    "Total items"
  );

  assertPositiveInteger(
    pageSize,
    "Page size"
  );

  return Math.ceil(
    totalItems / pageSize
  );
}

/* =========================================================
   Clamp a requested page

   Empty collections retain page 1 internally,
   while reporting zero available pages.
========================================================= */

export function clampPaginationPage(
  page: number,
  totalPages: number
): number {
  assertPositiveInteger(
    page,
    "Page"
  );

  assertNonNegativeInteger(
    totalPages,
    "Total pages"
  );

  return Math.min(
    page,
    Math.max(1, totalPages)
  );
}

/* =========================================================
   Paginate an existing collection

   Filtering and sorting should occur before
   passing a collection to this utility.

   The original collection is never mutated.
========================================================= */

export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number = DEFAULT_PAGE_SIZE
): PaginationResult<T> {
  const totalItems = items.length;

  const totalPages = getTotalPages(
    totalItems,
    pageSize
  );

  const page = clampPaginationPage(
    requestedPage,
    totalPages
  );

  const startIndex =
    (page - 1) * pageSize;

  const endIndex = Math.min(
    startIndex + pageSize,
    totalItems
  );

  return {
    items: items.slice(
      startIndex,
      endIndex
    ),

    page,
    pageSize,

    totalItems,
    totalPages,

    firstItem:
      totalItems === 0
        ? 0
        : startIndex + 1,

    lastItem: endIndex,

    hasPreviousPage:
      totalPages > 0 && page > 1,

    hasNextPage:
      page < totalPages,
  };
}

/* =========================================================
   Compact pagination navigation

   Examples:

   Page 1 of 26:
   1 2 3 4 5 ... 26

   Page 13 of 26:
   1 ... 12 13 14 ... 26

   Page 26 of 26:
   1 ... 22 23 24 25 26

   Navigation remains compact regardless of
   collection size.
========================================================= */

export function getPaginationTokens(
  requestedPage: number,
  totalPages: number
): PaginationToken[] {
  const page = clampPaginationPage(
    requestedPage,
    totalPages
  );

  if (totalPages === 0) {
    return [];
  }

  if (totalPages <= 7) {
    return Array.from(
      { length: totalPages },
      (_, index) => index + 1
    );
  }

  if (page <= 4) {
    return [
      1,
      2,
      3,
      4,
      5,
      "end-ellipsis",
      totalPages,
    ];
  }

  if (page >= totalPages - 3) {
    return [
      1,
      "start-ellipsis",
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }

  return [
    1,
    "start-ellipsis",
    page - 1,
    page,
    page + 1,
    "end-ellipsis",
    totalPages,
  ];
}