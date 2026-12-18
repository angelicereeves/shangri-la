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
  resolveGrowthSubcategoryHierarchy: vi.fn(),
}));

vi.mock("./organizationDocuments", () => ({
  loadGrowthTag: vi.fn(),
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
  createGrowthTagCandidate,
} from "./entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  resolveGrowthDomainHierarchy,
  resolveGrowthCategoryHierarchy,
  resolveGrowthSubcategoryHierarchy,
} from "./hierarchyResolution";

import {
  loadGrowthTag,
} from "./organizationDocuments";

import {
  resolveGrowthNameReservationHolder,
} from "./nameReservationHolder";

import {
  loadTestNameReservation,
} from "./nameReservationTestFixtures";

import type {
  GrowthExistingNameReservation,
} from "./nameReservationAssertions";

import type {
  GrowthNameReservationLoadingContext,
} from "./nameReservationLoader";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Entity fixtures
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

const tag = createGrowthTagCandidate(
  {
    userId: USER_ID,
    generatedEntityId: "tag-1",
    timestamp: TIMESTAMP,
  },
  {
    name: "Learning",
  },
).entity;

const fixtures = [
  {
    kind: "domain",
    entity: domain,
  },
  {
    kind: "category",
    entity: category,
  },
  {
    kind: "subcategory",
    entity: subcategory,
  },
  {
    kind: "tag",
    entity: tag,
  },
] as const satisfies readonly
  GrowthReservationIdentityEntity[];

/* =========================================================
   Transaction fixtures
========================================================= */

function reference(path: string) {
  return {
    id: path.split("/").at(-1),

    path,

    collection: (name: string) =>
      collection(`${path}/${name}`),
  };
}

function collection(path: string) {
  return {
    doc: (id: string) =>
      reference(`${path}/${id}`),
  };
}

const database = {
  collection,
  doc: reference,
} as unknown as Firestore;

const transaction = {
  get: vi.fn(),
  create: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

const context: GrowthNameReservationLoadingContext = {
  userId: USER_ID,

  database,

  transaction:
    transaction as unknown as Transaction,
};

function loadedEntity<
  Entity extends {
    readonly id: string;
  },
>(
  entity: Readonly<Entity>,
) {
  return {
    entity,

    reference: {
      id: entity.id,
    } as DocumentReference,
  };
}

async function reservationFor(
  input: GrowthReservationIdentityEntity,
  loadingContext = context,
): Promise<GrowthExistingNameReservation> {
  const identity =
    deriveGrowthEntityReservationIdentity(
      input,
    );

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const fixture: GrowthExistingNameReservation = {
    status: "existing",

    documentId,

    identity,

    reference: reference(
      `users/${loadingContext.userId}/growthUniqueKeys/${documentId}`,
    ) as unknown as DocumentReference,

    reservation: {
      id: documentId,

      userId: loadingContext.userId,

      entityId: input.entity.id,

      scope: identity.scope,

      normalizedName: identity.normalizedName,

      createdAt: TIMESTAMP,
    },
  };

  return loadTestNameReservation(
    loadingContext,
    fixture,
  );
}

/* =========================================================
   Holder resolver fixtures
========================================================= */

const domainResolver =
  vi.mocked(resolveGrowthDomainHierarchy);

const categoryResolver =
  vi.mocked(resolveGrowthCategoryHierarchy);

const subcategoryResolver =
  vi.mocked(resolveGrowthSubcategoryHierarchy);

const tagLoader = vi.mocked(loadGrowthTag);

function configureHolder(
  input: GrowthReservationIdentityEntity,
  archivedAncestors = false,
): void {
  const ancestorDomain = archivedAncestors
    ? {
        ...domain,
        archivedAt: TIMESTAMP,
      }
    : domain;

  const ancestorCategory = archivedAncestors
    ? {
        ...category,
        archivedAt: TIMESTAMP,
      }
    : category;

  switch (input.kind) {
    case "domain":
      domainResolver.mockResolvedValue({
        kind: "domain",

        domain: loadedEntity(input.entity),
      });

      break;

    case "category":
      categoryResolver.mockResolvedValue({
        kind: "category",

        domain: loadedEntity(ancestorDomain),

        category: loadedEntity(input.entity),
      });

      break;

    case "subcategory":
      subcategoryResolver.mockResolvedValue({
        kind: "subcategory",

        domain: loadedEntity(ancestorDomain),

        category: loadedEntity(ancestorCategory),

        subcategory: loadedEntity(input.entity),
      });

      break;

    case "tag":
      tagLoader.mockResolvedValue(
        loadedEntity(input.entity) as Awaited<
          ReturnType<typeof loadGrowthTag>
        >,
      );

      break;
  }
}

function resolverFor(
  kind: GrowthReservationIdentityEntity["kind"],
) {
  switch (kind) {
    case "domain":
      return domainResolver;

    case "category":
      return categoryResolver;

    case "subcategory":
      return subcategoryResolver;

    case "tag":
      return tagLoader;
  }
}

function withChanges(
  input: GrowthReservationIdentityEntity,
  changes: Record<string, unknown>,
): GrowthReservationIdentityEntity {
  return {
    ...input,

    entity: {
      ...input.entity,
      ...changes,
    },
  } as GrowthReservationIdentityEntity;
}

beforeEach(() => {
  vi.resetAllMocks();

  for (const fixture of fixtures) {
    configureHolder(fixture);
  }
});

/* =========================================================
   Shared holder integrity
========================================================= */

describe.each(fixtures)(
  "$kind reservation holder",
  (input) => {
    it("resolves the legitimate holder", async () => {
      const reservation =
        await reservationFor(input);

      const result =
        await resolveGrowthNameReservationHolder(
          context,
          reservation,
        );

      expect(result).toEqual(input);
    });

    it("loads the holder using the reservation entity identifier", async () => {
      const reservation =
        await reservationFor(input);

      await resolveGrowthNameReservationHolder(
        context,
        reservation,
      );

      expect(
        resolverFor(input.kind),
      ).toHaveBeenCalledExactlyOnceWith(
        context,
        {
          entityId: input.entity.id,

          policy: {
            purpose: "reference",
            archive: "any",
          },
        },
      );
    });

    it("accepts an archived holder", async () => {
      const reservation =
        await reservationFor(input);

      const archived = withChanges(
        input,
        {
          archivedAt: TIMESTAMP,
        },
      );

      configureHolder(archived);

      const result =
        await resolveGrowthNameReservationHolder(
          context,
          reservation,
        );

      expect(result).toEqual(archived);
    });

    it("accepts capitalization-only name changes", async () => {
      const reservation =
        await reservationFor(input);

      const renamed = withChanges(
        input,
        {
          name: input.entity.name.toUpperCase(),
        },
      );

      configureHolder(renamed);

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).resolves.toEqual(renamed);
    });

    it("rejects a missing holder as an integrity failure", async () => {
      const reservation =
        await reservationFor(input);

      resolverFor(input.kind)
        .mockRejectedValueOnce(
          new GrowthDomainError(
            "REFERENCE_NOT_FOUND",
            "Missing holder.",
          ),
        );

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects a mismatched holder identifier", async () => {
      const reservation =
        await reservationFor(input);

      configureHolder(
        withChanges(
          input,
          {
            id: "another-entity",
          },
        ),
      );

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects mismatched holder ownership", async () => {
      const reservation =
        await reservationFor(input);

      configureHolder(
        withChanges(
          input,
          {
            userId: "another-user",
          },
        ),
      );

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects a holder with a different canonical name", async () => {
      const reservation =
        await reservationFor(input);

      configureHolder(
        withChanges(
          input,
          {
            name: "Different Name",
            normalizedName: "different name",
          },
        ),
      );

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects inconsistent holder normalization", async () => {
      const reservation =
        await reservationFor(input);

      configureHolder(
        withChanges(
          input,
          {
            normalizedName: "incorrect",
          },
        ),
      );

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("preserves authoritative integrity failures", async () => {
      const reservation =
        await reservationFor(input);

      const error = new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid persisted holder.",
      );

      resolverFor(input.kind)
        .mockRejectedValueOnce(error);

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toBe(error);
    });

    it("preserves infrastructure failures", async () => {
      const reservation =
        await reservationFor(input);

      const error = new Error(
        "Firestore unavailable.",
      );

      resolverFor(input.kind)
        .mockRejectedValueOnce(error);

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          reservation,
        ),
      ).rejects.toBe(error);
    });

    it("does not stage writes", async () => {
      const reservation =
        await reservationFor(input);

      await resolveGrowthNameReservationHolder(
        context,
        reservation,
      );

      expect(transaction.create).not.toHaveBeenCalled();

      expect(transaction.set).not.toHaveBeenCalled();

      expect(transaction.update).not.toHaveBeenCalled();

      expect(transaction.delete).not.toHaveBeenCalled();
    });

    it("rejects a copied reservation without provenance", async () => {
      const reservation =
        await reservationFor(input);

      await expect(
        resolveGrowthNameReservationHolder(
          context,
          {
            ...reservation,
          },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        resolverFor(input.kind),
      ).not.toHaveBeenCalled();
    });

    it("rejects a reservation from another execution context", async () => {
      const reservation =
        await reservationFor(input);

      await expect(
        resolveGrowthNameReservationHolder(
          {
            ...context,
          },
          reservation,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        resolverFor(input.kind),
      ).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Hierarchy-specific holder integrity
========================================================= */

describe("hierarchical reservation holders", () => {
  const categoryInput = {
    kind: "category",
    entity: category,
  } as const;

  const subcategoryInput = {
    kind: "subcategory",
    entity: subcategory,
  } as const;

  it("accepts a category beneath an archived domain", async () => {
    const reservation =
      await reservationFor(categoryInput);

    configureHolder(
      categoryInput,
      true,
    );

    await expect(
      resolveGrowthNameReservationHolder(
        context,
        reservation,
      ),
    ).resolves.toEqual(categoryInput);
  });

  it("accepts a subcategory beneath archived ancestors", async () => {
    const reservation =
      await reservationFor(subcategoryInput);

    configureHolder(
      subcategoryInput,
      true,
    );

    await expect(
      resolveGrowthNameReservationHolder(
        context,
        reservation,
      ),
    ).resolves.toEqual(subcategoryInput);
  });

  it("rejects a category in a different domain scope", async () => {
    const reservation =
      await reservationFor(categoryInput);

    configureHolder(
      withChanges(
        categoryInput,
        {
          domainId: "domain-2",
        },
      ),
    );

    await expect(
      resolveGrowthNameReservationHolder(
        context,
        reservation,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects a subcategory in a different category scope", async () => {
    const reservation =
      await reservationFor(subcategoryInput);

    configureHolder(
      withChanges(
        subcategoryInput,
        {
          categoryId: "category-2",
        },
      ),
    );

    await expect(
      resolveGrowthNameReservationHolder(
        context,
        reservation,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("preserves a broken category ancestor integrity failure", async () => {
    const reservation =
      await reservationFor(categoryInput);

    const error = new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Missing persisted domain.",
    );

    categoryResolver.mockRejectedValueOnce(
      error,
    );

    await expect(
      resolveGrowthNameReservationHolder(
        context,
        reservation,
      ),
    ).rejects.toBe(error);
  });

  it("preserves a broken subcategory ancestor integrity failure", async () => {
    const reservation =
      await reservationFor(subcategoryInput);

    const error = new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Missing persisted category.",
    );

    subcategoryResolver.mockRejectedValueOnce(
      error,
    );

    await expect(
      resolveGrowthNameReservationHolder(
        context,
        reservation,
      ),
    ).rejects.toBe(error);
  });
});
