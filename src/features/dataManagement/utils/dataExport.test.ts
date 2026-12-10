import {
  describe,
  expect,
  it,
} from "vitest";

import {
  DATA_EXPORT_CATEGORIES,
  DATA_EXPORT_CATEGORY_IDS,
  DATA_EXPORT_LIMITS,
  DATA_EXPORT_SCHEMA_VERSION,
} from "@/config/dataExport";

import {
  dataExportRequestSchema,
} from "@/lib/validation/dataExport";

import {
  resolveExportCategories,
} from "./resolveExportCategories";

/* =========================================================
   Configuration
========================================================= */

describe("data export configuration", () => {
  it("uses schema version one", () => {
    expect(DATA_EXPORT_SCHEMA_VERSION).toBe(1);
  });

  it("registers every supported category", () => {
    expect(
      Object.keys(DATA_EXPORT_CATEGORIES)
    ).toEqual([...DATA_EXPORT_CATEGORY_IDS]);
  });

  it("registers unique categories", () => {
    expect(
      new Set(DATA_EXPORT_CATEGORY_IDS).size
    ).toBe(DATA_EXPORT_CATEGORY_IDS.length);
  });

  it("assigns each collection to only one category", () => {
    const collections = Object.values(
      DATA_EXPORT_CATEGORIES
    ).flatMap(
      (category) => [...category.collections]
    );

    expect(new Set(collections).size).toBe(
      collections.length
    );
  });

  it("includes the profile in exactly one category", () => {
    const categories = Object.values(
      DATA_EXPORT_CATEGORIES
    ).filter(
      (category) => category.includeProfile
    );

    expect(categories).toHaveLength(1);
  });

  it.each([
    "habitDeletionLocks",
    "habitMetadata",
    "scheduleMetadata",
    "connections",
    "resources",
    "exercises",
    "journalPrompts",
  ])("excludes internal or shared collection %s", (name) => {
    const collections: string[] = Object.values(
      DATA_EXPORT_CATEGORIES
    ).flatMap(
      (category) => [...category.collections]
    );

    expect(collections).not.toContain(name);
  });

  it("uses positive integer export limits", () => {
    for (const limit of Object.values(
      DATA_EXPORT_LIMITS
    )) {
      expect(Number.isInteger(limit)).toBe(true);
      expect(limit).toBeGreaterThan(0);
    }
  });

  it("keeps the page size below the document limit", () => {
    expect(DATA_EXPORT_LIMITS.PAGE_SIZE)
      .toBeLessThan(DATA_EXPORT_LIMITS.MAX_DOCUMENTS);
  });
});

/* =========================================================
   Request Validation
========================================================= */

describe("data export request validation", () => {
  it("accepts a complete supported-data export", () => {
    expect(
      dataExportRequestSchema.safeParse({
        scope: "all",
      }).success
    ).toBe(true);
  });

  it.each(DATA_EXPORT_CATEGORY_IDS)(
    "accepts selected category %s",
    (category) => {
      expect(
        dataExportRequestSchema.safeParse({
          scope: "selected",
          categories: [category],
        }).success
      ).toBe(true);
    }
  );

  it("accepts every supported category", () => {
    expect(
      dataExportRequestSchema.safeParse({
        scope: "selected",
        categories: [...DATA_EXPORT_CATEGORY_IDS],
      }).success
    ).toBe(true);
  });

  it.each([
    null,
    undefined,
    {},
    [],
    { scope: "unknown" },
    { scope: "selected" },
    { scope: "selected", categories: [] },
    { scope: "selected", categories: ["unknown"] },
    { scope: "selected", categories: ["goals"] },
    { scope: "selected", categories: ["journal", "journal"] },
    { scope: "selected", categories: "journal" },
    { scope: "all", categories: ["journal"] },
    { scope: "all", uid: "another-user" },
    { scope: "all", userId: "another-user" },
    { scope: "all", collections: ["users"] },
    { scope: "all", path: "users/another-user" },
    {
      scope: "selected",
      categories: ["journal"],
      uid: "another-user",
    },
    {
      scope: "selected",
      categories: ["../../users"],
    },
  ])("rejects invalid request %#", (request) => {
    expect(
      dataExportRequestSchema.safeParse(request).success
    ).toBe(false);
  });
});

/* =========================================================
   Category Resolution
========================================================= */

describe("resolveExportCategories", () => {
  it("resolves all supported categories", () => {
    expect(
      resolveExportCategories({
        scope: "all",
      })
    ).toEqual([...DATA_EXPORT_CATEGORY_IDS]);
  });

  it("returns categories in canonical order", () => {
    expect(
      resolveExportCategories({
        scope: "selected",
        categories: ["journal", "profile", "habits"],
      })
    ).toEqual([
      "profile",
      "habits",
      "journal",
    ]);
  });

  it("preserves a single category selection", () => {
    expect(
      resolveExportCategories({
        scope: "selected",
        categories: ["journal"],
      })
    ).toEqual(["journal"]);
  });

  it("does not mutate the input request", () => {
    const request = Object.freeze({
      scope: "selected",
      categories: Object.freeze([
        "journal",
        "profile",
      ]),
    });

    resolveExportCategories(request);

    expect(request.categories).toEqual([
      "journal",
      "profile",
    ]);
  });

  it("returns independent arrays", () => {
    const first = resolveExportCategories({
      scope: "all",
    });

    first.pop();

    expect(
      resolveExportCategories({
        scope: "all",
      })
    ).toEqual([...DATA_EXPORT_CATEGORY_IDS]);
  });

  it("rejects invalid requests", () => {
    expect(() =>
      resolveExportCategories({
        scope: "all",
        uid: "another-user",
      })
    ).toThrow();
  });
});
