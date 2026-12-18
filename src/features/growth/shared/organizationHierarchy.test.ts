import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
  getOrganizationReferenceKey,
  getOrganizationReferenceLabel,
  toggleGrowthSelection,
} from "./organizationSelection";

import { describe, expect, it } from "vitest";

import {
  searchOrganizationHierarchy,
  countVisibleOrganizationEntities,
} from "./organizationSearch";

import {
  resolveOrganizationActionTarget,
  isOrganizationActionTargetCurrent,
  canRestoreOrganizationTarget,
} from "./organizationActions";

import {
  resolveOrganizationMovementTarget,
  getOrganizationMovementDestinations,
  getOrganizationMovementAvailability,
  canMoveOrganizationEntity,
  getOrganizationMovementParentName,
} from "./organizationMovement";

import {
  resolveOrganizationEditTarget,
  getOrganizationEditAvailability,
} from "./organizationEditTarget";

import {
  getOrganizationEditorParents,
} from "./organizationEditorParents";

import {
  getOrganizationCreationOrder,
} from "./organizationCreation";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

import {
  buildOrganizationHierarchy,
  filterOrganizationHierarchy,
  getOrganizationArchiveStatus,
} from "./organizationHierarchy";

const timestamp = "2026-12-17T12:00:00.000Z";

function base(id: string) {
  return {
    id,
    userId: "user-1",
    name: id,
    normalizedName: id.toLowerCase(),
    createdAt: timestamp,
    updatedAt: timestamp,
    schemaVersion: 1,
    version: 1,
  };
}

function domain(
  id: string,
  changes: Partial<GrowthDomain> = {},
): GrowthDomain {
  return {
    ...base(id),
    kind: "domain",
    order: 0,
    ...changes,
  };
}

function category(
  id: string,
  domainId: string,
  changes: Partial<GrowthCategory> = {},
): GrowthCategory {
  return {
    ...base(id),
    kind: "category",
    domainId,
    order: 0,
    ...changes,
  };
}

function subcategory(
  id: string,
  categoryId: string,
  changes: Partial<GrowthSubcategory> = {},
): GrowthSubcategory {
  return {
    ...base(id),
    kind: "subcategory",
    categoryId,
    order: 0,
    ...changes,
  };
}

function tag(
  id: string,
  changes: Partial<GrowthTag> = {},
): GrowthTag {
  return {
    ...base(id),
    ...changes,
  };
}

describe("Growth organization hierarchy", () => {
  it("builds the complete nested hierarchy", () => {
    const result = buildOrganizationHierarchy({
      domains: [domain("d1")],
      categories: [category("c1", "d1")],
      subcategories: [subcategory("s1", "c1")],
      tags: [tag("t1")],
    });

    expect(
      result.domains[0].categories[0].subcategories[0].entity.id,
    ).toBe("s1");

    expect(result.statistics).toEqual({
      domains: 1,
      categories: 1,
      subcategories: 1,
      tags: 1,
      active: 4,
      directlyArchived: 0,
      inheritedArchived: 0,
    });
  });

  it("distinguishes direct and inherited archival", () => {
    const result = buildOrganizationHierarchy({
      domains: [
        domain("d1", { archivedAt: timestamp }),
      ],
      categories: [category("c1", "d1")],
      subcategories: [
        subcategory("s1", "c1"),
        subcategory("s2", "c1", {
          archivedAt: timestamp,
        }),
      ],
      tags: [],
    });

    const root = result.domains[0];
    const child = root.categories[0];

    expect(root.archiveStatus).toBe("direct");
    expect(child.archiveStatus).toBe("inherited");

    expect(
      child.subcategories.map((node) => node.archiveStatus),
    ).toEqual(["inherited", "direct"]);

    expect(result.statistics.directlyArchived).toBe(2);
    expect(result.statistics.inheritedArchived).toBe(2);
  });

  it("preserves active ancestors as archived-view context", () => {
    const hierarchy = buildOrganizationHierarchy({
      domains: [domain("d1")],
      categories: [
        category("c1", "d1", { archivedAt: timestamp }),
        category("c2", "d1"),
      ],
      subcategories: [
        subcategory("s1", "c1"),
        subcategory("s2", "c2"),
      ],
      tags: [],
    });

    const result = filterOrganizationHierarchy(
      hierarchy,
      "archived",
    );

    expect(result.domains).toHaveLength(1);
    expect(result.domains[0].archiveStatus).toBe("active");

    expect(
      result.domains[0].categories.map((node) => node.entity.id),
    ).toEqual(["c1"]);

    expect(
      result.domains[0].categories[0].subcategories,
    ).toHaveLength(1);
  });

  it("excludes inherited archival from the active view", () => {
    const hierarchy = buildOrganizationHierarchy({
      domains: [
        domain("d1", { archivedAt: timestamp }),
        domain("d2"),
      ],
      categories: [category("c1", "d1")],
      subcategories: [subcategory("s1", "c1")],
      tags: [
        tag("t1", { archivedAt: timestamp }),
        tag("t2"),
      ],
    });

    const result = filterOrganizationHierarchy(
      hierarchy,
      "active",
    );

    expect(
      result.domains.map((node) => node.entity.id),
    ).toEqual(["d2"]);

    expect(
      result.tags.map((node) => node.entity.id),
    ).toEqual(["t2"]);
  });

  it("sorts deterministically without mutating input", () => {
    const domains = [
      domain("z", { order: 1 }),
      domain("b", { order: 0 }),
      domain("a", { order: 0 }),
    ];

    const result = buildOrganizationHierarchy({
      domains,
      categories: [],
      subcategories: [],
      tags: [],
    });

    expect(
      result.domains.map((node) => node.entity.id),
    ).toEqual(["a", "b", "z"]);

    expect(domains.map((item) => item.id)).toEqual([
      "z",
      "b",
      "a",
    ]);
  });

  it("reports missing parent references", () => {
    const result = buildOrganizationHierarchy({
      domains: [],
      categories: [category("c1", "missing-domain")],
      subcategories: [
        subcategory("s1", "missing-category"),
      ],
      tags: [],
    });

    expect(result.orphanedCategories).toHaveLength(1);
    expect(result.orphanedSubcategories).toHaveLength(1);
    expect(result.domains).toHaveLength(0);
  });

  it("handles an empty organization", () => {
    const result = buildOrganizationHierarchy({
      domains: [],
      categories: [],
      subcategories: [],
      tags: [],
    });

    expect(result.statistics.active).toBe(0);
    expect(result.statistics.directlyArchived).toBe(0);
    expect(result.statistics.inheritedArchived).toBe(0);
  });

  it("prioritizes direct archival over inherited archival", () => {
    expect(
      getOrganizationArchiveStatus(
        { archivedAt: timestamp },
        true,
      ),
    ).toBe("direct");

    expect(getOrganizationArchiveStatus({}, true))
      .toBe("inherited");

    expect(getOrganizationArchiveStatus({}, false))
      .toBe("active");
  });
});

describe("Organization editor parent selection", () => {
  function hierarchy() {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          name: "Professional",
        }),
        domain("d2", {
          name: "Personal",
        }),
        domain("d3", {
          name: "Archived domain",
          archivedAt: timestamp,
        }),
      ],
      categories: [
        category("c1", "d1", {
          name: "Development",
        }),
        category("c2", "d2", {
          name: "Development",
        }),
        category("c3", "d1", {
          name: "Archived category",
          archivedAt: timestamp,
        }),
        category("c4", "d3", {
          name: "Inherited archive",
        }),
      ],
      subcategories: [],
      tags: [],
    });
  }

  it("provides active domains for category creation", () => {
    const parents = getOrganizationEditorParents(
      hierarchy(),
      "category",
    );

    expect(parents).toEqual([
      { id: "d1", name: "Professional" },
      { id: "d2", name: "Personal" },
    ]);
  });

  it("excludes directly archived domains", () => {
    const parents = getOrganizationEditorParents(
      hierarchy(),
      "category",
    );

    expect(
      parents.some((parent) => parent.id === "d3"),
    ).toBe(false);
  });

  it("provides effectively active categories", () => {
    const parents = getOrganizationEditorParents(
      hierarchy(),
      "subcategory",
    );

    expect(
      parents.map((parent) => parent.id),
    ).toEqual(["c1", "c2"]);
  });

  it("excludes directly archived categories", () => {
    const parents = getOrganizationEditorParents(
      hierarchy(),
      "subcategory",
    );

    expect(
      parents.some((parent) => parent.id === "c3"),
    ).toBe(false);
  });

  it("excludes categories beneath archived domains", () => {
    const parents = getOrganizationEditorParents(
      hierarchy(),
      "subcategory",
    );

    expect(
      parents.some((parent) => parent.id === "c4"),
    ).toBe(false);
  });

  it("distinguishes identically named categories", () => {
    const parents = getOrganizationEditorParents(
      hierarchy(),
      "subcategory",
    );

    expect(parents).toEqual([
      {
        id: "c1",
        name: "Professional / Development",
      },
      {
        id: "c2",
        name: "Personal / Development",
      },
    ]);
  });

  it.each(["domain", "tag"] as const)(
    "does not require a parent for %s creation",
    (kind) => {
      expect(
        getOrganizationEditorParents(
          hierarchy(),
          kind,
        ),
      ).toEqual([]);
    },
  );

  it.each(["category", "subcategory"] as const)(
    "returns no %s parents for an empty organization",
    (kind) => {
      const empty = buildOrganizationHierarchy({
        domains: [],
        categories: [],
        subcategories: [],
        tags: [],
      });

      expect(
        getOrganizationEditorParents(empty, kind),
      ).toEqual([]);
    },
  );
});

describe("Hierarchy-aware creation ordering", () => {
  function hierarchy() {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", { order: 2 }),
        domain("d2", { order: 5 }),
        domain("d3", {
          order: 8,
          archivedAt: timestamp,
        }),
        domain("d4", { order: 1 }),
      ],
      categories: [
        category("c1", "d1", { order: 2 }),
        category("c2", "d1", {
          order: 6,
          archivedAt: timestamp,
        }),
        category("c3", "d2", { order: 50 }),
        category("c4", "d2", { order: 1 }),
      ],
      subcategories: [
        subcategory("s1", "c1", { order: 3 }),
        subcategory("s2", "c1", {
          order: 7,
          archivedAt: timestamp,
        }),
        subcategory("s3", "c3", { order: 99 }),
      ],
      tags: [tag("t1")],
    });
  }

  it("appends domains after all existing domains", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "domain",
        "",
      ),
    ).toBe(9);
  });

  it("includes archived category siblings", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "category",
        "d1",
      ),
    ).toBe(7);
  });

  it("isolates category ordering by parent domain", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "category",
        "d2",
      ),
    ).toBe(51);
  });

  it("includes archived subcategory siblings", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "subcategory",
        "c1",
      ),
    ).toBe(8);
  });

  it("isolates subcategory ordering by parent category", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "subcategory",
        "c3",
      ),
    ).toBe(100);
  });

  it("starts categories at zero beneath an empty domain", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "category",
        "d4",
      ),
    ).toBe(0);
  });

  it("starts subcategories at zero beneath an empty category", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "subcategory",
        "c4",
      ),
    ).toBe(0);
  });

  it("does not assign meaningful ordering to tags", () => {
    expect(
      getOrganizationCreationOrder(
        hierarchy(),
        "tag",
        "",
      ),
    ).toBe(0);
  });

  it("starts domain ordering at zero in an empty organization", () => {
    const empty = buildOrganizationHierarchy({
      domains: [],
      categories: [],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationCreationOrder(
        empty,
        "domain",
        "",
      ),
    ).toBe(0);
  });
});

describe("Organization edit target resolution", () => {
  function hierarchy() {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          version: 3,
          description: "Domain description",
          color: "#22c55e",
          icon: "book-open",
        }),
        domain("d2", {
          archivedAt: timestamp,
        }),
      ],
      categories: [
        category("c1", "d1", { version: 4 }),
        category("c2", "d1", {
          archivedAt: timestamp,
        }),
        category("c3", "d2"),
      ],
      subcategories: [
        subcategory("s1", "c1", { version: 5 }),
        subcategory("s2", "c2"),
        subcategory("s3", "c3"),
      ],
      tags: [
        tag("t1", { version: 6 }),
        tag("t2", { archivedAt: timestamp }),
      ],
    });
  }

  it.each([
    ["domain", "d1", 3],
    ["category", "c1", 4],
    ["subcategory", "s1", 5],
    ["tag", "t1", 6],
  ] as const)(
    "resolves an active %s with its original version",
    (kind, id, version) => {
      const target = resolveOrganizationEditTarget(
        hierarchy(),
        kind,
        id,
      );

      expect(target).toMatchObject({
        kind,
        entity: {
          id,
          version,
        },
      });
    },
  );

  it("preserves editable metadata", () => {
    const target = resolveOrganizationEditTarget(
      hierarchy(),
      "domain",
      "d1",
    );

    expect(target?.entity).toMatchObject({
      description: "Domain description",
      color: "#22c55e",
      icon: "book-open",
    });
  });

  it("preserves the category parent", () => {
    expect(
      resolveOrganizationEditTarget(
        hierarchy(),
        "category",
        "c1",
      )?.parentId,
    ).toBe("d1");
  });

  it("preserves the subcategory parent", () => {
    expect(
      resolveOrganizationEditTarget(
        hierarchy(),
        "subcategory",
        "s1",
      )?.parentId,
    ).toBe("c1");
  });

  it.each([
    ["domain", "d2"],
    ["category", "c2"],
    ["category", "c3"],
    ["subcategory", "s2"],
    ["subcategory", "s3"],
    ["tag", "t2"],
  ] as const)(
    "rejects an effectively archived %s",
    (kind, id) => {
      expect(
        resolveOrganizationEditTarget(
          hierarchy(),
          kind,
          id,
        ),
      ).toBeNull();
    },
  );

  it.each([
    "domain",
    "category",
    "subcategory",
    "tag",
  ] as const)(
    "rejects a missing %s",
    (kind) => {
      expect(
        resolveOrganizationEditTarget(
          hierarchy(),
          kind,
          "missing",
        ),
      ).toBeNull();
    },
  );

  it("returns a separate entity snapshot", () => {
    const source = hierarchy();

    const target = resolveOrganizationEditTarget(
      source,
      "domain",
      "d1",
    );

    expect(target?.entity)
      .not.toBe(source.domains[0].entity);

    expect(target?.entity)
      .toEqual(source.domains[0].entity);
  });
});

describe("Organization edit availability", () => {
  function hierarchy(version = 1) {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", { version }),
        domain("d2"),
      ],
      categories: [
        category("c1", "d1"),
      ],
      subcategories: [],
      tags: [],
    });
  }

  it("allows an unchanged entity version", () => {
    const source = hierarchy();

    const target = resolveOrganizationEditTarget(
      source,
      "domain",
      "d1",
    )!;

    expect(
      getOrganizationEditAvailability(
        hierarchy(),
        target,
      ),
    ).toBe("current");
  });

  it("detects an authoritative version change", () => {
    const target = resolveOrganizationEditTarget(
      hierarchy(1),
      "domain",
      "d1",
    )!;

    expect(
      getOrganizationEditAvailability(
        hierarchy(2),
        target,
      ),
    ).toBe("changed");

    expect(target.entity?.version).toBe(1);
  });

  it("detects a changed parent", () => {
    const target = resolveOrganizationEditTarget(
      hierarchy(),
      "category",
      "c1",
    )!;

    const moved = buildOrganizationHierarchy({
      domains: [
        domain("d1"),
        domain("d2"),
      ],
      categories: [
        category("c1", "d2"),
      ],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationEditAvailability(
        moved,
        target,
      ),
    ).toBe("changed");

    expect(target.parentId).toBe("d1");
  });

  it("detects a newly archived entity", () => {
    const target = resolveOrganizationEditTarget(
      hierarchy(),
      "domain",
      "d1",
    )!;

    const archived = buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          archivedAt: timestamp,
        }),
      ],
      categories: [],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationEditAvailability(
        archived,
        target,
      ),
    ).toBe("unavailable");
  });

  it("detects newly inherited archival", () => {
    const target = resolveOrganizationEditTarget(
      hierarchy(),
      "category",
      "c1",
    )!;

    const archived = buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          archivedAt: timestamp,
        }),
      ],
      categories: [
        category("c1", "d1"),
      ],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationEditAvailability(
        archived,
        target,
      ),
    ).toBe("unavailable");
  });

  it("detects a missing editing target", () => {
    const target = resolveOrganizationEditTarget(
      hierarchy(),
      "domain",
      "d1",
    )!;

    const empty = buildOrganizationHierarchy({
      domains: [],
      categories: [],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationEditAvailability(
        empty,
        target,
      ),
    ).toBe("unavailable");
  });

  it("does not apply edit version checks to creation", () => {
    expect(
      getOrganizationEditAvailability(
        hierarchy(),
        { kind: "domain" },
      ),
    ).toBe("current");
  });
});

describe("Organization movement eligibility", () => {
  function hierarchy(version = 3) {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1"),
        domain("d2"),
        domain("d3", {
          archivedAt: timestamp,
        }),
      ],
      categories: [
        category("c1", "d1", {
          version,
        }),
        category("c2", "d1"),
        category("c3", "d2"),
        category("c4", "d2", {
          archivedAt: timestamp,
        }),
        category("c5", "d3"),
      ],
      subcategories: [
        subcategory("s1", "c1", {
          version: 5,
        }),
        subcategory("s2", "c4"),
        subcategory("s3", "c5"),
      ],
      tags: [],
    });
  }

  it("resolves a category movement target", () => {
    expect(
      resolveOrganizationMovementTarget(
        hierarchy(),
        "category",
        "c1",
      ),
    ).toEqual({
      kind: "category",
      entityId: "c1",
      expectedVersion: 3,
      name: "c1",
      parentId: "d1",
    });
  });

  it("resolves a subcategory movement target", () => {
    expect(
      resolveOrganizationMovementTarget(
        hierarchy(),
        "subcategory",
        "s1",
      ),
    ).toEqual({
      kind: "subcategory",
      entityId: "s1",
      expectedVersion: 5,
      name: "s1",
      parentId: "c1",
    });
  });

  it("excludes the current domain and archived domains", () => {
    const source = hierarchy();

    const target =
      resolveOrganizationMovementTarget(
        source,
        "category",
        "c1",
      )!;

    expect(
      getOrganizationMovementDestinations(
        source,
        target,
      ).map((parent) => parent.id),
    ).toEqual(["d2"]);
  });

  it("provides effectively active alternative categories", () => {
    const source = hierarchy();

    const target =
      resolveOrganizationMovementTarget(
        source,
        "subcategory",
        "s1",
      )!;

    expect(
      getOrganizationMovementDestinations(
        source,
        target,
      ).map((parent) => parent.id),
    ).toEqual(["c2", "c3"]);
  });

  it.each([
    ["category", "c4"],
    ["category", "c5"],
    ["subcategory", "s2"],
    ["subcategory", "s3"],
  ] as const)(
    "rejects an archived %s movement target",
    (kind, id) => {
      expect(
        resolveOrganizationMovementTarget(
          hierarchy(),
          kind,
          id,
        ),
      ).toBeNull();
    },
  );

  it("rejects missing movement targets", () => {
    expect(
      resolveOrganizationMovementTarget(
        hierarchy(),
        "category",
        "missing",
      ),
    ).toBeNull();
  });

  it("permits movement to an active alternative parent", () => {
    const source = hierarchy();

    const target =
      resolveOrganizationMovementTarget(
        source,
        "category",
        "c1",
      )!;

    expect(
      canMoveOrganizationEntity(
        source,
        target,
        "d2",
      ),
    ).toBe(true);
  });

  it.each(["d1", "d3", "missing", ""])(
    "rejects an ineligible destination: %s",
    (destination) => {
      const source = hierarchy();

      const target =
        resolveOrganizationMovementTarget(
          source,
          "category",
          "c1",
        )!;

      expect(
        canMoveOrganizationEntity(
          source,
          target,
          destination,
        ),
      ).toBe(false);
    },
  );

  it("blocks movement after a version change", () => {
    const target =
      resolveOrganizationMovementTarget(
        hierarchy(3),
        "category",
        "c1",
      )!;

    expect(
      getOrganizationMovementAvailability(
        hierarchy(4),
        target,
      ),
    ).toBe("changed");

    expect(
      canMoveOrganizationEntity(
        hierarchy(4),
        target,
        "d2",
      ),
    ).toBe(false);
  });

  it("blocks movement after the source parent changes", () => {
    const target =
      resolveOrganizationMovementTarget(
        hierarchy(),
        "category",
        "c1",
      )!;

    const moved = buildOrganizationHierarchy({
      domains: [
        domain("d1"),
        domain("d2"),
      ],
      categories: [
        category("c1", "d2", {
          version: 3,
        }),
      ],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationMovementAvailability(
        moved,
        target,
      ),
    ).toBe("changed");
  });

  it("blocks movement when the destination becomes archived", () => {
    const target =
      resolveOrganizationMovementTarget(
        hierarchy(),
        "category",
        "c1",
      )!;

    const changed = buildOrganizationHierarchy({
      domains: [
        domain("d1"),
        domain("d2", {
          archivedAt: timestamp,
        }),
      ],
      categories: [
        category("c1", "d1", {
          version: 3,
        }),
      ],
      subcategories: [],
      tags: [],
    });

    expect(
      canMoveOrganizationEntity(
        changed,
        target,
        "d2",
      ),
    ).toBe(false);
  });

  it("blocks movement when the source becomes archived", () => {
    const target =
      resolveOrganizationMovementTarget(
        hierarchy(),
        "category",
        "c1",
      )!;

    const changed = buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          archivedAt: timestamp,
        }),
        domain("d2"),
      ],
      categories: [
        category("c1", "d1", {
          version: 3,
        }),
      ],
      subcategories: [],
      tags: [],
    });

    expect(
      getOrganizationMovementAvailability(
        changed,
        target,
      ),
    ).toBe("unavailable");

    expect(
      canMoveOrganizationEntity(
        changed,
        target,
        "d2",
      ),
    ).toBe(false);
  });

  it("handles an organization with no alternative parents", () => {
    const source = buildOrganizationHierarchy({
      domains: [domain("d1")],
      categories: [category("c1", "d1")],
      subcategories: [],
      tags: [],
    });

    const target =
      resolveOrganizationMovementTarget(
        source,
        "category",
        "c1",
      )!;

    expect(
      getOrganizationMovementDestinations(
        source,
        target,
      ),
    ).toEqual([]);
  });
});

describe("Organization movement parent presentation", () => {
  function hierarchy() {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          name: "Professional",
        }),
      ],
      categories: [
        category("c1", "d1", {
          name: "Software Development",
        }),
      ],
      subcategories: [
        subcategory("s1", "c1"),
      ],
      tags: [],
    });
  }

  it("resolves the current domain name", () => {
    const source = hierarchy();

    const target =
      resolveOrganizationMovementTarget(
        source,
        "category",
        "c1",
      )!;

    expect(
      getOrganizationMovementParentName(
        source,
        target,
      ),
    ).toBe("Professional");
  });

  it("includes the domain in the current category label", () => {
    const source = hierarchy();

    const target =
      resolveOrganizationMovementTarget(
        source,
        "subcategory",
        "s1",
      )!;

    expect(
      getOrganizationMovementParentName(
        source,
        target,
      ),
    ).toBe(
      "Professional / Software Development",
    );
  });

  it.each([
    ["category", "c1"],
    ["subcategory", "s1"],
  ] as const)(
    "handles a missing %s parent",
    (kind, id) => {
      const source = hierarchy();

      const target =
        resolveOrganizationMovementTarget(
          source,
          kind,
          id,
        )!;

      expect(
        getOrganizationMovementParentName(
          source,
          {
            ...target,
            parentId: "missing",
          },
        ),
      ).toBeNull();
    },
  );
});

describe("Organization lifecycle eligibility", () => {
  function hierarchy(version = 3) {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", { version }),
        domain("d2", {
          archivedAt: timestamp,
        }),
      ],
      categories: [
        category("c1", "d1", {
          archivedAt: timestamp,
        }),
        category("c2", "d2"),
        category("c3", "d2", {
          archivedAt: timestamp,
        }),
        category("c4", "d1"),
      ],
      subcategories: [
        subcategory("s1", "c4", {
          archivedAt: timestamp,
        }),
        subcategory("s2", "c1", {
          archivedAt: timestamp,
        }),
        subcategory("s3", "c2"),
      ],
      tags: [
        tag("t1", {
          archivedAt: timestamp,
        }),
      ],
    });
  }

  it.each([
    ["domain", "d2", true],
    ["category", "c1", true],
    ["category", "c2", false],
    ["category", "c3", false],
    ["subcategory", "s1", true],
    ["subcategory", "s2", false],
    ["subcategory", "s3", false],
    ["tag", "t1", true],
    ["domain", "d1", false],
  ] as const)(
    "evaluates restoration of %s %s",
    (kind, id, expected) => {
      const source = hierarchy();

      const target =
        resolveOrganizationActionTarget(
          source,
          kind,
          id,
        )!;

      expect(
        canRestoreOrganizationTarget(
          source,
          target,
        ),
      ).toBe(expected);
    },
  );

  it("preserves the original entity version", () => {
    const target =
      resolveOrganizationActionTarget(
        hierarchy(),
        "domain",
        "d1",
      );

    expect(target?.expectedVersion).toBe(3);
  });

  it("recognizes an unchanged target", () => {
    const source = hierarchy();

    const target =
      resolveOrganizationActionTarget(
        source,
        "domain",
        "d1",
      )!;

    expect(
      isOrganizationActionTargetCurrent(
        hierarchy(),
        target,
      ),
    ).toBe(true);
  });

  it("detects an authoritative version change", () => {
    const target =
      resolveOrganizationActionTarget(
        hierarchy(3),
        "domain",
        "d1",
      )!;

    expect(
      isOrganizationActionTargetCurrent(
        hierarchy(4),
        target,
      ),
    ).toBe(false);
  });

  it("rejects missing targets", () => {
    expect(
      resolveOrganizationActionTarget(
        hierarchy(),
        "tag",
        "missing",
      ),
    ).toBeNull();
  });
});

describe("Organization search", () => {
  function hierarchy() {
    return buildOrganizationHierarchy({
      domains: [
        domain("d1", {
          name: "Professional Development",
        }),
        domain("d2", {
          name: "Personal Growth",
        }),
      ],
      categories: [
        category("c1", "d1", {
          name: "Software Engineering",
        }),
        category("c2", "d1", {
          name: "Communication",
        }),
        category("c3", "d2", {
          name: "Wellbeing",
        }),
      ],
      subcategories: [
        subcategory("s1", "c1", {
          name: "React",
          description: "Frontend development",
        }),
        subcategory("s2", "c1", {
          name: "Databases",
        }),
        subcategory("s3", "c2", {
          name: "Public Speaking",
          archivedAt: timestamp,
        }),
      ],
      tags: [
        tag("t1", {
          name: "Important",
        }),
        tag("t2", {
          name: "Frontend",
        }),
      ],
    });
  }

  function active() {
    return filterOrganizationHierarchy(
      hierarchy(),
      "active",
    );
  }

  it.each(["", " ", "   "])(
    "preserves the visible hierarchy for empty search",
    (search) => {
      const source = active();

      expect(
        searchOrganizationHierarchy(source, search),
      ).toBe(source);
    },
  );

  it("preserves ancestor context for a subcategory match", () => {
    const result =
      searchOrganizationHierarchy(active(), "React");

    expect(result.domains).toHaveLength(1);
    expect(result.domains[0].entity.id).toBe("d1");
    expect(result.domains[0].categories).toHaveLength(1);

    expect(
      result.domains[0].categories[0]
        .subcategories.map((node) => node.entity.id),
    ).toEqual(["s1"]);
  });

  it("preserves descendants for a matching category", () => {
    const result = searchOrganizationHierarchy(
      active(),
      "Software Engineering",
    );

    expect(
      result.domains[0].categories[0].subcategories,
    ).toHaveLength(2);
  });

  it("preserves descendants for a matching domain", () => {
    const result = searchOrganizationHierarchy(
      active(),
      "Professional",
    );

    expect(result.domains).toHaveLength(1);
    expect(result.domains[0].categories).toHaveLength(2);
  });

  it("searches descriptions", () => {
    const result = searchOrganizationHierarchy(
      active(),
      "Frontend development",
    );

    expect(result.domains).toHaveLength(1);

    expect(
      result.domains[0].categories[0]
        .subcategories[0].entity.id,
    ).toBe("s1");
  });

  it("supports case-insensitive search", () => {
    expect(
      searchOrganizationHierarchy(
        active(),
        "rEaCt",
      ).domains,
    ).toHaveLength(1);
  });

  it("supports multiple search terms", () => {
    expect(
      searchOrganizationHierarchy(
        active(),
        "development frontend",
      ).domains,
    ).toHaveLength(1);
  });

  it("searches tags independently", () => {
    const result = searchOrganizationHierarchy(
      active(),
      "Important",
    );

    expect(result.domains).toEqual([]);
    expect(result.tags.map((node) => node.entity.id))
      .toEqual(["t1"]);
  });

  it("preserves archive filtering", () => {
    const result = searchOrganizationHierarchy(
      active(),
      "Public Speaking",
    );

    expect(result.domains).toEqual([]);
  });

  it("finds archived entities in archived views", () => {
    const archived = filterOrganizationHierarchy(
      hierarchy(),
      "archived",
    );

    expect(
      searchOrganizationHierarchy(
        archived,
        "Public Speaking",
      ).domains,
    ).toHaveLength(1);
  });

  it("handles unmatched searches", () => {
    expect(
      searchOrganizationHierarchy(
        active(),
        "no matching entity",
      ),
    ).toEqual({
      domains: [],
      tags: [],
    });
  });

  it("does not mutate the source hierarchy", () => {
    const source = active();
    const before = JSON.stringify(source);

    searchOrganizationHierarchy(source, "React");

    expect(JSON.stringify(source)).toBe(before);
  });

  it("counts matching entities and ancestor context", () => {
    const result = searchOrganizationHierarchy(
      active(),
      "React",
    );

    expect(
      countVisibleOrganizationEntities(result),
    ).toBe(3);
  });
});

describe("Growth association selection options", () => {
  const hierarchy = buildOrganizationHierarchy({
    domains: [
      domain("technology"),
      domain("archived-domain", {
        archivedAt: timestamp,
      }),
    ],
    categories: [
      category("software", "technology"),
      category("archived-category", "technology", {
        archivedAt: timestamp,
      }),
      category("inherited-category", "archived-domain"),
    ],
    subcategories: [
      subcategory("frontend", "software"),
      subcategory("inherited-subcategory", "archived-category"),
    ],
    tags: [
      tag("priority", {
        color: "#22c55e",
      }),
      tag("archived-tag", {
        archivedAt: timestamp,
      }),
    ],
  });

  it("creates selectable domain references", () => {
    expect(
      getGrowthOrganizationOptions(hierarchy),
    ).toContainEqual({
      reference: {
        kind: "domain",
        id: "technology",
      },
      label: "technology",
      available: true,
    });
  });

  it("includes full category paths", () => {
    expect(
      getGrowthOrganizationOptions(hierarchy),
    ).toContainEqual({
      reference: {
        kind: "category",
        id: "software",
      },
      label: "technology / software",
      available: true,
    });
  });

  it("includes full subcategory paths", () => {
    expect(
      getGrowthOrganizationOptions(hierarchy),
    ).toContainEqual({
      reference: {
        kind: "subcategory",
        id: "frontend",
      },
      label: "technology / software / frontend",
      available: true,
    });
  });

  it("marks directly archived organizations unavailable", () => {
    const options =
      getGrowthOrganizationOptions(hierarchy);

    expect(
      options.find(
        (option) =>
          option.reference.id === "archived-domain",
      )?.available,
    ).toBe(false);

    expect(
      options.find(
        (option) =>
          option.reference.id === "archived-category",
      )?.available,
    ).toBe(false);
  });

  it("marks inherited archival unavailable", () => {
    const options =
      getGrowthOrganizationOptions(hierarchy);

    expect(
      options.find(
        (option) =>
          option.reference.id === "inherited-category",
      )?.available,
    ).toBe(false);

    expect(
      options.find(
        (option) =>
          option.reference.id === "inherited-subcategory",
      )?.available,
    ).toBe(false);
  });

  it("preserves organization labels for archived references", () => {
    expect(
      getOrganizationReferenceLabel(
        getGrowthOrganizationOptions(hierarchy),
        {
          kind: "domain",
          id: "archived-domain",
        },
      ),
    ).toBe("archived-domain");
  });

  it("distinguishes references by kind and identity", () => {
    expect(
      getOrganizationReferenceKey({
        kind: "domain",
        id: "shared-id",
      }),
    ).not.toBe(
      getOrganizationReferenceKey({
        kind: "category",
        id: "shared-id",
      }),
    );
  });

  it("handles missing organization references", () => {
    expect(
      getOrganizationReferenceLabel([], {
        kind: "domain",
        id: "missing",
      }),
    ).toBe("Unavailable organization");
  });

  it("preserves tag colors", () => {
    expect(
      getGrowthTagOptions(hierarchy),
    ).toContainEqual({
      id: "priority",
      name: "priority",
      color: "#22c55e",
      available: true,
    });
  });

  it("marks archived tags unavailable", () => {
    expect(
      getGrowthTagOptions(hierarchy).find(
        (option) => option.id === "archived-tag",
      )?.available,
    ).toBe(false);
  });

  it("adds an unselected identifier", () => {
    expect(
      toggleGrowthSelection(["one"], "two"),
    ).toEqual(["one", "two"]);
  });

  it("removes a selected identifier", () => {
    expect(
      toggleGrowthSelection(
        ["one", "two"],
        "one",
      ),
    ).toEqual(["two"]);
  });

  it("does not mutate the existing selection", () => {
    const selected = ["one"];

    toggleGrowthSelection(selected, "two");

    expect(selected).toEqual(["one"]);
  });
});
