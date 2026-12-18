import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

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
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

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
    name: "Programming",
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

const subcategory =
  createGrowthSubcategoryCandidate(
    {
      userId: USER_ID,
      generatedEntityId: "subcategory-1",
      timestamp: TIMESTAMP,
    },
    {
      name: "Programming",
      order: 0,
      categoryId: category.id,
    },
  ).entity;

const tag = createGrowthTagCandidate(
  {
    userId: USER_ID,
    generatedEntityId: "tag-1",
    timestamp: TIMESTAMP,
  },
  {
    name: "Programming",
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

function identityId(
  input: GrowthReservationIdentityEntity,
): string {
  return deriveGrowthOrganizationNameReservationId(
    deriveGrowthEntityReservationIdentity(input),
  );
}

function expectIntegrityFailure(
  input: GrowthReservationIdentityEntity,
): void {
  expect(() =>
    deriveGrowthEntityReservationIdentity(input),
  ).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

/* =========================================================
   Entity-specific reservation scopes
========================================================= */

describe("entity reservation scopes", () => {
  it("derives the domain scope", () => {
    expect(
      deriveGrowthEntityReservationIdentity({
        kind: "domain",
        entity: domain,
      }),
    ).toEqual({
      scope: {
        kind: "domain",
      },
      normalizedName: "programming",
    });
  });

  it("derives the category scope from its parent", () => {
    expect(
      deriveGrowthEntityReservationIdentity({
        kind: "category",
        entity: category,
      }),
    ).toEqual({
      scope: {
        kind: "category",
        domainId: domain.id,
      },
      normalizedName: "programming",
    });
  });

  it("derives the subcategory scope from its parent", () => {
    expect(
      deriveGrowthEntityReservationIdentity({
        kind: "subcategory",
        entity: subcategory,
      }),
    ).toEqual({
      scope: {
        kind: "subcategory",
        categoryId: category.id,
      },
      normalizedName: "programming",
    });
  });

  it("derives the independent tag scope", () => {
    expect(
      deriveGrowthEntityReservationIdentity({
        kind: "tag",
        entity: tag,
      }),
    ).toEqual({
      scope: {
        kind: "tag",
      },
      normalizedName: "programming",
    });
  });

  it("keeps all four entity kinds in separate scopes", () => {
    const ids = fixtures.map(identityId);

    expect(new Set(ids).size).toBe(4);
  });
});

/* =========================================================
   Shared identity behavior
========================================================= */

describe.each(fixtures)(
  "$kind reservation identity",
  (input) => {
    it("uses the existing canonical identity format", () => {
      const result =
        deriveGrowthEntityReservationIdentity(
          input,
        );

      expect(result).toEqual(
        createGrowthOrganizationNameReservationIdentity(
          result.scope,
          input.entity.name,
        ),
      );
    });

    it("is deterministic", () => {
      expect(identityId(input)).toBe(
        identityId(input),
      );
    });

    it("preserves identity when archived", () => {
      const archived = withChanges(
        input,
        {
          archivedAt: TIMESTAMP,
        },
      );

      expect(identityId(archived)).toBe(
        identityId(input),
      );
    });

    it("preserves identity when capitalization changes", () => {
      const renamed = withChanges(
        input,
        {
          name: "PROGRAMMING",
        },
      );

      expect(identityId(renamed)).toBe(
        identityId(input),
      );
    });

    it("changes identity when the normalized name changes", () => {
      const renamed = withChanges(
        input,
        {
          name: "Software Engineering",
          normalizedName: "software engineering",
        },
      );

      expect(identityId(renamed)).not.toBe(
        identityId(input),
      );
    });

    it("preserves identity when the description changes", () => {
      const updated = withChanges(
        input,
        {
          description: "Updated description",
        },
      );

      expect(identityId(updated)).toBe(
        identityId(input),
      );
    });

    it("preserves identity when metadata changes", () => {
      const updated = withChanges(
        input,
        {
          version: input.entity.version + 1,
          updatedAt: "2026-12-13T13:00:00.000Z",
        },
      );

      expect(identityId(updated)).toBe(
        identityId(input),
      );
    });

    it("does not include the holder identifier in the key", () => {
      const other = withChanges(
        input,
        {
          id: "another-entity",
        },
      );

      expect(identityId(other)).toBe(
        identityId(input),
      );
    });

    it("rejects inconsistent normalized names", () => {
      expectIntegrityFailure(
        withChanges(
          input,
          {
            normalizedName: "incorrect",
          },
        ),
      );
    });

    it("rejects an empty entity name", () => {
      expectIntegrityFailure(
        withChanges(
          input,
          {
            name: "",
            normalizedName: "",
          },
        ),
      );
    });

    it("rejects a non-string entity name", () => {
      expectIntegrityFailure(
        withChanges(
          input,
          {
            name: null,
          },
        ),
      );
    });

    it("supports canonical Unicode normalization", () => {
      const composed = withChanges(
        input,
        {
          name: "Café",
          normalizedName: "café",
        },
      );

      const decomposed = withChanges(
        input,
        {
          name: "CAFE\u0301",
          normalizedName: "café",
        },
      );

      expect(identityId(composed)).toBe(
        identityId(decomposed),
      );
    });

    it("does not mutate the entity", () => {
      const before = structuredClone(input);

      deriveGrowthEntityReservationIdentity(
        input,
      );

      expect(input).toEqual(before);
    });

    it("accepts frozen input", () => {
      const frozen = Object.freeze({
        ...input,

        entity: Object.freeze({
          ...input.entity,
        }),
      }) as GrowthReservationIdentityEntity;

      expect(identityId(frozen)).toBe(
        identityId(input),
      );
    });

    it("returns independent identity objects", () => {
      const first =
        deriveGrowthEntityReservationIdentity(
          input,
        );

      const second =
        deriveGrowthEntityReservationIdentity(
          input,
        );

      expect(first).toEqual(second);

      expect(first).not.toBe(second);

      expect(first.scope).not.toBe(second.scope);
    });
  },
);

/* =========================================================
   Parent scope changes
========================================================= */

describe("reservation parent scope changes", () => {
  it("changes category identity when its domain changes", () => {
    const input = {
      kind: "category",
      entity: category,
    } as const;

    const moved = withChanges(
      input,
      {
        domainId: "domain-2",
      },
    );

    expect(identityId(moved)).not.toBe(
      identityId(input),
    );

    expect(
      deriveGrowthEntityReservationIdentity(
        moved,
      ).scope,
    ).toEqual({
      kind: "category",
      domainId: "domain-2",
    });
  });

  it("changes subcategory identity when its category changes", () => {
    const input = {
      kind: "subcategory",
      entity: subcategory,
    } as const;

    const moved = withChanges(
      input,
      {
        categoryId: "category-2",
      },
    );

    expect(identityId(moved)).not.toBe(
      identityId(input),
    );

    expect(
      deriveGrowthEntityReservationIdentity(
        moved,
      ).scope,
    ).toEqual({
      kind: "subcategory",
      categoryId: "category-2",
    });
  });

  it("rejects a missing category parent", () => {
    expectIntegrityFailure(
      withChanges(
        {
          kind: "category",
          entity: category,
        },
        {
          domainId: undefined,
        },
      ),
    );
  });

  it("rejects a missing subcategory parent", () => {
    expectIntegrityFailure(
      withChanges(
        {
          kind: "subcategory",
          entity: subcategory,
        },
        {
          categoryId: undefined,
        },
      ),
    );
  });

  it("rejects a self-parenting category", () => {
    expectIntegrityFailure(
      withChanges(
        {
          kind: "category",
          entity: category,
        },
        {
          domainId: category.id,
        },
      ),
    );
  });

  it("rejects a self-parenting subcategory", () => {
    expectIntegrityFailure(
      withChanges(
        {
          kind: "subcategory",
          entity: subcategory,
        },
        {
          categoryId: subcategory.id,
        },
      ),
    );
  });

  it("preserves domain identity when reordered", () => {
    const input = {
      kind: "domain",
      entity: domain,
    } as const;

    expect(
      identityId(
        withChanges(
          input,
          {
            order: 10,
          },
        ),
      ),
    ).toBe(identityId(input));
  });

  it("preserves category identity when reordered", () => {
    const input = {
      kind: "category",
      entity: category,
    } as const;

    expect(
      identityId(
        withChanges(
          input,
          {
            order: 10,
          },
        ),
      ),
    ).toBe(identityId(input));
  });

  it("preserves subcategory identity when reordered", () => {
    const input = {
      kind: "subcategory",
      entity: subcategory,
    } as const;

    expect(
      identityId(
        withChanges(
          input,
          {
            order: 10,
          },
        ),
      ),
    ).toBe(identityId(input));
  });
});

/* =========================================================
   Entity kind integrity
========================================================= */

describe("reservation entity kind integrity", () => {
  it("rejects a category presented as a domain", () => {
    expectIntegrityFailure({
      kind: "domain",
      entity: category,
    } as unknown as GrowthReservationIdentityEntity);
  });

  it("rejects a domain presented as a category", () => {
    expectIntegrityFailure({
      kind: "category",
      entity: domain,
    } as unknown as GrowthReservationIdentityEntity);
  });

  it("rejects a category presented as a subcategory", () => {
    expectIntegrityFailure({
      kind: "subcategory",
      entity: category,
    } as unknown as GrowthReservationIdentityEntity);
  });

  it.each([
    domain,
    category,
    subcategory,
  ])(
    "rejects organization entity $kind presented as a tag",
    (entity) => {
      expectIntegrityFailure({
        kind: "tag",
        entity,
      } as unknown as GrowthReservationIdentityEntity);
    },
  );

  it("rejects a tag presented as a domain", () => {
    expectIntegrityFailure({
      kind: "domain",
      entity: tag,
    } as unknown as GrowthReservationIdentityEntity);
  });

  it("rejects an unsupported entity kind", () => {
    expectIntegrityFailure({
      kind: "unsupported",
      entity: domain,
    } as unknown as GrowthReservationIdentityEntity);
  });
});
