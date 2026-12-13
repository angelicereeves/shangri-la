import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  GrowthArchivableFields,
} from "@/types/growth/common";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
} from "./entityConstruction";

import {
  evaluateGrowthHierarchyAvailability,
  evaluateGrowthTagAvailability,
} from "./hierarchyAvailability";

import type {
  GrowthResolvedOrganizationHierarchy,
  GrowthResolvedSubcategoryHierarchy,
} from "./hierarchyResolution";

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

function withArchiveState<
  Entity extends GrowthArchivableFields,
>(
  entity: Readonly<Entity>,
  archived: boolean,
): Entity {
  const result: Entity = {
    ...entity,
  };

  if (archived) {
    result.archivedAt = TIMESTAMP;
  } else {
    delete result.archivedAt;
  }

  return result;
}

function loaded<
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

function subcategoryHierarchy(
  domainArchived: boolean,
  categoryArchived: boolean,
  subcategoryArchived: boolean,
): GrowthResolvedSubcategoryHierarchy {
  return {
    kind: "subcategory",

    domain: loaded(
      withArchiveState(
        domain,
        domainArchived,
      ),
    ),

    category: loaded(
      withArchiveState(
        category,
        categoryArchived,
      ),
    ),

    subcategory: loaded(
      withArchiveState(
        subcategory,
        subcategoryArchived,
      ),
    ),
  };
}

/* =========================================================
   Domain availability
========================================================= */

describe("domain availability", () => {
  it.each([
    false,
    true,
  ])(
    "evaluates domain archived=%s",
    (archived) => {
      const result =
        evaluateGrowthHierarchyAvailability({
          kind: "domain",

          domain: loaded(
            withArchiveState(
              domain,
              archived,
            ),
          ),
        });

      expect(result).toEqual({
        available: !archived,

        ownState:
          archived ? "archived" : "active",

        effectiveState:
          archived ? "archived" : "active",

        ancestorsAvailable: true,

        archivedAncestors: [],
      });
    },
  );
});

/* =========================================================
   Category availability
========================================================= */

describe("category availability", () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    "evaluates domain archived=%s, category archived=%s",
    (
      domainArchived,
      categoryArchived,
    ) => {
      const result =
        evaluateGrowthHierarchyAvailability({
          kind: "category",

          domain: loaded(
            withArchiveState(
              domain,
              domainArchived,
            ),
          ),

          category: loaded(
            withArchiveState(
              category,
              categoryArchived,
            ),
          ),
        });

      const available =
        !domainArchived &&
        !categoryArchived;

      expect(result).toEqual({
        available,

        ownState:
          categoryArchived
            ? "archived"
            : "active",

        effectiveState:
          available
            ? "active"
            : "archived",

        ancestorsAvailable:
          !domainArchived,

        archivedAncestors:
          domainArchived
            ? [
                {
                  kind: "domain",
                  entityId: domain.id,
                },
              ]
            : [],
      });
    },
  );
});

/* =========================================================
   Subcategory availability
========================================================= */

describe("subcategory availability", () => {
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
    "evaluates domain=%s, category=%s, subcategory=%s",
    (
      domainArchived,
      categoryArchived,
      subcategoryArchived,
    ) => {
      const hierarchy =
        subcategoryHierarchy(
          domainArchived,
          categoryArchived,
          subcategoryArchived,
        );

      const result =
        evaluateGrowthHierarchyAvailability(
          hierarchy,
        );

      const available =
        !domainArchived &&
        !categoryArchived &&
        !subcategoryArchived;

      expect(result).toEqual({
        available,

        ownState:
          subcategoryArchived
            ? "archived"
            : "active",

        effectiveState:
          available
            ? "active"
            : "archived",

        ancestorsAvailable:
          !domainArchived &&
          !categoryArchived,

        archivedAncestors: [
          ...(domainArchived
            ? [
                {
                  kind: "domain",
                  entityId: domain.id,
                },
              ]
            : []),

          ...(categoryArchived
            ? [
                {
                  kind: "category",
                  entityId: category.id,
                },
              ]
            : []),
        ],
      });
    },
  );
});

/* =========================================================
   Independent tag availability
========================================================= */

describe("tag availability", () => {
  it.each([
    false,
    true,
  ])(
    "evaluates tag archived=%s",
    (archived) => {
      const result =
        evaluateGrowthTagAvailability(
          withArchiveState(
            tag,
            archived,
          ),
        );

      expect(result).toEqual({
        available: !archived,

        ownState:
          archived ? "archived" : "active",

        effectiveState:
          archived ? "archived" : "active",

        ancestorsAvailable: true,

        archivedAncestors: [],
      });
    },
  );
});

/* =========================================================
   Derived lifecycle behavior
========================================================= */

describe("derived lifecycle behavior", () => {
  it("does not mark an active descendant as individually archived", () => {
    const hierarchy =
      subcategoryHierarchy(
        true,
        false,
        false,
      );

    const result =
      evaluateGrowthHierarchyAvailability(
        hierarchy,
      );

    expect(result.ownState).toBe("active");

    expect(result.effectiveState).toBe(
      "archived",
    );

    expect(
      hierarchy.subcategory.entity.archivedAt,
    ).toBeUndefined();
  });

  it("makes active descendants available when their ancestors are restored", () => {
    const before =
      evaluateGrowthHierarchyAvailability(
        subcategoryHierarchy(
          true,
          true,
          false,
        ),
      );

    const after =
      evaluateGrowthHierarchyAvailability(
        subcategoryHierarchy(
          false,
          false,
          false,
        ),
      );

    expect(before.available).toBe(false);

    expect(after.available).toBe(true);
  });

  it("does not restore an individually archived descendant", () => {
    const result =
      evaluateGrowthHierarchyAvailability(
        subcategoryHierarchy(
          false,
          false,
          true,
        ),
      );

    expect(result.ancestorsAvailable).toBe(
      true,
    );

    expect(result.available).toBe(false);

    expect(result.ownState).toBe("archived");
  });

  it("reports all archived ancestors in hierarchy order", () => {
    const result =
      evaluateGrowthHierarchyAvailability(
        subcategoryHierarchy(
          true,
          true,
          true,
        ),
      );

    expect(result.archivedAncestors).toEqual([
      {
        kind: "domain",
        entityId: domain.id,
      },
      {
        kind: "category",
        entityId: category.id,
      },
    ]);
  });

  it("does not include the target in archived ancestors", () => {
    const result =
      evaluateGrowthHierarchyAvailability(
        subcategoryHierarchy(
          false,
          false,
          true,
        ),
      );

    expect(result.archivedAncestors).toEqual(
      [],
    );
  });

  it("does not mutate the resolved hierarchy", () => {
    const hierarchy =
      subcategoryHierarchy(
        true,
        true,
        false,
      );

    const before =
      structuredClone(hierarchy);

    evaluateGrowthHierarchyAvailability(
      hierarchy,
    );

    expect(hierarchy).toEqual(before);
  });

  it("accepts frozen hierarchy data", () => {
    const hierarchy =
      subcategoryHierarchy(
        true,
        false,
        false,
      );

    Object.freeze(hierarchy.domain.entity);

    Object.freeze(hierarchy.category.entity);

    Object.freeze(
      hierarchy.subcategory.entity,
    );

    Object.freeze(hierarchy.domain);

    Object.freeze(hierarchy.category);

    Object.freeze(hierarchy.subcategory);

    Object.freeze(hierarchy);

    expect(
      evaluateGrowthHierarchyAvailability(
        hierarchy,
      ).available,
    ).toBe(false);
  });

  it("returns independent deterministic results", () => {
    const hierarchy =
      subcategoryHierarchy(
        true,
        true,
        false,
      );

    const first =
      evaluateGrowthHierarchyAvailability(
        hierarchy,
      );

    const second =
      evaluateGrowthHierarchyAvailability(
        hierarchy,
      );

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(
      first.archivedAncestors,
    ).not.toBe(
      second.archivedAncestors,
    );

    expect(
      first.archivedAncestors[0],
    ).not.toBe(
      second.archivedAncestors[0],
    );
  });

  it("preserves entity versions and timestamps", () => {
    const hierarchy =
      subcategoryHierarchy(
        true,
        false,
        false,
      );

    const before = {
      ...hierarchy.subcategory.entity,
    };

    evaluateGrowthHierarchyAvailability(
      hierarchy,
    );

    expect(
      hierarchy.subcategory.entity,
    ).toEqual(before);
  });

  it("rejects an unsupported hierarchy kind", () => {
    const invalid = {
      kind: "unsupported",
    } as unknown as
      GrowthResolvedOrganizationHierarchy;

    expect(() =>
      evaluateGrowthHierarchyAvailability(
        invalid,
      ),
    ).toThrow(
      "Invalid resolved Growth organization hierarchy.",
    );
  });
});
