import { describe, expect, it, vi } from "vitest";

import type {
  GrowthPaginationCursor,
} from "@/types/growth/queries";

import {
  isValidGrowthPageSize,
  resolveGrowthPageSize,
  getGrowthQueryLimit,
  assertGrowthCursorCompatibility,
  buildGrowthPage,
  mergeGrowthPageItems,
} from "./pagination";

interface RecordItem {
  id: string;
  title: string;
}

function createRecords(count: number): RecordItem[] {
  return Array.from(
    { length: count },
    (_, index) => ({
      id: "entity-" + (index + 1),
      title: "Record " + (index + 1),
    }),
  );
}

function createCursor(
  entity: RecordItem,
): GrowthPaginationCursor {
  return {
    values: [entity.title],
    documentId: entity.id,
    queryFingerprint: "query-1",
  };
}

describe("Growth page size validation", () => {
  it.each([1, 12, 20, 25, 100])(
    "accepts page size %s",
    (value) => {
      expect(
        isValidGrowthPageSize(value),
      ).toBe(true);
    },
  );

  it.each([
    0,
    -1,
    1.5,
    101,
    NaN,
    Infinity,
    "20",
    null,
    undefined,
    true,
  ])("rejects invalid page size %s", (value) => {
    expect(
      isValidGrowthPageSize(value),
    ).toBe(false);
  });

  it("uses the shared default page size", () => {
    expect(resolveGrowthPageSize()).toBe(20);
  });

  it("supports collection-specific defaults", () => {
    expect(
      resolveGrowthPageSize(undefined, 25),
    ).toBe(25);
  });

  it("uses an explicitly requested page size", () => {
    expect(
      resolveGrowthPageSize(50, 20),
    ).toBe(50);
  });

  it("rejects invalid requested sizes", () => {
    expect(() =>
      resolveGrowthPageSize(101),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });

  it("rejects invalid configured defaults", () => {
    expect(() =>
      resolveGrowthPageSize(undefined, 0),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("adds exactly one lookahead record", () => {
    expect(getGrowthQueryLimit(20)).toBe(21);
    expect(getGrowthQueryLimit(100)).toBe(101);
  });
});

describe("Growth cursor compatibility", () => {
  const cursor = createCursor({
    id: "entity-1",
    title: "Example",
  });

  it("accepts compatible cursors", () => {
    expect(() =>
      assertGrowthCursorCompatibility(
        cursor,
        "query-1",
      ),
    ).not.toThrow();
  });

  it("rejects cursors from incompatible queries", () => {
    expect(() =>
      assertGrowthCursorCompatibility(
        cursor,
        "query-2",
      ),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });
});

describe("Growth page construction", () => {
  it("supports empty pages", () => {
    expect(
      buildGrowthPage([], 20, createCursor),
    ).toEqual({
      items: [],
      hasMore: false,
    });
  });

  it("supports partial final pages", () => {
    const records = createRecords(12);

    expect(
      buildGrowthPage(records, 20, createCursor),
    ).toEqual({
      items: records,
      hasMore: false,
    });
  });

  it("supports exactly full final pages", () => {
    const records = createRecords(20);

    expect(
      buildGrowthPage(records, 20, createCursor),
    ).toEqual({
      items: records,
      hasMore: false,
    });
  });

  it("uses lookahead to identify additional records", () => {
    const page = buildGrowthPage(
      createRecords(21),
      20,
      createCursor,
    );

    expect(page.items).toHaveLength(20);
    expect(page.hasMore).toBe(true);
  });

  it("uses the last visible record for continuation", () => {
    const page = buildGrowthPage(
      createRecords(21),
      20,
      createCursor,
    );

    expect(page.nextCursor?.documentId)
      .toBe("entity-20");
  });

  it("does not create cursors for final pages", () => {
    const factory = vi.fn(createCursor);

    buildGrowthPage(
      createRecords(20),
      20,
      factory,
    );

    expect(factory).not.toHaveBeenCalled();
  });

  it("creates one cursor for continuing pages", () => {
    const factory = vi.fn(createCursor);

    buildGrowthPage(
      createRecords(21),
      20,
      factory,
    );

    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("rejects records beyond the query limit", () => {
    expect(() =>
      buildGrowthPage(
        createRecords(22),
        20,
        createCursor,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("supports the minimum page size", () => {
    const page = buildGrowthPage(
      createRecords(2),
      1,
      createCursor,
    );

    expect(page.items).toHaveLength(1);
    expect(page.nextCursor?.documentId)
      .toBe("entity-1");
  });

  it("supports the maximum page size", () => {
    const page = buildGrowthPage(
      createRecords(101),
      100,
      createCursor,
    );

    expect(page.items).toHaveLength(100);
    expect(page.nextCursor?.documentId)
      .toBe("entity-100");
  });

  it("does not mutate source records", () => {
    const records = Object.freeze(
      createRecords(21),
    );

    const before = [...records];

    buildGrowthPage(
      records,
      20,
      createCursor,
    );

    expect(records).toEqual(before);
  });
});

describe("Growth page merging", () => {
  const first = {
    id: "entity-1",
    title: "First",
  };

  const second = {
    id: "entity-2",
    title: "Second",
  };

  const third = {
    id: "entity-3",
    title: "Third",
  };

  it("supports empty collections", () => {
    expect(
      mergeGrowthPageItems([], []),
    ).toEqual([]);
  });

  it("appends new records", () => {
    expect(
      mergeGrowthPageItems(
        [first],
        [second, third],
      ),
    ).toEqual([first, second, third]);
  });

  it("deduplicates overlapping pages", () => {
    expect(
      mergeGrowthPageItems(
        [first, second],
        [second, third],
      ),
    ).toEqual([first, second, third]);
  });

  it("replaces existing records with incoming versions", () => {
    const updated = {
      ...first,
      title: "Updated",
    };

    expect(
      mergeGrowthPageItems(
        [first, second],
        [updated],
      ),
    ).toEqual([updated, second]);
  });

  it("preserves first observed record positions", () => {
    expect(
      mergeGrowthPageItems(
        [first, second],
        [second, first, third],
      ),
    ).toEqual([first, second, third]);
  });

  it("deduplicates repeated incoming records", () => {
    expect(
      mergeGrowthPageItems(
        [],
        [first, first, second],
      ),
    ).toEqual([first, second]);
  });

  it("does not mutate existing or incoming arrays", () => {
    const existing = Object.freeze([first]);
    const incoming = Object.freeze([second]);

    mergeGrowthPageItems(existing, incoming);

    expect(existing).toEqual([first]);
    expect(incoming).toEqual([second]);
  });

  it("handles large overlapping collections", () => {
    const records = createRecords(10000);

    const merged = mergeGrowthPageItems(
      records.slice(0, 7500),
      records.slice(5000),
    );

    expect(merged).toEqual(records);
  });
});
