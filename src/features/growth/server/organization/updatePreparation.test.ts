import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
} from "./entityConstruction";

import {
  applyGrowthOrganizationChanges,
  applyGrowthTagChanges,
} from "./editableFields";

import {
  prepareGrowthDomainUpdate,
  prepareGrowthCategoryUpdate,
  prepareGrowthSubcategoryUpdate,
  prepareGrowthTagUpdate,
  type GrowthOrganizationUpdateContext,
  type GrowthOrganizationUpdateInput,
  type GrowthPreparedOrganizationUpdate,
  type GrowthUpdatableOrganizationEntity,
} from "./updatePreparation";

/* =========================================================
   Fixtures
========================================================= */

const CREATED = "2026-12-13T12:00:00.000Z";

const UPDATED = "2026-12-13T13:00:00.000Z";

const LATER = "2026-12-13T14:00:00.000Z";

const creationContext = {
  userId: "user-1",
  generatedEntityId: "entity-1",
  timestamp: CREATED,
};

const presentation = {
  name: "Programming",
  description: "Original description",
  color: "#123456",
};

const organizationPresentation = {
  ...presentation,
  icon: "code",
  order: 4,
};

const domain = createGrowthDomainCandidate(
  creationContext,
  organizationPresentation,
).entity;

const category = createGrowthCategoryCandidate(
  creationContext,
  {
    ...organizationPresentation,
    domainId: "domain-1",
  },
).entity;

const subcategory = createGrowthSubcategoryCandidate(
  creationContext,
  {
    ...organizationPresentation,
    categoryId: "category-1",
  },
).entity;

const tag = createGrowthTagCandidate(
  creationContext,
  presentation,
).entity;

const context: GrowthOrganizationUpdateContext =
  Object.freeze({
    userId: domain.userId,
    documentId: domain.id,
    expectedVersion: domain.version,
    timestamp: UPDATED,
  });

function createFixture<
  Entity extends GrowthUpdatableOrganizationEntity,
>(
  label: string,
  stored: Readonly<Entity>,
  prepare: (
    context: GrowthOrganizationUpdateContext,
    input: GrowthOrganizationUpdateInput<Entity>,
  ) => GrowthPreparedOrganizationUpdate<Entity>,
) {
  return {
    label,

    stored,

    run(
      changes: Record<string, unknown> = {},
      changed = true,
      contextChanges:
        Partial<GrowthOrganizationUpdateContext> = {},
    ) {
      const candidate = {
        ...stored,
        ...changes,
      } as Entity;

      return prepare(
        {
          ...context,
          ...contextChanges,
        },
        {
          stored,
          candidate,
          changed,
        },
      );
    },
  };
}

const fixtures = [
  createFixture(
    "domain",
    domain,
    prepareGrowthDomainUpdate,
  ),
  createFixture(
    "category",
    category,
    prepareGrowthCategoryUpdate,
  ),
  createFixture(
    "subcategory",
    subcategory,
    prepareGrowthSubcategoryUpdate,
  ),
  createFixture(
    "tag",
    tag,
    prepareGrowthTagUpdate,
  ),
];

/* =========================================================
   Shared update preparation guarantees
========================================================= */

describe.each(fixtures)(
  "$label update preparation",
  ({ stored, run }) => {
    it("prepares a meaningful update", () => {
      const result = run({
        description: "Updated description",
      });

      expect(result).toEqual({
        entity: {
          ...stored,
          description: "Updated description",
          version: stored.version + 1,
          updatedAt: UPDATED,
        },
        version: stored.version + 1,
        changed: true,
        document: {
          ...stored,
          description: "Updated description",
          version: stored.version + 1,
          updatedAt: UPDATED,
        },
      });
    });

    it("preserves metadata for unchanged mutations", () => {
      const result = run({}, false);

      expect(result).toEqual({
        entity: stored,
        version: stored.version,
        changed: false,
        document: null,
      });
    });

    it("does not rewrite an unchanged document", () => {
      const result = run(
        { name: stored.name },
        false,
      );

      expect(result.changed).toBe(false);

      expect(result.document).toBeNull();
    });

    it("advances the version exactly once", () => {
      const result = run({
        name: "Learning",
        normalizedName: "learning",
        description: "Updated",
        color: "#FFFFFF",
      });

      expect(result.version).toBe(
        stored.version + 1,
      );
    });

    it("preserves immutable metadata", () => {
      const result = run({
        description: "Updated",
      });

      expect(result.entity).toMatchObject({
        id: stored.id,
        userId: stored.userId,
        schemaVersion: stored.schemaVersion,
        createdAt: stored.createdAt,
      });
    });

    it("uses the supplied stable timestamp", () => {
      const result = run(
        { description: "Updated" },
        true,
        { timestamp: LATER },
      );

      expect(result.entity.updatedAt).toBe(LATER);
    });

    it("permits equal consecutive timestamps", () => {
      const result = run(
        { description: "Updated" },
        true,
        { timestamp: stored.updatedAt },
      );

      expect(result.entity.updatedAt).toBe(
        stored.updatedAt,
      );

      expect(result.version).toBe(
        stored.version + 1,
      );
    });

    it("rejects a stale expected version", () => {
      expect(() =>
        run(
          { description: "Updated" },
          true,
          {
            expectedVersion: stored.version + 1,
          },
        ),
      ).toThrow(
        "The record has changed since it was loaded.",
      );
    });

    it("rejects a stale expected version for a no-op", () => {
      expect(() =>
        run(
          {},
          false,
          {
            expectedVersion: stored.version + 1,
          },
        ),
      ).toThrow(
        "The record has changed since it was loaded.",
      );
    });

    it("rejects an invalid expected version", () => {
      expect(() =>
        run(
          {},
          false,
          { expectedVersion: 0 },
        ),
      ).toThrow(
        "The expected entity version is invalid.",
      );
    });

    it("rejects a false change indicator for modified data", () => {
      expect(() =>
        run(
          { description: "Updated" },
          false,
        ),
      ).toThrow(
        "Organization update change indicator does not match the candidate.",
      );
    });

    it("rejects a true change indicator for identical data", () => {
      expect(() =>
        run({}, true),
      ).toThrow(
        "Organization update change indicator does not match the candidate.",
      );
    });

    it("rejects a nonboolean change indicator", () => {
      expect(() =>
        run(
          {},
          "false" as unknown as boolean,
        ),
      ).toThrow(
        "Invalid organization update change indicator.",
      );
    });

    it("rejects an earlier update timestamp", () => {
      expect(() =>
        run(
          { description: "Updated" },
          true,
          {
            timestamp:
              "2026-12-13T11:00:00.000Z",
          },
        ),
      ).toThrow(
        "Growth entity update timestamp precedes its previous update.",
      );
    });

    it("rejects a missing server timestamp", () => {
      expect(() =>
        run(
          {},
          false,
          {
            timestamp:
              undefined as unknown as string,
          },
        ),
      ).toThrow(
        "Organization update requires a server timestamp.",
      );
    });

    it("rejects an invalid server timestamp", () => {
      expect(() =>
        run(
          {},
          false,
          { timestamp: "invalid" },
        ),
      ).toThrow();
    });

    it("rejects an incorrect document identity", () => {
      expect(() =>
        run(
          {},
          false,
          { documentId: "other-entity" },
        ),
      ).toThrow();
    });

    it("rejects an incorrect owner identity", () => {
      expect(() =>
        run(
          {},
          false,
          { userId: "other-user" },
        ),
      ).toThrow();
    });

    it("does not mutate the authoritative entity", () => {
      const before = structuredClone(stored);

      run({
        description: "Updated",
      });

      expect(stored).toEqual(before);
    });

    it("returns independent results", () => {
      const first = run({
        description: "Updated",
      });

      const second = run({
        description: "Updated",
      });

      expect(first).toEqual(second);

      expect(first.entity).not.toBe(second.entity);

      expect(first.document).not.toBe(second.document);
    });

    it.each([
      { id: "other-entity" },
      { userId: "other-user" },
      { schemaVersion: 99 },
      { createdAt: UPDATED },
      { updatedAt: UPDATED },
      { version: 99 },
    ])(
      "rejects candidate metadata modifications: %j",
      (changes) => {
        expect(() =>
          run(changes),
        ).toThrow();
      },
    );

    it.each([
      { name: "" },
      { normalizedName: "incorrect" },
      { description: null },
      { description: undefined },
      { color: "red" },
      { unexpectedField: true },
    ])(
      "rejects invalid candidate fields: %j",
      (changes) => {
        expect(() =>
          run(changes),
        ).toThrow();
      },
    );
  },
);

/* =========================================================
   Editable field integration
========================================================= */

describe("editable field integration", () => {
  it("prepares a domain rename", () => {
    const changes = applyGrowthOrganizationChanges(
      domain,
      { name: "Learning" },
    );

    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate: changes.candidate,
        changed: changes.changed,
      },
    );

    expect(result.entity.name).toBe("Learning");

    expect(result.entity.normalizedName).toBe(
      "learning",
    );

    expect(result.changed).toBe(true);
  });

  it("prepares a capitalization-only rename", () => {
    const changes = applyGrowthOrganizationChanges(
      domain,
      { name: "PROGRAMMING" },
    );

    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate: changes.candidate,
        changed: changes.changed,
      },
    );

    expect(result.changed).toBe(true);

    expect(result.entity.normalizedName).toBe(
      domain.normalizedName,
    );
  });

  it("prepares optional organization field removal", () => {
    const changes = applyGrowthOrganizationChanges(
      domain,
      {
        description: null,
        color: null,
        icon: null,
      },
    );

    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate: changes.candidate,
        changed: changes.changed,
      },
    );

    expect(result.changed).toBe(true);

    for (const field of [
      "description",
      "color",
      "icon",
    ]) {
      expect(
        Object.hasOwn(result.entity, field),
      ).toBe(false);

      expect(
        Object.hasOwn(result.document!, field),
      ).toBe(false);
    }
  });

  it("prepares optional tag field removal", () => {
    const changes = applyGrowthTagChanges(
      tag,
      {
        description: null,
        color: null,
      },
    );

    const result = prepareGrowthTagUpdate(
      context,
      {
        stored: tag,
        candidate: changes.candidate,
        changed: changes.changed,
      },
    );

    expect(result.changed).toBe(true);

    expect(
      Object.hasOwn(result.entity, "description"),
    ).toBe(false);

    expect(
      Object.hasOwn(result.entity, "color"),
    ).toBe(false);
  });

  it("preserves an editable-field no-op", () => {
    const changes = applyGrowthOrganizationChanges(
      domain,
      { name: domain.name },
    );

    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate: changes.candidate,
        changed: changes.changed,
      },
    );

    expect(result.changed).toBe(false);

    expect(result.document).toBeNull();
  });
});

/* =========================================================
   Movement and ordering preparation
========================================================= */

describe("movement and ordering preparation", () => {
  it("prepares a category parent change", () => {
    const result = prepareGrowthCategoryUpdate(
      context,
      {
        stored: category,
        candidate: {
          ...category,
          domainId: "domain-2",
        },
        changed: true,
      },
    );

    expect(result.entity.domainId).toBe("domain-2");

    expect(result.entity.id).toBe(category.id);
  });

  it("prepares a subcategory parent change", () => {
    const result = prepareGrowthSubcategoryUpdate(
      context,
      {
        stored: subcategory,
        candidate: {
          ...subcategory,
          categoryId: "category-2",
        },
        changed: true,
      },
    );

    expect(result.entity.categoryId).toBe(
      "category-2",
    );

    expect(result.entity.id).toBe(subcategory.id);
  });

  it("rejects a category becoming its own parent", () => {
    expect(() =>
      prepareGrowthCategoryUpdate(
        context,
        {
          stored: category,
          candidate: {
            ...category,
            domainId: category.id,
          },
          changed: true,
        },
      ),
    ).toThrow();
  });

  it("rejects a subcategory becoming its own parent", () => {
    expect(() =>
      prepareGrowthSubcategoryUpdate(
        context,
        {
          stored: subcategory,
          candidate: {
            ...subcategory,
            categoryId: subcategory.id,
          },
          changed: true,
        },
      ),
    ).toThrow();
  });

  it("prepares a reorder operation", () => {
    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate: {
          ...domain,
          order: 0,
        },
        changed: true,
      },
    );

    expect(result.entity.order).toBe(0);
  });

  it("rejects an invalid order", () => {
    expect(() =>
      prepareGrowthDomainUpdate(
        context,
        {
          stored: domain,
          candidate: {
            ...domain,
            order: -1,
          },
          changed: true,
        },
      ),
    ).toThrow();
  });
});

/* =========================================================
   Archive and restore preparation
========================================================= */

describe.each(fixtures)(
  "$label archive preparation",
  ({ run, stored }) => {
    it("prepares an archive with a new lifecycle timestamp", () => {
      const result = run({
        archivedAt: UPDATED,
      });

      expect(result.entity.archivedAt).toBe(UPDATED);

      expect(result.entity.updatedAt).toBe(UPDATED);

      expect(result.version).toBe(
        stored.version + 1,
      );
    });

    it("rejects an archive timestamp after the update", () => {
      expect(() =>
        run({
          archivedAt: LATER,
        }),
      ).toThrow();
    });

    it("rejects an archive timestamp before creation", () => {
      expect(() =>
        run({
          archivedAt:
            "2026-12-13T11:00:00.000Z",
        }),
      ).toThrow();
    });
  },
);

describe("restore preparation", () => {
  it("removes the archive timestamp from the final document", () => {
    const archived = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate: {
          ...domain,
          archivedAt: UPDATED,
        },
        changed: true,
      },
    );

    const candidate = {
      ...archived.entity,
    };

    delete candidate.archivedAt;

    const restored = prepareGrowthDomainUpdate(
      {
        ...context,
        expectedVersion: archived.version,
        timestamp: LATER,
      },
      {
        stored: archived.entity,
        candidate,
        changed: true,
      },
    );

    expect(restored.changed).toBe(true);

    expect(restored.version).toBe(
      archived.version + 1,
    );

    expect(restored.entity.updatedAt).toBe(LATER);

    expect(
      Object.hasOwn(restored.entity, "archivedAt"),
    ).toBe(false);

    expect(
      Object.hasOwn(restored.document!, "archivedAt"),
    ).toBe(false);
  });
});

/* =========================================================
   Version limits and stored integrity
========================================================= */

describe("version limits and stored integrity", () => {
  it("rejects a changed mutation at the maximum version", () => {
    const stored = {
      ...domain,
      version:
        GROWTH_VALIDATION_LIMITS.maximumVersion,
    };

    expect(() =>
      prepareGrowthDomainUpdate(
        {
          ...context,
          expectedVersion: stored.version,
        },
        {
          stored,
          candidate: {
            ...stored,
            description: "Updated",
          },
          changed: true,
        },
      ),
    ).toThrow(
      "The entity version limit has been reached.",
    );
  });

  it("permits an unchanged mutation at the maximum version", () => {
    const stored = {
      ...domain,
      version:
        GROWTH_VALIDATION_LIMITS.maximumVersion,
    };

    const result = prepareGrowthDomainUpdate(
      {
        ...context,
        expectedVersion: stored.version,
      },
      {
        stored,
        candidate: { ...stored },
        changed: false,
      },
    );

    expect(result.changed).toBe(false);

    expect(result.version).toBe(stored.version);

    expect(result.document).toBeNull();
  });

  it("rejects a corrupted stored normalized name", () => {
    const stored = {
      ...domain,
      normalizedName: "incorrect",
    };

    expect(() =>
      prepareGrowthDomainUpdate(
        context,
        {
          stored,
          candidate: { ...stored },
          changed: false,
        },
      ),
    ).toThrow();
  });

  it("rejects a noncanonical stored optional field", () => {
    const stored = {
      ...domain,
      description: undefined,
    };

    expect(() =>
      prepareGrowthDomainUpdate(
        context,
        {
          stored,
          candidate: { ...stored },
          changed: false,
        },
      ),
    ).toThrow();
  });

  it("accepts frozen stored and candidate entities", () => {
    const stored = Object.freeze({
      ...domain,
    });

    const candidate = Object.freeze({
      ...stored,
      description: "Updated",
    });

    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored,
        candidate,
        changed: true,
      },
    );

    expect(result.entity.description).toBe("Updated");

    expect(stored.description).toBe(
      domain.description,
    );
  });

  it("ignores property insertion order when detecting changes", () => {
    const candidate = Object.fromEntries(
      Object.entries(domain).reverse(),
    ) as unknown as typeof domain;

    const result = prepareGrowthDomainUpdate(
      context,
      {
        stored: domain,
        candidate,
        changed: false,
      },
    );

    expect(result.changed).toBe(false);

    expect(result.document).toBeNull();
  });
});
