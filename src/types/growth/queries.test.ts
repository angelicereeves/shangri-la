import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_SORT_DIRECTIONS,
  GROWTH_FAVORITE_FILTERS,
  GROWTH_SEARCH_MODES,
  GROWTH_COMMON_SORT_FIELDS,
  GROWTH_QUERY_STATUSES,
} from "./queries";

import type {
  GrowthArchiveFilter,
  GrowthOrganizationFilter,
  GrowthTagFilter,
  GrowthCursorValue,
  GrowthPaginationCursor,
  GrowthPaginatedQuery,
  GrowthPage,
  GrowthQueryState,
} from "./queries";

describe("Growth query contracts", () => {
  it("supports both sort directions", () => {
    expect(GROWTH_SORT_DIRECTIONS).toEqual([
      "asc",
      "desc",
    ]);
  });

  it("supports active, archived and combined queries", () => {
    expectTypeOf<GrowthArchiveFilter>()
      .toEqualTypeOf<
        "active" | "archived" | "all"
      >();
  });

  it("defines explicit favorite filters", () => {
    expect(GROWTH_FAVORITE_FILTERS).toEqual([
      "all",
      "favorites",
      "non-favorites",
    ]);
  });

  it("supports exact and prefix search", () => {
    expect(GROWTH_SEARCH_MODES).toEqual([
      "exact",
      "prefix",
    ]);
  });

  it("defines unique common sort fields", () => {
    expect(
      new Set(GROWTH_COMMON_SORT_FIELDS).size,
    ).toBe(GROWTH_COMMON_SORT_FIELDS.length);
  });

  it("requires explicit descendant filtering", () => {
    expectTypeOf<
      GrowthOrganizationFilter["includeDescendants"]
    >().toEqualTypeOf<boolean>();
  });

  it("supports single-tag filtering", () => {
    expectTypeOf<GrowthTagFilter>()
      .toEqualTypeOf<{
        readonly tagId: string;
      }>();
  });

  it("uses serializable cursor values", () => {
    expectTypeOf<GrowthCursorValue>()
      .toEqualTypeOf<
        string | number | boolean | null
      >();
  });

  it("requires a document identifier and query fingerprint", () => {
    expectTypeOf<
      GrowthPaginationCursor["documentId"]
    >().toEqualTypeOf<string>();

    expectTypeOf<
      GrowthPaginationCursor["queryFingerprint"]
    >().toEqualTypeOf<string>();
  });

  it("supports domain-specific filters and sorting", () => {
    type PracticeQuery = GrowthPaginatedQuery<
      { skillId?: string },
      "startedAt" | "durationSeconds"
    >;

    expectTypeOf<PracticeQuery["filters"]>()
      .toEqualTypeOf<{ skillId?: string }>();

    expectTypeOf<PracticeQuery["sort"]["field"]>()
      .toEqualTypeOf<
        "startedAt" | "durationSeconds"
      >();
  });

  it("requires a cursor when more records exist", () => {
    const verify = () => {
      // @ts-expect-error A continuation cursor is required.
      const page: GrowthPage<string> = {
        items: ["entity-1"],
        hasMore: true,
      };

      return page;
    };

    expect(typeof verify).toBe("function");
  });

  it("rejects cursors on completed pages", () => {
    const verify = () => {
      // @ts-expect-error Completed pages cannot continue.
      const page: GrowthPage<string> = {
        items: [],
        hasMore: false,
        nextCursor: {
          values: [],
          documentId: "entity-1",
          queryFingerprint: "query-1",
        },
      };

      return page;
    };

    expect(typeof verify).toBe("function");
  });

  it("defines query loading states", () => {
    expect(GROWTH_QUERY_STATUSES).toEqual([
      "idle",
      "loading",
      "success",
      "error",
    ]);
  });

  it("distinguishes refresh and continuation loading", () => {
    expectTypeOf<
      GrowthQueryState<string>["isRefreshing"]
    >().toEqualTypeOf<boolean>();

    expectTypeOf<
      GrowthQueryState<string>["isLoadingMore"]
    >().toEqualTypeOf<boolean>();
  });

  it("supports preserving loaded records after errors", () => {
    const state: GrowthQueryState<string> = {
      items: ["entity-1"],
      status: "error",
      isRefreshing: false,
      isLoadingMore: false,
      hasMore: true,
      nextCursor: {
        values: [],
        documentId: "entity-1",
        queryFingerprint: "query-1",
      },
      error: {
        message: "Unable to load more records.",
        retryable: true,
      },
    };

    expect(state.items).toEqual(["entity-1"]);
    expect(state.error?.retryable).toBe(true);
  });
});
