"use client";

import {
  useCallback,
  useMemo,
  useState,
} from "react";

/* =========================================================
   Hook options
========================================================= */

interface UseProgressiveListOptions {
  initialCount?: number;

  increment?: number;
}

/* =========================================================
   Hook result
========================================================= */

interface UseProgressiveListResult<T> {
  visibleItems: readonly T[];

  visibleCount: number;

  totalCount: number;

  remainingCount: number;

  hasMore: boolean;

  canCollapse: boolean;

  showMore: () => void;

  showLess: () => void;

  reset: () => void;
}

/* =========================================================
   Progressive list hook
========================================================= */

export function useProgressiveList<T>(
  items: readonly T[],
  options: UseProgressiveListOptions = {}
): UseProgressiveListResult<T> {
  const {
    initialCount = 3,
    increment = 3,
  } = options;

  /* =======================================================
     Normalize configuration
  ======================================================= */

  const safeInitialCount =
    Number.isFinite(initialCount)
      ? Math.max(
          1,
          Math.floor(initialCount)
        )
      : 3;

  const safeIncrement =
    Number.isFinite(increment)
      ? Math.max(
          1,
          Math.floor(increment)
        )
      : 3;

  /* =======================================================
     Visible item limit
  ======================================================= */

  const [limit, setLimit] =
    useState(safeInitialCount);

  /* =======================================================
     Derived list state
  ======================================================= */

  const totalCount =
    items.length;

  const visibleCount =
    Math.min(
      limit,
      totalCount
    );

  const remainingCount =
    Math.max(
      0,
      totalCount - visibleCount
    );

  const hasMore =
    remainingCount > 0;

  const canCollapse =
    visibleCount > safeInitialCount;

  const visibleItems = useMemo(
    () =>
      items.slice(
        0,
        visibleCount
      ),
    [
      items,
      visibleCount,
    ]
  );

  /* =======================================================
     Reveal additional items
  ======================================================= */

  const showMore = useCallback(
    () => {
      setLimit(
        (currentLimit) =>
          Math.min(
            currentLimit + safeIncrement,
            totalCount
          )
      );
    },
    [
      safeIncrement,
      totalCount,
    ]
  );

  /* =======================================================
     Collapse to initial item count
  ======================================================= */

  const showLess = useCallback(
    () => {
      setLimit(safeInitialCount);
    },
    [safeInitialCount]
  );

  /* =======================================================
     Reset progressive list
  ======================================================= */

  const reset = useCallback(
    () => {
      setLimit(safeInitialCount);
    },
    [safeInitialCount]
  );

  /* =======================================================
     Result
  ======================================================= */

  return {
    visibleItems,

    visibleCount,

    totalCount,

    remainingCount,

    hasMore,

    canCollapse,

    showMore,

    showLess,

    reset,
  };
}