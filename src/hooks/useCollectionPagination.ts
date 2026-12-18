"use client";

import { useState } from "react";

import {
  DEFAULT_PAGE_SIZE,
  isAllowedPageSize,
  paginateItems,
} from "@/lib/utils/pagination";

export function useCollectionPagination<T>(
  items: readonly T[],
  initialPageSize = DEFAULT_PAGE_SIZE,
) {
  const [page, setPage] = useState(1);

  const [pageSize, setPageSize] =
    useState(initialPageSize);

  const pagination = paginateItems(
    items,
    page,
    pageSize,
  );

  // Persist the clamped page so that a later increase
  // in collection size does not restore an obsolete page.
  if (pagination.page !== page) {
    setPage(pagination.page);
  }

  function changePage(nextPage: number) {
    if (
      !Number.isSafeInteger(nextPage) ||
      nextPage < 1
    ) {
      return;
    }

    setPage(
      Math.min(
        nextPage,
        Math.max(1, pagination.totalPages),
      ),
    );
  }

  function changePageSize(nextPageSize: number) {
    if (!isAllowedPageSize(nextPageSize)) {
      return;
    }

    if (nextPageSize === pageSize) {
      return;
    }

    setPageSize(nextPageSize);
    setPage(1);
  }

  function resetPage() {
    setPage(1);
  }

  function revealItem(
    predicate: (item: T) => boolean,
  ): boolean {
    const index = items.findIndex(predicate);

    if (index < 0) {
      return false;
    }

    setPage(
      Math.floor(index / pageSize) + 1,
    );

    return true;
  }

  return {
    pagination,
    changePage,
    changePageSize,
    resetPage,
    revealItem,
  };
}
