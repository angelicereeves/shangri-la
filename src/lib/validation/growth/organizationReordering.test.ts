import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  growthOrganizationReorderPayloadSchema,
  growthReorderDomainPayloadSchema,
  growthReorderCategoryPayloadSchema,
  growthReorderSubcategoryPayloadSchema,
} from "./organizationMutations";

import type {
  GrowthOrganizationReorderPayload,
  GrowthReorderDomainPayload,
  GrowthReorderCategoryPayload,
  GrowthReorderSubcategoryPayload,
} from "./organizationMutations";

import type {
  GrowthVersionedMutationPayload,
} from "@/types/growth/operations";

/* =========================================================
   Fixtures
========================================================= */

const payload = {
  entityId: "entity-1",
  expectedVersion: 4,
  order: 10,
};

const schema =
  growthOrganizationReorderPayloadSchema;

const reorderCases = [
  {
    label: "domain",
    schema: growthReorderDomainPayloadSchema,
  },
  {
    label: "category",
    schema: growthReorderCategoryPayloadSchema,
  },
  {
    label: "subcategory",
    schema: growthReorderSubcategoryPayloadSchema,
  },
] as const;

/* =========================================================
   Shared reordering validation
========================================================= */

describe("Growth organization reordering payload", () => {
  it("accepts a valid reordering payload", () => {
    expect(schema.parse(payload)).toEqual(payload);
  });

  it("preserves exact payload fields", () => {
    expect(
      Object.keys(schema.parse(payload)).sort(),
    ).toEqual([
      "entityId",
      "expectedVersion",
      "order",
    ]);
  });

  it.each([
    "entityId",
    "expectedVersion",
    "order",
  ])("requires field %s", (field) => {
    const candidate: Record<string, unknown> = {
      ...payload,
    };

    delete candidate[field];

    expect(schema.safeParse(candidate).success)
      .toBe(false);
  });

  it.each([
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ])("rejects invalid root payload %j", (value) => {
    expect(schema.safeParse(value).success)
      .toBe(false);
  });
});

/* =========================================================
   Order validation
========================================================= */

describe("Growth organization order values", () => {
  it.each([
    0,
    1,
    2,
    10,
    15,
    100,
    1000,
    1000000,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid order %j", (order) => {
    expect(
      schema.parse({
        ...payload,
        order,
      }).order,
    ).toBe(order);
  });

  it.each([
    -1,
    -100,
    -0.5,
    0.5,
    1.5,
    10.01,
    Number.MIN_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MAX_VALUE,
    Number.MIN_VALUE,
    NaN,
    Infinity,
    -Infinity,
    "0",
    "10",
    "",
    null,
    undefined,
    true,
    false,
    {},
    [],
  ])("rejects invalid order %j", (order) => {
    expect(
      schema.safeParse({
        ...payload,
        order,
      }).success,
    ).toBe(false);
  });

  it("accepts sparse order values", () => {
    const orders = [
      0,
      10,
      100,
      10000,
    ];

    for (const order of orders) {
      expect(
        schema.parse({
          ...payload,
          order,
        }).order,
      ).toBe(order);
    }
  });

  it("does not require consecutive order values", () => {
    const first = schema.parse({
      ...payload,
      entityId: "entity-1",
      order: 10,
    });

    const second = schema.parse({
      ...payload,
      entityId: "entity-2",
      order: 100,
    });

    expect(first.order).toBe(10);
    expect(second.order).toBe(100);
  });

  it("accepts the same order in independent requests", () => {
    const first = schema.parse({
      ...payload,
      entityId: "entity-1",
      order: 10,
    });

    const second = schema.parse({
      ...payload,
      entityId: "entity-2",
      order: 10,
    });

    expect(first.order).toBe(second.order);
    expect(first.entityId).not.toBe(second.entityId);
  });

  it("preserves zero without treating it as absent", () => {
    const parsed = schema.parse({
      ...payload,
      order: 0,
    });

    expect(parsed.order).toBe(0);
    expect(Object.hasOwn(parsed, "order")).toBe(true);
  });
});

/* =========================================================
   Entity identity
========================================================= */

describe("Growth reordering entity identifiers", () => {
  it.each([
    "entity-1",
    "entity_2",
    "domain-123",
    "category-123",
    "subcategory-123",
    "a".repeat(150),
  ])("accepts valid entity ID %j", (entityId) => {
    expect(
      schema.parse({
        ...payload,
        entityId,
      }).entityId,
    ).toBe(entityId);
  });

  it.each([
    "",
    " ",
    ".",
    "..",
    "entity/child",
    " entity",
    "entity ",
    "__reserved__",
    "entity\nchild",
    "entity\tchild",
    "entity\u0000child",
    "a".repeat(151),
    null,
    undefined,
    123,
    true,
    {},
    [],
  ])("rejects invalid entity ID %j", (entityId) => {
    expect(
      schema.safeParse({
        ...payload,
        entityId,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("Growth reordering expected versions", () => {
  it.each([
    1,
    2,
    4,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid expected version %j", (expectedVersion) => {
    expect(
      schema.parse({
        ...payload,
        expectedVersion,
      }).expectedVersion,
    ).toBe(expectedVersion);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "4",
    null,
    undefined,
    true,
    false,
    {},
    [],
  ])("rejects invalid expected version %j", (expectedVersion) => {
    expect(
      schema.safeParse({
        ...payload,
        expectedVersion,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Server-controlled metadata protection
========================================================= */

describe("Growth reordering metadata protection", () => {
  it.each([
    ["id", "replacement-id"],
    ["userId", "another-user"],
    ["schemaVersion", 1],
    ["version", 5],
    ["createdAt", "2026-12-11T08:00:00.000Z"],
    ["updatedAt", "2026-12-11T09:00:00.000Z"],
    ["archivedAt", "2026-12-11T09:00:00.000Z"],
    ["archivedAt", null],
    ["normalizedName", "replacement name"],
    ["kind", "domain"],
    ["operationId", "operation-1"],
    ["operationType", "organization.reorderDomain"],
  ])("rejects server-controlled field %s", (field, value) => {
    expect(
      schema.safeParse({
        ...payload,
        [field as string]: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Mutation responsibility boundaries
========================================================= */

describe("Growth reordering operation boundaries", () => {
  it.each([
    ["name", "Replacement Name"],
    ["description", "Replacement description"],
    ["color", "#10B981"],
    ["icon", "code"],
    ["changes", { name: "Replacement Name" }],
    ["domainId", "domain-2"],
    ["categoryId", "category-2"],
    ["subcategoryId", "subcategory-2"],
    ["parentId", "parent-2"],
    ["destinationId", "destination-2"],
    ["sourceParentId", "parent-1"],
    ["archived", true],
    ["active", true],
    ["status", "archived"],
    ["cascade", true],
    ["force", true],
    ["permanent", true],
    ["tagIds", ["tag-1"]],
    ["organization", { kind: "domain", id: "domain-1" }],
    ["previousOrder", 5],
    ["newOrder", 20],
    ["position", 2],
    ["index", 2],
    ["beforeId", "entity-2"],
    ["afterId", "entity-3"],
    ["siblingIds", ["entity-2", "entity-3"]],
    ["entityIds", ["entity-1", "entity-2"]],
    ["orders", [10, 20]],
    ["items", [{ entityId: "entity-2", order: 20 }]],
    ["unexpected", true],
  ])("rejects unsupported field %s", (field, value) => {
    expect(
      schema.safeParse({
        ...payload,
        [field as string]: value,
      }).success,
    ).toBe(false);
  });

  it("rejects a bulk reordering array", () => {
    expect(
      schema.safeParse([
        payload,
        {
          entityId: "entity-2",
          expectedVersion: 1,
          order: 20,
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects nested order changes", () => {
    expect(
      schema.safeParse({
        entityId: "entity-1",
        expectedVersion: 4,
        changes: {
          order: 20,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Operation-specific contracts
========================================================= */

describe.each(reorderCases)(
  "Growth $label reordering contract",
  ({ schema: operationSchema }) => {
    it("accepts the shared reordering payload", () => {
      expect(
        operationSchema.parse(payload),
      ).toEqual(payload);
    });

    it("preserves the exact payload fields", () => {
      expect(
        Object.keys(
          operationSchema.parse(payload),
        ).sort(),
      ).toEqual([
        "entityId",
        "expectedVersion",
        "order",
      ]);
    });

    it("accepts zero order", () => {
      expect(
        operationSchema.parse({
          ...payload,
          order: 0,
        }).order,
      ).toBe(0);
    });

    it("accepts maximum safe order", () => {
      expect(
        operationSchema.parse({
          ...payload,
          order: Number.MAX_SAFE_INTEGER,
        }).order,
      ).toBe(Number.MAX_SAFE_INTEGER);
    });

    it("rejects negative order", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          order: -1,
        }).success,
      ).toBe(false);
    });

    it("rejects fractional order", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          order: 1.5,
        }).success,
      ).toBe(false);
    });

    it("rejects unsafe integer order", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          order: Number.MAX_SAFE_INTEGER + 1,
        }).success,
      ).toBe(false);
    });

    it("requires order", () => {
      expect(
        operationSchema.safeParse({
          entityId: "entity-1",
          expectedVersion: 4,
        }).success,
      ).toBe(false);
    });

    it("requires entity identity", () => {
      expect(
        operationSchema.safeParse({
          expectedVersion: 4,
          order: 10,
        }).success,
      ).toBe(false);
    });

    it("requires an expected version", () => {
      expect(
        operationSchema.safeParse({
          entityId: "entity-1",
          order: 10,
        }).success,
      ).toBe(false);
    });

    it("rejects hierarchy modifications", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          parentId: "parent-2",
        }).success,
      ).toBe(false);
    });

    it("rejects presentation modifications", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          name: "Replacement Name",
        }).success,
      ).toBe(false);
    });

    it("rejects archival modifications", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          archivedAt: null,
        }).success,
      ).toBe(false);
    });

    it("rejects client-controlled metadata", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          version: 5,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Input immutability and parsing stability
========================================================= */

describe("Growth reordering parsing integrity", () => {
  it("does not mutate frozen input", () => {
    const candidate = Object.freeze({
      ...payload,
    });

    schema.parse(candidate);

    expect(candidate).toEqual(payload);
  });

  it("returns an independent parsed object", () => {
    const candidate = { ...payload };

    const parsed = schema.parse(candidate);

    expect(parsed).not.toBe(candidate);

    parsed.order = 50;

    expect(candidate.order).toBe(10);
  });

  it("produces deterministic parsed output", () => {
    expect(schema.parse(payload))
      .toEqual(schema.parse(payload));
  });

  it("accepts previously parsed output", () => {
    const parsed = schema.parse(payload);

    expect(schema.parse(parsed)).toEqual(parsed);
  });

  it("produces independent results across operations", () => {
    const domain =
      growthReorderDomainPayloadSchema.parse(payload);

    const category =
      growthReorderCategoryPayloadSchema.parse(payload);

    const subcategory =
      growthReorderSubcategoryPayloadSchema.parse(payload);

    expect(domain).toEqual(category);
    expect(category).toEqual(subcategory);

    expect(domain).not.toBe(category);
    expect(category).not.toBe(subcategory);

    domain.order = 100;

    expect(category.order).toBe(10);
    expect(subcategory.order).toBe(10);
  });
});

/* =========================================================
   Compile-time reordering contracts
========================================================= */

describe("Growth reordering payload type contracts", () => {
  it("preserves versioned mutation metadata", () => {
    expectTypeOf<GrowthOrganizationReorderPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("defines the exact shared reordering fields", () => {
    expectTypeOf<keyof GrowthOrganizationReorderPayload>()
      .toEqualTypeOf<
        "entityId" | "expectedVersion" | "order"
      >();
  });

  it("requires a numerical order value", () => {
    expectTypeOf<
      GrowthOrganizationReorderPayload["order"]
    >().toEqualTypeOf<number>();
  });

  it("requires a numerical expected version", () => {
    expectTypeOf<
      GrowthOrganizationReorderPayload["expectedVersion"]
    >().toEqualTypeOf<number>();
  });

  it("requires a string entity identifier", () => {
    expectTypeOf<
      GrowthOrganizationReorderPayload["entityId"]
    >().toEqualTypeOf<string>();
  });

  it("preserves the domain reordering contract", () => {
    expectTypeOf<GrowthReorderDomainPayload>()
      .toEqualTypeOf<GrowthOrganizationReorderPayload>();
  });

  it("preserves the category reordering contract", () => {
    expectTypeOf<GrowthReorderCategoryPayload>()
      .toEqualTypeOf<GrowthOrganizationReorderPayload>();
  });

  it("preserves the subcategory reordering contract", () => {
    expectTypeOf<GrowthReorderSubcategoryPayload>()
      .toEqualTypeOf<GrowthOrganizationReorderPayload>();
  });

  it("excludes hierarchy modifications", () => {
    expectTypeOf<
      Extract<
        keyof GrowthOrganizationReorderPayload,
        "domainId" | "categoryId" | "parentId"
      >
    >().toBeNever();
  });

  it("excludes descriptive modifications", () => {
    expectTypeOf<
      Extract<
        keyof GrowthOrganizationReorderPayload,
        "name" | "description" | "color" | "icon"
      >
    >().toBeNever();
  });

  it("excludes lifecycle modifications", () => {
    expectTypeOf<
      Extract<
        keyof GrowthOrganizationReorderPayload,
        "archivedAt" | "archived" | "status"
      >
    >().toBeNever();
  });

  it("excludes server-controlled metadata", () => {
    expectTypeOf<
      Extract<
        keyof GrowthOrganizationReorderPayload,
        "userId" | "version" | "schemaVersion" |
        "createdAt" | "updatedAt"
      >
    >().toBeNever();
  });
});
