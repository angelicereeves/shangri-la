import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
  type GrowthOrganizationCreationContext,
} from "./entityConstruction";

/* =========================================================
   Fixtures
========================================================= */

const TIMESTAMP = "2026-12-13T12:00:00.000Z";

const context: GrowthOrganizationCreationContext =
  Object.freeze({
    userId: "user-1",
    generatedEntityId: "entity-1",
    timestamp: TIMESTAMP,
  });

const expectedMetadata = {
  id: context.generatedEntityId,
  userId: context.userId,
  schemaVersion: GROWTH_SCHEMA_VERSION,
  version: GROWTH_INITIAL_ENTITY_VERSION,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const presentation = {
  name: "Programming",
  description: "Learning to build software",
  color: "#123456",
};

const organizationPresentation = {
  ...presentation,
  icon: "code",
  order: 4,
};

const fixtures = [
  {
    label: "domain",

    create: (
      input: GrowthOrganizationCreationContext,
      changes: Record<string, unknown> = {},
    ) => createGrowthDomainCandidate(
      input,
      {
        name: "Programming",
        order: 4,
        ...changes,
      },
    ),

    schema: growthDomainSchema,

    structure: {
      kind: "domain",
      order: 4,
    },
  },
  {
    label: "category",

    create: (
      input: GrowthOrganizationCreationContext,
      changes: Record<string, unknown> = {},
    ) => createGrowthCategoryCandidate(
      input,
      {
        name: "Programming",
        order: 4,
        domainId: "domain-1",
        ...changes,
      },
    ),

    schema: growthCategorySchema,

    structure: {
      kind: "category",
      order: 4,
      domainId: "domain-1",
    },
  },
  {
    label: "subcategory",

    create: (
      input: GrowthOrganizationCreationContext,
      changes: Record<string, unknown> = {},
    ) => createGrowthSubcategoryCandidate(
      input,
      {
        name: "Programming",
        order: 4,
        categoryId: "category-1",
        ...changes,
      },
    ),

    schema: growthSubcategorySchema,

    structure: {
      kind: "subcategory",
      order: 4,
      categoryId: "category-1",
    },
  },
  {
    label: "tag",

    create: (
      input: GrowthOrganizationCreationContext,
      changes: Record<string, unknown> = {},
    ) => createGrowthTagCandidate(
      input,
      {
        name: "Programming",
        ...changes,
      },
    ),

    schema: growthTagSchema,

    structure: {},
  },
];

/* =========================================================
   Shared construction guarantees
========================================================= */

describe.each(fixtures)(
  "$label construction",
  ({ create, schema, structure }) => {
    it("constructs a complete initial entity", () => {
      const result = create(context);

      expect(result.entity).toEqual({
        ...expectedMetadata,
        ...structure,
        name: "Programming",
        normalizedName: "programming",
      });

      expect(result.document).toEqual(result.entity);
    });

    it("produces a valid persisted document", () => {
      const result = create(context);

      expect(
        schema.safeParse(result.document).success,
      ).toBe(true);
    });

    it("omits absent optional fields", () => {
      const result = create(context);

      for (const field of [
        "description",
        "color",
        "icon",
        "archivedAt",
      ]) {
        expect(
          Object.hasOwn(result.document, field),
        ).toBe(false);

        expect(
          Object.hasOwn(result.entity, field),
        ).toBe(false);
      }
    });

    it("omits explicitly undefined optional fields", () => {
      const result = create(context, {
        description: undefined,
        color: undefined,
      });

      expect(
        Object.hasOwn(result.document, "description"),
      ).toBe(false);

      expect(
        Object.hasOwn(result.document, "color"),
      ).toBe(false);
    });

    it("includes supplied presentation fields", () => {
      const result = create(context, presentation);

      expect(result.entity).toMatchObject({
        ...presentation,
        normalizedName: "programming",
      });
    });

    it("preserves display-name capitalization", () => {
      const result = create(context, {
        name: "PROGRAMMING",
      });

      expect(result.entity.name).toBe("PROGRAMMING");

      expect(result.entity.normalizedName).toBe(
        "programming",
      );
    });

    it("normalizes canonically equivalent Unicode names", () => {
      const first = create(context, {
        name: "Café",
      });

      const second = create(context, {
        name: "CAFE\u0301",
      });

      expect(first.entity.normalizedName).toBe("café");

      expect(second.entity.normalizedName).toBe("café");
    });

    it("is deterministic across repeated construction", () => {
      const first = create(context);

      const second = create(context);

      expect(second).toEqual(first);

      expect(second.entity).not.toBe(first.entity);

      expect(second.document).not.toBe(first.document);
    });

    it("does not mutate the supplied context or payload", () => {
      const payload = Object.freeze({
        ...presentation,
      });

      const before = { ...payload };

      create(context, payload);

      expect(payload).toEqual(before);

      expect(context).toEqual({
        userId: "user-1",
        generatedEntityId: "entity-1",
        timestamp: TIMESTAMP,
      });
    });

    it("uses the supplied server-generated identifier", () => {
      const result = create({
        ...context,
        generatedEntityId: "entity-2",
      });

      expect(result.entity.id).toBe("entity-2");

      expect(result.document.id).toBe("entity-2");
    });

    it("uses the supplied server-owned user identifier", () => {
      const result = create({
        ...context,
        userId: "user-2",
      });

      expect(result.entity.userId).toBe("user-2");
    });

    it("uses the supplied stable timestamp", () => {
      const timestamp =
        "2026-12-13T13:00:00.000Z";

      const result = create({
        ...context,
        timestamp,
      });

      expect(result.entity.createdAt).toBe(timestamp);

      expect(result.entity.updatedAt).toBe(timestamp);
    });

    it("rejects a missing server timestamp", () => {
      expect(() =>
        create({
          ...context,
          timestamp: undefined,
        } as unknown as GrowthOrganizationCreationContext),
      ).toThrow(
        "Organization construction requires a server timestamp.",
      );
    });

    it("rejects an invalid server timestamp", () => {
      expect(() =>
        create({
          ...context,
          timestamp: "invalid-timestamp",
        }),
      ).toThrow();
    });

    it("rejects an invalid generated identifier", () => {
      expect(() =>
        create({
          ...context,
          generatedEntityId: "",
        }),
      ).toThrow();
    });

    it("rejects an invalid owner identifier", () => {
      expect(() =>
        create({
          ...context,
          userId: "",
        }),
      ).toThrow();
    });

    it.each([
      { name: "" },
      { name: null },
      { description: null },
      { description: 123 },
      { color: "red" },
      { color: null },
    ])(
      "rejects invalid creation fields: %j",
      (changes) => {
        expect(() =>
          create(context, changes),
        ).toThrow(
          "Invalid organization creation payload.",
        );
      },
    );

    it.each([
      { id: "client-id" },
      { userId: "client-user" },
      { version: 99 },
      { schemaVersion: 99 },
      { createdAt: TIMESTAMP },
      { updatedAt: TIMESTAMP },
      { archivedAt: TIMESTAMP },
      { normalizedName: "client-normalized-name" },
      { kind: "domain" },
    ])(
      "rejects client-controlled metadata: %j",
      (changes) => {
        expect(() =>
          create(context, changes),
        ).toThrow(
          "Invalid organization creation payload.",
        );
      },
    );
  },
);

/* =========================================================
   Domain-specific construction
========================================================= */

describe("domain-specific construction", () => {
  it("includes organization icon and order", () => {
    const result = createGrowthDomainCandidate(
      context,
      organizationPresentation,
    );

    expect(result.entity).toEqual({
      ...expectedMetadata,
      ...organizationPresentation,
      kind: "domain",
      normalizedName: "programming",
    });
  });

  it("preserves zero as a valid order", () => {
    const result = createGrowthDomainCandidate(
      context,
      {
        name: "Programming",
        order: 0,
      },
    );

    expect(result.entity.order).toBe(0);
  });

  it("omits an explicitly undefined icon", () => {
    const result = createGrowthDomainCandidate(
      context,
      {
        name: "Programming",
        order: 0,
        icon: undefined,
      },
    );

    expect(
      Object.hasOwn(result.document, "icon"),
    ).toBe(false);
  });

  it.each([
    { order: -1 },
    { order: 1.5 },
    { order: Number.MAX_SAFE_INTEGER + 1 },
    { icon: "Invalid Icon" },
    { icon: null },
    { domainId: "domain-1" },
    { categoryId: "category-1" },
  ])(
    "rejects invalid domain fields: %j",
    (changes) => {
      expect(() =>
        createGrowthDomainCandidate(
          context,
          {
            name: "Programming",
            order: 0,
            ...changes,
          } as unknown as Parameters<
            typeof createGrowthDomainCandidate
          >[1],
        ),
      ).toThrow(
        "Invalid organization creation payload.",
      );
    },
  );
});

/* =========================================================
   Category-specific construction
========================================================= */

describe("category-specific construction", () => {
  it("preserves the parent domain", () => {
    const result = createGrowthCategoryCandidate(
      context,
      {
        ...organizationPresentation,
        domainId: "parent-domain",
      },
    );

    expect(result.entity.domainId).toBe(
      "parent-domain",
    );

    expect(result.entity.kind).toBe("category");

    expect(result.entity.icon).toBe("code");
  });

  it("rejects a generated identifier matching the parent", () => {
    expect(() =>
      createGrowthCategoryCandidate(
        context,
        {
          ...organizationPresentation,
          domainId: context.generatedEntityId,
        },
      ),
    ).toThrow(
      "Generated category identifier matches its parent.",
    );
  });

  it("rejects an invalid parent identifier", () => {
    expect(() =>
      createGrowthCategoryCandidate(
        context,
        {
          ...organizationPresentation,
          domainId: "",
        },
      ),
    ).toThrow(
      "Invalid organization creation payload.",
    );
  });

  it("rejects an unsupported category parent field", () => {
    const payload = {
      ...organizationPresentation,
      domainId: "domain-1",
      categoryId: "category-1",
    };

    expect(() =>
      createGrowthCategoryCandidate(context, payload),
    ).toThrow(
      "Invalid organization creation payload.",
    );
  });
});

/* =========================================================
   Subcategory-specific construction
========================================================= */

describe("subcategory-specific construction", () => {
  it("preserves the parent category", () => {
    const result = createGrowthSubcategoryCandidate(
      context,
      {
        ...organizationPresentation,
        categoryId: "parent-category",
      },
    );

    expect(result.entity.categoryId).toBe(
      "parent-category",
    );

    expect(result.entity.kind).toBe("subcategory");

    expect(result.entity.icon).toBe("code");
  });

  it("rejects a generated identifier matching the parent", () => {
    expect(() =>
      createGrowthSubcategoryCandidate(
        context,
        {
          ...organizationPresentation,
          categoryId: context.generatedEntityId,
        },
      ),
    ).toThrow(
      "Generated subcategory identifier matches its parent.",
    );
  });

  it("rejects an invalid parent identifier", () => {
    expect(() =>
      createGrowthSubcategoryCandidate(
        context,
        {
          ...organizationPresentation,
          categoryId: "",
        },
      ),
    ).toThrow(
      "Invalid organization creation payload.",
    );
  });

  it("rejects an unsupported domain parent field", () => {
    const payload = {
      ...organizationPresentation,
      categoryId: "category-1",
      domainId: "domain-1",
    };

    expect(() =>
      createGrowthSubcategoryCandidate(context, payload),
    ).toThrow(
      "Invalid organization creation payload.",
    );
  });
});

/* =========================================================
   Tag-specific construction
========================================================= */

describe("tag-specific construction", () => {
  it("does not include organization-only fields", () => {
    const result = createGrowthTagCandidate(
      context,
      presentation,
    );

    for (const field of [
      "kind",
      "order",
      "icon",
      "domainId",
      "categoryId",
    ]) {
      expect(
        Object.hasOwn(result.document, field),
      ).toBe(false);
    }
  });

  it.each([
    { icon: "code" },
    { order: 0 },
    { domainId: "domain-1" },
    { categoryId: "category-1" },
  ])(
    "rejects unsupported tag fields: %j",
    (changes) => {
      expect(() =>
        createGrowthTagCandidate(
          context,
          {
            ...presentation,
            ...changes,
          },
        ),
      ).toThrow(
        "Invalid organization creation payload.",
      );
    },
  );
});
