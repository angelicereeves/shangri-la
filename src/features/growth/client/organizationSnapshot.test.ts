import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildGrowthOrganizationSnapshot,
} from "./organizationSnapshot";

import type {
  GrowthOrganizationReadDocuments,
} from "./organizationSnapshot";

const USER_ID = "user-001";

const TIMESTAMP =
  "2026-12-16T10:00:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: USER_ID,
    schemaVersion: 1,
    version: 1,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
}

function domain(
  id: string,
  name: string,
  order = 0,
  archived = false,
) {
  return {
    id,
    data: {
      ...metadata(id),
      kind: "domain",
      name,
      normalizedName: name.toLowerCase(),
      order,
      ...(archived
        ? { archivedAt: TIMESTAMP }
        : {}),
    },
  };
}

function category(
  id: string,
  domainId: string,
  archived = false,
) {
  return {
    id,
    data: {
      ...metadata(id),
      kind: "category",
      domainId,
      name: "Software Development",
      normalizedName: "software development",
      order: 0,
      ...(archived
        ? { archivedAt: TIMESTAMP }
        : {}),
    },
  };
}

function subcategory(
  id: string,
  categoryId: string,
  archived = false,
) {
  return {
    id,
    data: {
      ...metadata(id),
      kind: "subcategory",
      categoryId,
      name: "TypeScript",
      normalizedName: "typescript",
      order: 0,
      ...(archived
        ? { archivedAt: TIMESTAMP }
        : {}),
    },
  };
}

function tag(
  id: string,
  name: string,
  archived = false,
) {
  return {
    id,
    data: {
      ...metadata(id),
      name,
      normalizedName: name.toLowerCase(),
      ...(archived
        ? { archivedAt: TIMESTAMP }
        : {}),
    },
  };
}

function fixture(options: {
  domainArchived?: boolean;
  categoryArchived?: boolean;
  subcategoryArchived?: boolean;
  tagArchived?: boolean;
} = {}): GrowthOrganizationReadDocuments {
  return {
    domains: [
      domain(
        "domain-001",
        "Professional Development",
        0,
        options.domainArchived,
      ),
    ],

    categories: [
      category(
        "category-001",
        "domain-001",
        options.categoryArchived,
      ),
      subcategory(
        "subcategory-001",
        "category-001",
        options.subcategoryArchived,
      ),
    ],

    tags: [
      tag(
        "tag-001",
        "Programming",
        options.tagArchived,
      ),
    ],
  };
}

function build(
  documents = fixture(),
  archive: "all" | "active" | "archived" = "all",
) {
  return buildGrowthOrganizationSnapshot(
    USER_ID,
    documents,
    archive,
  );
}

describe("Growth organization snapshot", () => {
  it("supports empty organization collections", () => {
    expect(build({
      domains: [],
      categories: [],
      tags: [],
    })).toStrictEqual({
      domains: [],
      categories: [],
      subcategories: [],
      tags: [],
    });
  });

  it("resolves all four organization entity kinds", () => {
    const result = build();

    expect(result.domains).toHaveLength(1);
    expect(result.categories).toHaveLength(1);
    expect(result.subcategories).toHaveLength(1);
    expect(result.tags).toHaveLength(1);

    for (const record of [
      ...result.domains,
      ...result.categories,
      ...result.subcategories,
      ...result.tags,
    ]) {
      expect(record.ownState).toBe("active");
      expect(record.effectiveState).toBe("active");
    }
  });

  it("derives effective archival from a domain", () => {
    const result = build(fixture({
      domainArchived: true,
    }));

    expect(result.domains[0]).toMatchObject({
      ownState: "archived",
      effectiveState: "archived",
    });

    expect(result.categories[0]).toMatchObject({
      ownState: "active",
      effectiveState: "archived",
    });

    expect(result.subcategories[0]).toMatchObject({
      ownState: "active",
      effectiveState: "archived",
    });

    expect(result.tags[0].effectiveState)
      .toBe("active");
  });

  it("derives effective archival from a category", () => {
    const result = build(fixture({
      categoryArchived: true,
    }));

    expect(result.domains[0].effectiveState)
      .toBe("active");

    expect(result.categories[0].ownState)
      .toBe("archived");

    expect(result.subcategories[0]).toMatchObject({
      ownState: "active",
      effectiveState: "archived",
    });
  });

  it("keeps subcategory and tag archival independent", () => {
    const result = build(fixture({
      subcategoryArchived: true,
      tagArchived: true,
    }));

    expect(result.domains[0].effectiveState)
      .toBe("active");

    expect(result.categories[0].effectiveState)
      .toBe("active");

    expect(result.subcategories[0].effectiveState)
      .toBe("archived");

    expect(result.tags[0].effectiveState)
      .toBe("archived");
  });

  it("filters effectively archived records from active results", () => {
    const result = build(
      fixture({ domainArchived: true }),
      "active",
    );

    expect(result.domains).toHaveLength(0);
    expect(result.categories).toHaveLength(0);
    expect(result.subcategories).toHaveLength(0);
    expect(result.tags).toHaveLength(1);
  });

  it("includes inherited archival in archived results", () => {
    const result = build(
      fixture({ domainArchived: true }),
      "archived",
    );

    expect(result.domains).toHaveLength(1);
    expect(result.categories).toHaveLength(1);
    expect(result.subcategories).toHaveLength(1);
    expect(result.tags).toHaveLength(0);
  });

  it("sorts domains by order, normalized name and identifier", () => {
    const result = build({
      domains: [
        domain("domain-004", "Zulu", 0),
        domain("domain-003", "Alpha", 2),
        domain("domain-002", "Alpha", 0),
        domain("domain-001", "Alpha", 0),
      ],
      categories: [],
      tags: [],
    });

    expect(result.domains.map(
      (record) => record.entity.id,
    )).toStrictEqual([
      "domain-001",
      "domain-002",
      "domain-004",
      "domain-003",
    ]);
  });

  it("sorts tags by normalized name and identifier", () => {
    const result = build({
      domains: [],
      categories: [],
      tags: [
        tag("tag-003", "Zulu"),
        tag("tag-002", "Alpha"),
        tag("tag-001", "Alpha"),
      ],
    });

    expect(result.tags.map(
      (record) => record.entity.id,
    )).toStrictEqual([
      "tag-001",
      "tag-002",
      "tag-003",
    ]);
  });

  it("rejects a missing parent domain", () => {
    expect(() => build({
      ...fixture(),
      domains: [],
    })).toThrow(
      "Growth category parent domain is missing.",
    );
  });

  it("rejects a missing parent category", () => {
    expect(() => build({
      ...fixture(),
      categories: [
        subcategory(
          "subcategory-001",
          "missing-category",
        ),
      ],
    })).toThrow(
      "Growth subcategory parent category is missing.",
    );
  });

  it("rejects a subcategory used as a category parent", () => {
    expect(() => build({
      ...fixture(),
      categories: [
        category("category-001", "domain-001"),
        subcategory("subcategory-001", "category-001"),
        subcategory("subcategory-002", "subcategory-001"),
      ],
    })).toThrow(
      "Growth subcategory parent category is missing.",
    );
  });

  it("rejects stored ownership mismatches", () => {
    const document = domain("domain-001", "Professional");

    expect(() => build({
      ...fixture(),
      domains: [{
        ...document,
        data: {
          ...document.data,
          userId: "another-user",
        },
      }],
    })).toThrow(
      "Stored Growth entity ownership mismatch.",
    );
  });

  it("rejects stored document identifier mismatches", () => {
    const document = domain("domain-001", "Professional");

    expect(() => build({
      ...fixture(),
      domains: [{
        ...document,
        id: "different-domain",
      }],
    })).toThrow(
      "Stored Growth entity identifier mismatch.",
    );
  });

  it("rejects malformed canonical documents", () => {
    const document = domain("domain-001", "Professional");

    expect(() => build({
      ...fixture(),
      domains: [{
        ...document,
        data: {
          ...document.data,
          normalizedName: "incorrect-name",
        },
      }],
    })).toThrow(
      "Invalid stored Growth organization document.",
    );
  });

  it("rejects duplicate document identifiers", () => {
    const document = domain("domain-001", "Professional");

    expect(() => build({
      domains: [document, document],
      categories: [],
      tags: [],
    })).toThrow(
      "Duplicate Growth organization identifier.",
    );
  });

  it("validates archived documents before filtering", () => {
    const document = domain(
      "domain-001",
      "Professional",
      0,
      true,
    );

    expect(() => build({
      domains: [{
        ...document,
        data: {
          ...document.data,
          userId: "another-user",
        },
      }],
      categories: [],
      tags: [],
    }, "active")).toThrow(
      "Stored Growth entity ownership mismatch.",
    );
  });

  it("does not mutate the supplied documents", () => {
    const documents = fixture();
    const before = structuredClone(documents);

    build(documents);

    expect(documents).toStrictEqual(before);
  });
});
