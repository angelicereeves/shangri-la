import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("./organizationDocuments", () => ({
  loadGrowthDomain: vi.fn(),
  loadGrowthCategory: vi.fn(),
  loadGrowthSubcategory: vi.fn(),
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
  loadGrowthDomain,
  loadGrowthCategory,
  loadGrowthSubcategory,
} from "./organizationDocuments";

import {
  resolveGrowthDomainHierarchy,
  resolveGrowthCategoryHierarchy,
  resolveGrowthSubcategoryHierarchy,
} from "./hierarchyResolution";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthDocumentLoadingContext,
  GrowthDocumentLoadingInput,
} from "./documentLoadingContracts";

/* =========================================================
   Fixtures
========================================================= */

const TIMESTAMP = "2026-12-13T12:00:00.000Z";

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
    order: 0,
    domainId: domain.id,
  },
).entity;

const subcategory = createGrowthSubcategoryCandidate(
  {
    userId: USER_ID,
    generatedEntityId: "subcategory-1",
    timestamp: TIMESTAMP,
  },
  {
    name: "TypeScript",
    order: 0,
    categoryId: category.id,
  },
).entity;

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

function createLoaded<Entity extends {
  readonly id: string;
}>(
  entity: Readonly<Entity>,
) {
  return {
    entity,

    reference: {
      id: entity.id,
    } as DocumentReference,
  };
}

const loadedDomain = createLoaded(domain);

const loadedCategory = createLoaded(category);

const loadedSubcategory = createLoaded(subcategory);

const domainLoader = vi.mocked(loadGrowthDomain);

const categoryLoader = vi.mocked(loadGrowthCategory);

const subcategoryLoader =
  vi.mocked(loadGrowthSubcategory);

function referenceInput(
  entityId: string,
): GrowthDocumentLoadingInput {
  return {
    entityId,

    policy: {
      purpose: "reference",
      archive: "any",
    },
  };
}

function targetInput(
  entityId: string,
  expectedVersion: number,
): GrowthDocumentLoadingInput {
  return {
    entityId,

    policy: {
      purpose: "target",
      archive: "active",
      expectedVersion,
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();

  domainLoader.mockResolvedValue(
    loadedDomain as Awaited<
      ReturnType<typeof loadGrowthDomain>
    >,
  );

  categoryLoader.mockResolvedValue(
    loadedCategory as Awaited<
      ReturnType<typeof loadGrowthCategory>
    >,
  );

  subcategoryLoader.mockResolvedValue(
    loadedSubcategory as Awaited<
      ReturnType<typeof loadGrowthSubcategory>
    >,
  );
});

/* =========================================================
   Domain hierarchy
========================================================= */

describe("domain hierarchy resolution", () => {
  it("resolves the authoritative domain", async () => {
    const result =
      await resolveGrowthDomainHierarchy(
        context,
        referenceInput(domain.id),
      );

    expect(result).toEqual({
      kind: "domain",
      domain: loadedDomain,
    });
  });

  it("preserves the requested loading policy", async () => {
    const input = targetInput(
      domain.id,
      domain.version,
    );

    await resolveGrowthDomainHierarchy(
      context,
      input,
    );

    expect(domainLoader).toHaveBeenCalledExactlyOnceWith(
      context,
      input,
    );
  });

  it("does not load categories or subcategories", async () => {
    await resolveGrowthDomainHierarchy(
      context,
      referenceInput(domain.id),
    );

    expect(categoryLoader).not.toHaveBeenCalled();

    expect(subcategoryLoader).not.toHaveBeenCalled();
  });

  it("preserves a missing target error", async () => {
    domainLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "NOT_FOUND",
        "Missing domain.",
      ),
    );

    await expect(
      resolveGrowthDomainHierarchy(
        context,
        targetInput(domain.id, domain.version),
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("preserves a missing requested reference error", async () => {
    domainLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "Missing domain reference.",
      ),
    );

    await expect(
      resolveGrowthDomainHierarchy(
        context,
        referenceInput(domain.id),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });
  });
});

/* =========================================================
   Category hierarchy
========================================================= */

describe("category hierarchy resolution", () => {
  it("resolves the category and its persisted domain", async () => {
    const result =
      await resolveGrowthCategoryHierarchy(
        context,
        referenceInput(category.id),
      );

    expect(result).toEqual({
      kind: "category",
      category: loadedCategory,
      domain: loadedDomain,
    });
  });

  it("loads the requested category before its parent", async () => {
    await resolveGrowthCategoryHierarchy(
      context,
      referenceInput(category.id),
    );

    expect(
      categoryLoader.mock.invocationCallOrder[0],
    ).toBeLessThan(
      domainLoader.mock.invocationCallOrder[0],
    );
  });

  it("preserves the target loading policy", async () => {
    const input = targetInput(
      category.id,
      category.version,
    );

    await resolveGrowthCategoryHierarchy(
      context,
      input,
    );

    expect(categoryLoader).toHaveBeenCalledExactlyOnceWith(
      context,
      input,
    );
  });

  it("loads the domain using the stored parent identifier", async () => {
    await resolveGrowthCategoryHierarchy(
      context,
      referenceInput(category.id),
    );

    expect(domainLoader).toHaveBeenCalledExactlyOnceWith(
      context,
      {
        entityId: category.domainId,
        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    );
  });

  it("does not apply the target version to its parent", async () => {
    await resolveGrowthCategoryHierarchy(
      context,
      targetInput(category.id, category.version),
    );

    const parentInput =
      domainLoader.mock.calls[0][1];

    expect(parentInput.policy).not.toHaveProperty(
      "expectedVersion",
    );
  });

  it("allows an archived parent to resolve", async () => {
    const archivedDomain = {
      ...loadedDomain,

      entity: {
        ...loadedDomain.entity,
        archivedAt: TIMESTAMP,
      },
    };

    domainLoader.mockResolvedValueOnce(
      archivedDomain as Awaited<
        ReturnType<typeof loadGrowthDomain>
      >,
    );

    const result =
      await resolveGrowthCategoryHierarchy(
        context,
        referenceInput(category.id),
      );

    expect(result.domain.entity.archivedAt).toBe(
      TIMESTAMP,
    );
  });

  it("classifies a missing persisted domain as integrity failure", async () => {
    domainLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "Missing parent.",
      ),
    );

    await expect(
      resolveGrowthCategoryHierarchy(
        context,
        referenceInput(category.id),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("preserves parent integrity failures", async () => {
    const error = new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid parent ownership.",
    );

    domainLoader.mockRejectedValueOnce(error);

    await expect(
      resolveGrowthCategoryHierarchy(
        context,
        referenceInput(category.id),
      ),
    ).rejects.toBe(error);
  });

  it("preserves a missing directly requested category", async () => {
    categoryLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "Missing category.",
      ),
    );

    await expect(
      resolveGrowthCategoryHierarchy(
        context,
        referenceInput(category.id),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(domainLoader).not.toHaveBeenCalled();
  });

  it("stops resolution when the target version conflicts", async () => {
    categoryLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "VERSION_CONFLICT",
        "Stale version.",
      ),
    );

    await expect(
      resolveGrowthCategoryHierarchy(
        context,
        targetInput(category.id, category.version),
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(domainLoader).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Subcategory hierarchy
========================================================= */

describe("subcategory hierarchy resolution", () => {
  it("resolves all three hierarchy levels", async () => {
    const result =
      await resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      );

    expect(result).toEqual({
      kind: "subcategory",
      subcategory: loadedSubcategory,
      category: loadedCategory,
      domain: loadedDomain,
    });
  });

  it("loads each hierarchy level exactly once", async () => {
    await resolveGrowthSubcategoryHierarchy(
      context,
      referenceInput(subcategory.id),
    );

    expect(subcategoryLoader).toHaveBeenCalledTimes(1);

    expect(categoryLoader).toHaveBeenCalledTimes(1);

    expect(domainLoader).toHaveBeenCalledTimes(1);
  });

  it("loads hierarchy levels in dependency order", async () => {
    await resolveGrowthSubcategoryHierarchy(
      context,
      referenceInput(subcategory.id),
    );

    expect(
      subcategoryLoader.mock.invocationCallOrder[0],
    ).toBeLessThan(
      categoryLoader.mock.invocationCallOrder[0],
    );

    expect(
      categoryLoader.mock.invocationCallOrder[0],
    ).toBeLessThan(
      domainLoader.mock.invocationCallOrder[0],
    );
  });

  it("uses the persisted category identifier", async () => {
    await resolveGrowthSubcategoryHierarchy(
      context,
      referenceInput(subcategory.id),
    );

    expect(categoryLoader).toHaveBeenCalledExactlyOnceWith(
      context,
      referenceInput(subcategory.categoryId),
    );
  });

  it("uses the persisted domain identifier", async () => {
    await resolveGrowthSubcategoryHierarchy(
      context,
      referenceInput(subcategory.id),
    );

    expect(domainLoader).toHaveBeenCalledExactlyOnceWith(
      context,
      referenceInput(category.domainId),
    );
  });

  it("preserves the original target loading policy", async () => {
    const input = targetInput(
      subcategory.id,
      subcategory.version,
    );

    await resolveGrowthSubcategoryHierarchy(
      context,
      input,
    );

    expect(subcategoryLoader).toHaveBeenCalledExactlyOnceWith(
      context,
      input,
    );
  });

  it("uses the same transaction context throughout", async () => {
    await resolveGrowthSubcategoryHierarchy(
      context,
      referenceInput(subcategory.id),
    );

    expect(
      subcategoryLoader.mock.calls[0][0],
    ).toBe(context);

    expect(
      categoryLoader.mock.calls[0][0],
    ).toBe(context);

    expect(
      domainLoader.mock.calls[0][0],
    ).toBe(context);
  });

  it("classifies a missing persisted category as integrity failure", async () => {
    categoryLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "Missing category.",
      ),
    );

    await expect(
      resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(domainLoader).not.toHaveBeenCalled();
  });

  it("classifies a missing persisted domain as integrity failure", async () => {
    domainLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "Missing domain.",
      ),
    );

    await expect(
      resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("preserves a missing directly requested subcategory", async () => {
    subcategoryLoader.mockRejectedValueOnce(
      new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "Missing subcategory.",
      ),
    );

    await expect(
      resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(categoryLoader).not.toHaveBeenCalled();

    expect(domainLoader).not.toHaveBeenCalled();
  });

  it("allows both ancestors to be archived", async () => {
    categoryLoader.mockResolvedValueOnce({
      ...loadedCategory,

      entity: {
        ...loadedCategory.entity,
        archivedAt: TIMESTAMP,
      },
    } as Awaited<
      ReturnType<typeof loadGrowthCategory>
    >);

    domainLoader.mockResolvedValueOnce({
      ...loadedDomain,

      entity: {
        ...loadedDomain.entity,
        archivedAt: TIMESTAMP,
      },
    } as Awaited<
      ReturnType<typeof loadGrowthDomain>
    >);

    const result =
      await resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      );

    expect(result.category.entity.archivedAt).toBe(
      TIMESTAMP,
    );

    expect(result.domain.entity.archivedAt).toBe(
      TIMESTAMP,
    );

    expect(
      result.subcategory.entity.archivedAt,
    ).toBeUndefined();
  });

  it("preserves unexpected infrastructure failures", async () => {
    const error = new Error(
      "Firestore unavailable.",
    );

    categoryLoader.mockRejectedValueOnce(error);

    await expect(
      resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      ),
    ).rejects.toBe(error);
  });

  it("does not stage writes", async () => {
    await resolveGrowthSubcategoryHierarchy(
      context,
      referenceInput(subcategory.id),
    );

    expect(transaction.create).not.toHaveBeenCalled();

    expect(transaction.set).not.toHaveBeenCalled();

    expect(transaction.update).not.toHaveBeenCalled();

    expect(transaction.delete).not.toHaveBeenCalled();
  });

  it("preserves the authoritative loaded references", async () => {
    const result =
      await resolveGrowthSubcategoryHierarchy(
        context,
        referenceInput(subcategory.id),
      );

    expect(result.domain).toBe(loadedDomain);

    expect(result.category).toBe(loadedCategory);

    expect(result.subcategory).toBe(
      loadedSubcategory,
    );
  });
});
