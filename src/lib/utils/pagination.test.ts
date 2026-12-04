import {
  describe,
  expect,
  it,
} from "vitest";

import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_PAGE_SIZE_OPTIONS,
  isAllowedPageSize,
  getTotalPages,
  clampPaginationPage,
  paginateItems,
  getPaginationTokens,
} from "./pagination";

/* =========================================================
   Test collections
========================================================= */

function createItems(
  count: number
): number[] {
  return Array.from(
    { length: count },
    (_, index) => index + 1
  );
}

/* =========================================================
   Default configuration
========================================================= */

describe("pagination defaults", () => {
  it("defaults to five items per page", () => {
    expect(DEFAULT_PAGE_SIZE).toBe(5);
  });

  it("provides supported page sizes", () => {
    expect(
      DEFAULT_PAGE_SIZE_OPTIONS
    ).toEqual([5, 10, 20]);
  });
});

/* =========================================================
   Page size validation
========================================================= */

describe("isAllowedPageSize", () => {
  it.each([5, 10, 20])(
    "accepts page size %s",
    (value) => {
      expect(
        isAllowedPageSize(value)
      ).toBe(true);
    }
  );

  it.each([
    0,
    -1,
    1.5,
    100,
    NaN,
    Infinity,
    "5",
    null,
    undefined,
  ])(
    "rejects unsupported page size %s",
    (value) => {
      expect(
        isAllowedPageSize(value)
      ).toBe(false);
    }
  );

  it("supports custom page size options", () => {
    expect(
      isAllowedPageSize(
        25,
        [10, 25, 50]
      )
    ).toBe(true);

    expect(
      isAllowedPageSize(
        5,
        [10, 25, 50]
      )
    ).toBe(false);
  });
});

/* =========================================================
   Total page calculations
========================================================= */

describe("getTotalPages", () => {
  it.each([
    [0, 5, 0],
    [1, 5, 1],
    [5, 5, 1],
    [6, 5, 2],
    [130, 5, 26],
    [130, 10, 13],
    [130, 20, 7],
    [1000, 5, 200],
  ])(
    "calculates %s items at size %s as %s pages",
    (
      totalItems,
      pageSize,
      expected
    ) => {
      expect(
        getTotalPages(
          totalItems,
          pageSize
        )
      ).toBe(expected);
    }
  );

  it.each([
    -1,
    1.5,
    NaN,
    Infinity,
  ])(
    "rejects invalid collection size %s",
    (value) => {
      expect(() =>
        getTotalPages(value, 5)
      ).toThrow();
    }
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
  ])(
    "rejects invalid page size %s",
    (value) => {
      expect(() =>
        getTotalPages(130, value)
      ).toThrow();
    }
  );
});

/* =========================================================
   Page clamping
========================================================= */

describe("clampPaginationPage", () => {
  it("preserves an available page", () => {
    expect(
      clampPaginationPage(5, 26)
    ).toBe(5);
  });

  it("clamps to the last available page", () => {
    expect(
      clampPaginationPage(26, 3)
    ).toBe(3);
  });

  it("uses page one for empty collections", () => {
    expect(
      clampPaginationPage(26, 0)
    ).toBe(1);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
  ])(
    "rejects invalid requested page %s",
    (value) => {
      expect(() =>
        clampPaginationPage(value, 26)
      ).toThrow();
    }
  );

  it("rejects invalid total pages", () => {
    expect(() =>
      clampPaginationPage(1, -1)
    ).toThrow();
  });
});

/* =========================================================
   Collection pagination
========================================================= */

describe("paginateItems", () => {
  it("displays five items by default", () => {
    const result = paginateItems(
      createItems(130),
      1
    );

    expect(result).toEqual({
      items: [1, 2, 3, 4, 5],

      page: 1,
      pageSize: 5,

      totalItems: 130,
      totalPages: 26,

      firstItem: 1,
      lastItem: 5,

      hasPreviousPage: false,
      hasNextPage: true,
    });
  });

  it("returns the correct middle page", () => {
    const result = paginateItems(
      createItems(130),
      13,
      5
    );

    expect(result.items).toEqual([
      61,
      62,
      63,
      64,
      65,
    ]);

    expect(result.firstItem).toBe(61);
    expect(result.lastItem).toBe(65);

    expect(
      result.hasPreviousPage
    ).toBe(true);

    expect(
      result.hasNextPage
    ).toBe(true);
  });

  it("returns the final page", () => {
    const result = paginateItems(
      createItems(130),
      26,
      5
    );

    expect(result.items).toEqual([
      126,
      127,
      128,
      129,
      130,
    ]);

    expect(result.firstItem).toBe(126);
    expect(result.lastItem).toBe(130);

    expect(
      result.hasNextPage
    ).toBe(false);
  });

  it("handles partially filled final pages", () => {
    const result = paginateItems(
      createItems(130),
      7,
      20
    );

    expect(result.items).toHaveLength(10);

    expect(result.firstItem).toBe(121);
    expect(result.lastItem).toBe(130);
    expect(result.totalPages).toBe(7);
  });

  it("handles empty collections", () => {
    expect(
      paginateItems([], 1, 5)
    ).toEqual({
      items: [],

      page: 1,
      pageSize: 5,

      totalItems: 0,
      totalPages: 0,

      firstItem: 0,
      lastItem: 0,

      hasPreviousPage: false,
      hasNextPage: false,
    });
  });

  it("handles collections smaller than one page", () => {
    const result = paginateItems(
      [1, 2, 3],
      1,
      5
    );

    expect(result.items).toEqual([
      1,
      2,
      3,
    ]);

    expect(result.totalPages).toBe(1);

    expect(
      result.hasPreviousPage
    ).toBe(false);

    expect(
      result.hasNextPage
    ).toBe(false);
  });

  it("clamps the page after a collection shrinks", () => {
    const result = paginateItems(
      createItems(12),
      26,
      5
    );

    expect(result.page).toBe(3);

    expect(result.items).toEqual([
      11,
      12,
    ]);
  });

  it("supports larger page sizes", () => {
    const result = paginateItems(
      createItems(130),
      2,
      20
    );

    expect(result.items).toHaveLength(20);
    expect(result.firstItem).toBe(21);
    expect(result.lastItem).toBe(40);
  });

  it("preserves the supplied collection order", () => {
    const result = paginateItems(
      [9, 2, 7, 4, 1],
      2,
      2
    );

    expect(result.items).toEqual([
      7,
      4,
    ]);
  });

  it("does not mutate the original collection", () => {
    const items = Object.freeze(
      createItems(130)
    );

    const result = paginateItems(
      items,
      2,
      5
    );

    result.items.reverse();

    expect(items).toEqual(
      createItems(130)
    );
  });

  it("does not omit or duplicate items across pages", () => {
    const items = createItems(130);

    const collected: number[] = [];

    const totalPages = getTotalPages(
      items.length,
      5
    );

    for (
      let page = 1;
      page <= totalPages;
      page += 1
    ) {
      collected.push(
        ...paginateItems(
          items,
          page,
          5
        ).items
      );
    }

    expect(collected).toEqual(items);
  });
});

/* =========================================================
   Compact page navigation
========================================================= */

describe("getPaginationTokens", () => {
  it("returns no tokens for empty collections", () => {
    expect(
      getPaginationTokens(1, 0)
    ).toEqual([]);
  });

  it("returns one token for a single page", () => {
    expect(
      getPaginationTokens(1, 1)
    ).toEqual([1]);
  });

  it("shows all pages for small collections", () => {
    expect(
      getPaginationTokens(4, 7)
    ).toEqual([
      1,
      2,
      3,
      4,
      5,
      6,
      7,
    ]);
  });

  it("condenses navigation near the beginning", () => {
    expect(
      getPaginationTokens(1, 26)
    ).toEqual([
      1,
      2,
      3,
      4,
      5,
      "end-ellipsis",
      26,
    ]);
  });

  it("condenses navigation in the middle", () => {
    expect(
      getPaginationTokens(13, 26)
    ).toEqual([
      1,
      "start-ellipsis",
      12,
      13,
      14,
      "end-ellipsis",
      26,
    ]);
  });

  it("condenses navigation near the end", () => {
    expect(
      getPaginationTokens(26, 26)
    ).toEqual([
      1,
      "start-ellipsis",
      22,
      23,
      24,
      25,
      26,
    ]);
  });

  it("clamps unavailable requested pages", () => {
    expect(
      getPaginationTokens(100, 26)
    ).toEqual(
      getPaginationTokens(26, 26)
    );
  });

  it("remains compact for very large collections", () => {
    const tokens = getPaginationTokens(
      5000,
      10000
    );

    expect(tokens).toHaveLength(7);
    expect(tokens).toContain(5000);
    expect(tokens).toContain(1);
    expect(tokens).toContain(10000);
  });

  it("always includes the current page", () => {
    for (
      let page = 1;
      page <= 26;
      page += 1
    ) {
      expect(
        getPaginationTokens(page, 26)
      ).toContain(page);
    }
  });

  it("never produces duplicate navigation tokens", () => {
    for (
      let page = 1;
      page <= 26;
      page += 1
    ) {
      const tokens =
        getPaginationTokens(page, 26);

      expect(
        new Set(tokens).size
      ).toBe(tokens.length);
    }
  });
});