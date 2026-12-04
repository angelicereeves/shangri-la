"use client";

import { useId, useMemo } from "react";

import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from "lucide-react";

import {
  DEFAULT_PAGE_SIZE_OPTIONS,
  getPaginationTokens,
  isAllowedPageSize,
  type PaginationResult,
} from "@/lib/utils/pagination";

/* =========================================================
   Component properties
========================================================= */

interface PaginationControlsProps {
  pagination: Omit<PaginationResult<unknown>, "items">;

  locale: string;

  onPageChange: (page: number) => void;

  onPageSizeChange: (pageSize: number) => void;

  pageSizeOptions?: readonly number[];

  itemLabel?: string;

  navigationLabel?: string;
}

/* =========================================================
   Shared button styling
========================================================= */

const BUTTON_CLASS = `
  inline-flex min-h-9 min-w-9
  cursor-pointer items-center justify-center
  gap-1.5 rounded-lg border
  border-primary/15 bg-primary/5
  px-2.5 py-2 text-xs font-medium
  text-muted transition-colors
  hover:border-primary/30
  hover:bg-primary/10
  hover:text-primary
  disabled:cursor-not-allowed
  disabled:opacity-40
  focus-visible:outline-2
  focus-visible:outline-primary
`;

/* =========================================================
   Pagination controls
========================================================= */

export default function PaginationControls({
  pagination,
  locale,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  itemLabel = "items",
  navigationLabel = "Pagination",
}: PaginationControlsProps) {
  const pageSizeId = useId();

  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale),
    [locale]
  );

  const {
    page,
    pageSize,
    totalItems,
    totalPages,
    firstItem,
    lastItem,
    hasPreviousPage,
    hasNextPage,
  } = pagination;

  const tokens = useMemo(
    () => getPaginationTokens(page, totalPages),
    [page, totalPages]
  );

  function handlePageSizeChange(value: string) {
    const nextPageSize = Number(value);

    if (
      !isAllowedPageSize(
        nextPageSize,
        pageSizeOptions
      )
    ) {
      return;
    }

    onPageSizeChange(nextPageSize);
  }

  if (totalItems === 0) {
    return null;
  }

  return (
    <div
      className="
        min-w-0 space-y-4
        rounded-xl border border-primary/15
        bg-primary/5 p-3 sm:p-4
      "
    >
      {/* ================================================
          Results summary and page size
      ================================================ */}

      <div
        className="
          flex flex-wrap items-center
          justify-between gap-3
        "
      >
        <p
          role="status"
          aria-live="polite"
          className="text-xs text-muted sm:text-sm"
        >
          Showing{" "}

          <span className="font-semibold text-primary">
            {numberFormatter.format(firstItem)}
            {"–"}
            {numberFormatter.format(lastItem)}
          </span>

          {" "}of{" "}

          <span className="font-semibold">
            {numberFormatter.format(totalItems)}
          </span>

          {" "}{itemLabel}
        </p>

        <div className="flex items-center gap-2">
          <label
            htmlFor={pageSizeId}
            className="text-xs text-muted"
          >
            Per page
          </label>

          <div className="relative">
            <select
              id={pageSizeId}
              value={pageSize}
              onChange={(event) =>
                handlePageSizeChange(
                  event.target.value
                )
              }
              className="
                min-h-9 cursor-pointer
                appearance-none rounded-lg
                border border-primary/20
                bg-primary/5 py-2 pl-3 pr-8
                text-xs font-medium outline-none
                focus:border-primary
                focus:ring-2 focus:ring-primary/20
              "
            >
              {pageSizeOptions.map((option) => (
                <option
                  key={option}
                  value={option}
                >
                  {numberFormatter.format(option)}
                </option>
              ))}
            </select>

            <ChevronDown
              aria-hidden="true"
              className="
                pointer-events-none absolute
                right-2 top-1/2 h-3.5 w-3.5
                -translate-y-1/2 text-muted
              "
            />
          </div>
        </div>
      </div>

      {/* ================================================
          Page navigation
      ================================================ */}

      {totalPages > 1 && (
        <nav
          aria-label={navigationLabel}
          className="
            flex min-w-0 flex-wrap
            items-center justify-center
            gap-1.5 border-t
            border-primary/10 pt-3
          "
        >
          {/* Previous page */}

          <button
            type="button"
            aria-label="Previous page"
            disabled={!hasPreviousPage}
            onClick={() =>
              onPageChange(page - 1)
            }
            className={BUTTON_CLASS}
          >
            <ChevronLeft
              aria-hidden="true"
              className="h-4 w-4"
            />

            <span className="hidden sm:inline">
              Previous
            </span>
          </button>

          {/* Numbered pages */}

          {tokens.map((token) => {
            if (typeof token !== "number") {
              return (
                <span
                  key={token}
                  aria-hidden="true"
                  className="
                    flex min-h-9 min-w-6
                    items-center justify-center
                    text-xs text-muted
                  "
                >
                  …
                </span>
              );
            }

            const selected = token === page;

            return (
              <button
                key={token}
                type="button"
                aria-label={`Page ${numberFormatter.format(token)}`}
                aria-current={
                  selected ? "page" : undefined
                }
                onClick={() =>
                  onPageChange(token)
                }
                className={`
                  ${BUTTON_CLASS}
                  ${
                    selected
                      ? "border-primary/40 bg-primary/15 font-semibold text-primary"
                      : ""
                  }
                `}
              >
                {numberFormatter.format(token)}
              </button>
            );
          })}

          {/* Next page */}

          <button
            type="button"
            aria-label="Next page"
            disabled={!hasNextPage}
            onClick={() =>
              onPageChange(page + 1)
            }
            className={BUTTON_CLASS}
          >
            <span className="hidden sm:inline">
              Next
            </span>

            <ChevronRight
              aria-hidden="true"
              className="h-4 w-4"
            />
          </button>
        </nav>
      )}

      {/* Page position */}

      {totalPages > 1 && (
        <p className="text-center text-[11px] text-muted">
          Page {numberFormatter.format(page)}
          {" "}of{" "}
          {numberFormatter.format(totalPages)}
        </p>
      )}
    </div>
  );
}