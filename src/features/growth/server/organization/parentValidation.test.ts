import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("./hierarchyResolution", () => ({
  resolveGrowthDomainHierarchy: vi.fn(),
  resolveGrowthCategoryHierarchy: vi.fn(),
}));

import type {
  DocumentReference,
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
} from "./entityConstruction";

import {
  resolveGrowthDomainHierarchy,
  resolveGrowthCategoryHierarchy,
  type GrowthResolvedDomainHierarchy,
  type GrowthResolvedCategoryHierarchy,
  type GrowthResolvedSubcategoryHierarchy,
} from "./hierarchyResolution";

import {
  assertGrowthHierarchyAvailable,
  assertGrowthAncestorsAvailable,
  resolveGrowthCategoryParent,
  resolveGrowthSubcategoryParent,
} from "./parentValidation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthArchivableFields,
} from "@/types/growth/common";

import type {
  GrowthDocumentLoadingContext,
} from "./documentLoadingContracts";

/* =========================================================
   Fixtures
========================================================= */

const TIMESTAMP =
  "2026-12-13T12:00:00.000Z";

const USER_ID = "user-1";

const domain = createGrowthDomainCandidate(
  {
    userId: USER_ID,
    generatedEntityId: "domain-1",
    timestamp: TIMESTAMP,
  },
  {
    name: "Professional Development",
    order: 0,
  },
).entity;

const category = createGrowthCategoryCandidate(
  {
    userId: USER_ID,
    generatedEntityId: "category-1",
    timestamp: TIMESTAMP,
  },
  {
    name: "Programming",
    domainId: domain.id,
    order: 0,
  },
).entity;

const subcategory =
  createGrowthSubcategoryCandidate(
    {
      userId: USER_ID,
      generatedEntityId: "subcategory-1",
      timestamp: TIMESTAMP,
    },
    {
      name: "TypeScript",
      categoryId: category.id,
      order: 0,
    },
  ).entity;

function loaded<
  Entity extends GrowthArchivableFields & {
    readonly id: string;
  },
>(
  entity: Readonly<Entity>,
  archived: boolean,
) {
  const result: Entity = {
    ...entity,
  };

  if (archived) {
    result.archivedAt = TIMESTAMP;
  } else {
    delete result.archivedAt;
  }

  return {
    entity: result,

    reference: {
      id: entity.id,
    } as DocumentReference,
  };
}

function domainHierarchy(
  archived = false,
): GrowthResolvedDomainHierarchy {
  return {
    kind: "domain",

    domain: loaded(
      domain,
      archived,
    ),
  };
}

function categoryHierarchy(
  domainArchived = false,
  categoryArchived = false,
): GrowthResolvedCategoryHierarchy {
  return {
    kind: "category",

    domain: loaded(
      domain,
      domainArchived,
    ),

    category: loaded(
      category,
      categoryArchived,
    ),
  };
}

function subcategoryHierarchy(
  domainArchived = false,
  categoryArchived = false,
  subcategoryArchived = false,
): GrowthResolvedSubcategoryHierarchy {
  return {
    kind: "subcategory",

    domain: loaded(
      domain,
      domainArchived,
    ),

    category: loaded(
      category,
      categoryArchived,
    ),

    subcategory: loaded(
      subcategory,
      subcategoryArchived,
    ),
  };
}

const transaction = {
  get: vi.fn(),
  create: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

const context: GrowthDocumentLoadingContext = {
  userId: USER_ID,

  database: {} as Firestore,

  transaction:
    transaction as unknown as Transaction,
};

const domainResolver =
  vi.mocked(resolveGrowthDomainHierarchy);

const categoryResolver =
  vi.mocked(resolveGrowthCategoryHierarchy);

beforeEach(() => {
  vi.resetAllMocks();

  domainResolver.mockResolvedValue(
    domainHierarchy(),
  );

  categoryResolver.mockResolvedValue(
    categoryHierarchy(),
  );
});

/* =========================================================
   Complete hierarchy availability assertions
========================================================= */

describe("complete hierarchy availability", () => {
  it.each([
    false,
    true,
  ])(
    "enforces domain archived=%s",
    (archived) => {
      const action = () =>
        assertGrowthHierarchyAvailable(
          domainHierarchy(archived),
        );

      if (archived) {
        expect(action).toThrow(
          expect.objectContaining({
            code: "REFERENCE_ARCHIVED",
          }),
        );
      } else {
        expect(action).not.toThrow();
      }
    },
  );

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    "enforces category hierarchy domain=%s category=%s",
    (
      domainArchived,
      categoryArchived,
    ) => {
      const action = () =>
        assertGrowthHierarchyAvailable(
          categoryHierarchy(
            domainArchived,
            categoryArchived,
          ),
        );

      if (
        domainArchived ||
        categoryArchived
      ) {
        expect(action).toThrow(
          expect.objectContaining({
            code: "REFERENCE_ARCHIVED",
          }),
        );
      } else {
        expect(action).not.toThrow();
      }
    },
  );

  it.each([
    [false, false, false],
    [false, false, true],
    [false, true, false],
    [false, true, true],
    [true, false, false],
    [true, false, true],
    [true, true, false],
    [true, true, true],
  ])(
    "enforces subcategory hierarchy domain=%s category=%s subcategory=%s",
    (
      domainArchived,
      categoryArchived,
      subcategoryArchived,
    ) => {
      const action = () =>
        assertGrowthHierarchyAvailable(
          subcategoryHierarchy(
            domainArchived,
            categoryArchived,
            subcategoryArchived,
          ),
        );

      if (
        domainArchived ||
        categoryArchived ||
        subcategoryArchived
      ) {
        expect(action).toThrow(
          expect.objectContaining({
            code: "REFERENCE_ARCHIVED",
          }),
        );
      } else {
        expect(action).not.toThrow();
      }
    },
  );
});

/* =========================================================
   Ancestor-only availability assertions
========================================================= */

describe("ancestor-only availability", () => {
  it.each([
    false,
    true,
  ])(
    "allows domain archived=%s because it has no ancestors",
    (archived) => {
      expect(() =>
        assertGrowthAncestorsAvailable(
          domainHierarchy(archived),
        ),
      ).not.toThrow();
    },
  );

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    "checks category ancestors domain=%s category=%s",
    (
      domainArchived,
      categoryArchived,
    ) => {
      const action = () =>
        assertGrowthAncestorsAvailable(
          categoryHierarchy(
            domainArchived,
            categoryArchived,
          ),
        );

      if (domainArchived) {
        expect(action).toThrow(
          expect.objectContaining({
            code: "REFERENCE_ARCHIVED",
          }),
        );
      } else {
        expect(action).not.toThrow();
      }
    },
  );

  it.each([
    [false, false, false],
    [false, false, true],
    [false, true, false],
    [false, true, true],
    [true, false, false],
    [true, false, true],
    [true, true, false],
    [true, true, true],
  ])(
    "checks subcategory ancestors domain=%s category=%s subcategory=%s",
    (
      domainArchived,
      categoryArchived,
      subcategoryArchived,
    ) => {
      const action = () =>
        assertGrowthAncestorsAvailable(
          subcategoryHierarchy(
            domainArchived,
            categoryArchived,
            subcategoryArchived,
          ),
        );

      if (
        domainArchived ||
        categoryArchived
      ) {
        expect(action).toThrow(
          expect.objectContaining({
            code: "REFERENCE_ARCHIVED",
          }),
        );
      } else {
        expect(action).not.toThrow();
      }
    },
  );
});

/* =========================================================
   Category destination validation
========================================================= */

describe("category destination validation", () => {
  it("returns an available authoritative domain", async () => {
    const hierarchy = domainHierarchy();

    domainResolver.mockResolvedValueOnce(
      hierarchy,
    );

    const result =
      await resolveGrowthCategoryParent(
        context,
        domain.id,
      );

    expect(result).toBe(hierarchy);
  });

  it("uses the supplied transaction context", async () => {
    await resolveGrowthCategoryParent(
      context,
      domain.id,
    );

    expect(
      domainResolver.mock.calls[0][0],
    ).toBe(context);
  });

  it("loads the requested domain as a reference", async () => {
    await resolveGrowthCategoryParent(
      context,
      domain.id,
    );

    expect(
      domainResolver,
    ).toHaveBeenCalledExactlyOnceWith(
      context,
      {
        entityId: domain.id,

        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    );
  });

  it("rejects an archived destination domain", async () => {
    domainResolver.mockResolvedValueOnce(
      domainHierarchy(true),
    );

    await expect(
      resolveGrowthCategoryParent(
        context,
        domain.id,
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });
  });

  it.each([
    "REFERENCE_NOT_FOUND",
    "INTEGRITY_ERROR",
    "TEMPORARILY_UNAVAILABLE",
  ] as const)(
    "preserves resolver error %s",
    async (code) => {
      const error = new GrowthDomainError(
        code,
        "Destination resolution failed.",
      );

      domainResolver.mockRejectedValueOnce(
        error,
      );

      await expect(
        resolveGrowthCategoryParent(
          context,
          domain.id,
        ),
      ).rejects.toBe(error);
    },
  );

  it("does not resolve an unrelated category", async () => {
    await resolveGrowthCategoryParent(
      context,
      domain.id,
    );

    expect(
      categoryResolver,
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Subcategory destination validation
========================================================= */

describe("subcategory destination validation", () => {
  it("returns an available authoritative category hierarchy", async () => {
    const hierarchy =
      categoryHierarchy();

    categoryResolver.mockResolvedValueOnce(
      hierarchy,
    );

    const result =
      await resolveGrowthSubcategoryParent(
        context,
        category.id,
      );

    expect(result).toBe(hierarchy);
  });

  it("uses the supplied transaction context", async () => {
    await resolveGrowthSubcategoryParent(
      context,
      category.id,
    );

    expect(
      categoryResolver.mock.calls[0][0],
    ).toBe(context);
  });

  it("loads the requested category as a reference", async () => {
    await resolveGrowthSubcategoryParent(
      context,
      category.id,
    );

    expect(
      categoryResolver,
    ).toHaveBeenCalledExactlyOnceWith(
      context,
      {
        entityId: category.id,

        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    );
  });

  it.each([
    [false, true],
    [true, false],
    [true, true],
  ])(
    "rejects unavailable destination domain=%s category=%s",
    async (
      domainArchived,
      categoryArchived,
    ) => {
      categoryResolver.mockResolvedValueOnce(
        categoryHierarchy(
          domainArchived,
          categoryArchived,
        ),
      );

      await expect(
        resolveGrowthSubcategoryParent(
          context,
          category.id,
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });
    },
  );

  it.each([
    "REFERENCE_NOT_FOUND",
    "INTEGRITY_ERROR",
    "TEMPORARILY_UNAVAILABLE",
  ] as const)(
    "preserves resolver error %s",
    async (code) => {
      const error = new GrowthDomainError(
        code,
        "Destination resolution failed.",
      );

      categoryResolver.mockRejectedValueOnce(
        error,
      );

      await expect(
        resolveGrowthSubcategoryParent(
          context,
          category.id,
        ),
      ).rejects.toBe(error);
    },
  );

  it("does not perform redundant domain resolution", async () => {
    await resolveGrowthSubcategoryParent(
      context,
      category.id,
    );

    expect(
      domainResolver,
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Persistence boundaries
========================================================= */

describe("parent validation persistence boundaries", () => {
  it("does not stage writes", async () => {
    await resolveGrowthCategoryParent(
      context,
      domain.id,
    );

    await resolveGrowthSubcategoryParent(
      context,
      category.id,
    );

    expect(
      transaction.create,
    ).not.toHaveBeenCalled();

    expect(
      transaction.set,
    ).not.toHaveBeenCalled();

    expect(
      transaction.update,
    ).not.toHaveBeenCalled();

    expect(
      transaction.delete,
    ).not.toHaveBeenCalled();
  });

  it("does not mutate the resolved hierarchy", async () => {
    const hierarchy =
      categoryHierarchy();

    const before =
      structuredClone(hierarchy);

    categoryResolver.mockResolvedValueOnce(
      hierarchy,
    );

    await resolveGrowthSubcategoryParent(
      context,
      category.id,
    );

    expect(hierarchy).toEqual(before);
  });

  it("preserves unexpected infrastructure errors", async () => {
    const error = new Error(
      "Firestore unavailable.",
    );

    categoryResolver.mockRejectedValueOnce(
      error,
    );

    await expect(
      resolveGrowthSubcategoryParent(
        context,
        category.id,
      ),
    ).rejects.toBe(error);
  });
});
