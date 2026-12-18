import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  growthMoveCategoryPayloadSchema,
  growthMoveSubcategoryPayloadSchema,
} from "./organizationMutations";

import type {
  GrowthMoveCategoryPayload,
  GrowthMoveSubcategoryPayload,
} from "./organizationMutations";

import type {
  GrowthVersionedMutationPayload,
} from "@/types/growth/operations";

/* =========================================================
   Fixtures
========================================================= */

const categoryPayload = {
  entityId: "category-1",
  expectedVersion: 4,
  domainId: "domain-2",
};

const subcategoryPayload = {
  entityId: "subcategory-1",
  expectedVersion: 3,
  categoryId: "category-2",
};

const movementCases = [
  {
    label: "category",
    schema: growthMoveCategoryPayloadSchema,
    payload: categoryPayload,
    parentField: "domainId",
    unrelatedFields: [
      "categoryId",
      "subcategoryId",
      "parentId",
    ],
  },
  {
    label: "subcategory",
    schema: growthMoveSubcategoryPayloadSchema,
    payload: subcategoryPayload,
    parentField: "categoryId",
    unrelatedFields: [
      "domainId",
      "subcategoryId",
      "parentId",
    ],
  },
] as const;

/* =========================================================
   Valid movement payloads
========================================================= */

describe.each(movementCases)(
  "Growth $label movement",
  ({ schema, payload, parentField }) => {
    it("accepts a valid movement payload", () => {
      expect(schema.parse(payload)).toEqual(payload);
    });

    it("accepts an alternative destination", () => {
      const candidate = {
        ...payload,
        [parentField]: "destination-3",
      };

      expect(schema.parse(candidate)).toEqual(candidate);
    });

    it("accepts the initial entity version", () => {
      expect(
        schema.safeParse({
          ...payload,
          expectedVersion: 1,
        }).success,
      ).toBe(true);
    });

    it("accepts the maximum safe entity version", () => {
      expect(
        schema.safeParse({
          ...payload,
          expectedVersion: Number.MAX_SAFE_INTEGER,
        }).success,
      ).toBe(true);
    });

    it("preserves exact payload fields", () => {
      expect(
        Object.keys(schema.parse(payload)).sort(),
      ).toEqual(
        [
          "entityId",
          "expectedVersion",
          parentField,
        ].sort(),
      );
    });

    it.each([
      "entityId",
      "expectedVersion",
      parentField,
    ])("requires field %s", (field) => {
      const candidate: Record<string, unknown> = {
        ...payload,
      };

      delete candidate[field];

      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });
  },
);

/* =========================================================
   Identifier validation
========================================================= */

const invalidIdentifiers = [
  "",
  " ",
  ".",
  "..",
  "entity/child",
  " entity",
  "entity ",
  "__reserved__",
  "entity\nchild",
  "a".repeat(151),
  null,
  undefined,
  123,
  true,
  {},
  [],
];

describe.each(movementCases)(
  "Growth $label movement identifiers",
  ({ schema, payload, parentField }) => {
    it.each([
      "entity-2",
      "entity_3",
      "a".repeat(150),
    ])("accepts valid entity ID %j", (entityId) => {
      expect(
        schema.safeParse({
          ...payload,
          entityId,
        }).success,
      ).toBe(true);
    });

    it.each([
      "destination-2",
      "destination_3",
      "a".repeat(150),
    ])("accepts valid destination ID %j", (parentId) => {
      expect(
        schema.safeParse({
          ...payload,
          [parentField]: parentId,
        }).success,
      ).toBe(true);
    });

    it.each(invalidIdentifiers)(
      "rejects invalid entity ID %j",
      (entityId) => {
        expect(
          schema.safeParse({
            ...payload,
            entityId,
          }).success,
        ).toBe(false);
      },
    );

    it.each(invalidIdentifiers)(
      "rejects invalid destination ID %j",
      (parentId) => {
        expect(
          schema.safeParse({
            ...payload,
            [parentField]: parentId,
          }).success,
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Optimistic concurrency
========================================================= */

describe.each(movementCases)(
  "Growth $label movement concurrency",
  ({ schema, payload }) => {
    it.each([
      1,
      2,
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
  },
);

/* =========================================================
   Self-parent protection
========================================================= */

describe.each(movementCases)(
  "Growth $label movement hierarchy integrity",
  ({ schema, payload, parentField, unrelatedFields }) => {
    it("rejects direct self-parent references", () => {
      expect(
        schema.safeParse({
          ...payload,
          [parentField]: payload.entityId,
        }).success,
      ).toBe(false);
    });

    it("reports self-parent errors on the destination field", () => {
      const result = schema.safeParse({
        ...payload,
        [parentField]: payload.entityId,
      });

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(
          result.error.issues.some(
            (issue) =>
              issue.code === "custom" &&
              issue.path.length === 1 &&
              issue.path[0] === parentField,
          ),
        ).toBe(true);
      }
    });

    it("accepts distinct entity and destination identifiers", () => {
      expect(
        schema.safeParse({
          ...payload,
          entityId: "entity-1",
          [parentField]: "entity-2",
        }).success,
      ).toBe(true);
    });

    it.each(unrelatedFields)(
      "rejects unrelated hierarchy field %s",
      (field) => {
        expect(
          schema.safeParse({
            ...payload,
            [field]: "parent-3",
          }).success,
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Mutation responsibility boundaries
========================================================= */

const prohibitedFields = [
  ["id", "replacement-id"],
  ["userId", "another-user"],
  ["schemaVersion", 1],
  ["version", 5],
  ["createdAt", "2026-12-11T08:00:00.000Z"],
  ["updatedAt", "2026-12-11T09:00:00.000Z"],
  ["archivedAt", "2026-12-11T09:00:00.000Z"],
  ["kind", "category"],
  ["name", "Replacement Name"],
  ["normalizedName", "replacement name"],
  ["description", "Replacement description"],
  ["color", "#10B981"],
  ["icon", "code"],
  ["order", 5],
  ["changes", { name: "Replacement Name" }],
  ["operationId", "operation-1"],
  ["operationType", "organization.moveCategory"],
  ["tagIds", ["tag-1"]],
  ["organization", { kind: "domain", id: "domain-1" }],
  ["destinationId", "destination-1"],
  ["sourceParentId", "source-1"],
  ["unexpected", true],
] as const;

describe.each(movementCases)(
  "Growth $label movement field protection",
  ({ schema, payload }) => {
    it.each(prohibitedFields)(
      "rejects prohibited field %s",
      (field, value) => {
        expect(
          schema.safeParse({
            ...payload,
            [field]: value,
          }).success,
        ).toBe(false);
      },
    );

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
  },
);

/* =========================================================
   Cross-operation isolation
========================================================= */

describe("Growth movement operation isolation", () => {
  it("rejects category movement as subcategory movement", () => {
    expect(
      growthMoveSubcategoryPayloadSchema.safeParse(
        categoryPayload,
      ).success,
    ).toBe(false);
  });

  it("rejects subcategory movement as category movement", () => {
    expect(
      growthMoveCategoryPayloadSchema.safeParse(
        subcategoryPayload,
      ).success,
    ).toBe(false);
  });

  it("rejects mixed destination parent fields", () => {
    const candidate = {
      entityId: "entity-1",
      expectedVersion: 1,
      domainId: "domain-1",
      categoryId: "category-1",
    };

    expect(
      growthMoveCategoryPayloadSchema.safeParse(
        candidate,
      ).success,
    ).toBe(false);

    expect(
      growthMoveSubcategoryPayloadSchema.safeParse(
        candidate,
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Input immutability and parsing stability
========================================================= */

describe.each(movementCases)(
  "Growth $label movement parsing integrity",
  ({ schema, payload }) => {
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

      parsed.entityId = "different-entity";

      expect(candidate.entityId)
        .toBe(payload.entityId);
    });

    it("produces deterministic parsed output", () => {
      expect(schema.parse(payload))
        .toEqual(schema.parse(payload));
    });

    it("accepts previously parsed output", () => {
      const parsed = schema.parse(payload);

      expect(schema.parse(parsed)).toEqual(parsed);
    });
  },
);

/* =========================================================
   Compile-time movement contracts
========================================================= */

describe("Growth movement payload type contracts", () => {
  it("preserves versioned category mutation metadata", () => {
    expectTypeOf<GrowthMoveCategoryPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("preserves versioned subcategory mutation metadata", () => {
    expectTypeOf<GrowthMoveSubcategoryPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("defines exact category movement fields", () => {
    expectTypeOf<keyof GrowthMoveCategoryPayload>()
      .toEqualTypeOf<
        "entityId" | "expectedVersion" | "domainId"
      >();
  });

  it("defines exact subcategory movement fields", () => {
    expectTypeOf<keyof GrowthMoveSubcategoryPayload>()
      .toEqualTypeOf<
        "entityId" | "expectedVersion" | "categoryId"
      >();
  });

  it("requires a destination domain identifier", () => {
    expectTypeOf<
      GrowthMoveCategoryPayload["domainId"]
    >().toEqualTypeOf<string>();
  });

  it("requires a destination category identifier", () => {
    expectTypeOf<
      GrowthMoveSubcategoryPayload["categoryId"]
    >().toEqualTypeOf<string>();
  });

  it("requires a category expected version", () => {
    expectTypeOf<
      GrowthMoveCategoryPayload["expectedVersion"]
    >().toEqualTypeOf<number>();
  });

  it("requires a subcategory expected version", () => {
    expectTypeOf<
      GrowthMoveSubcategoryPayload["expectedVersion"]
    >().toEqualTypeOf<number>();
  });

  it("excludes redundant category ancestry", () => {
    expectTypeOf<
      Extract<
        keyof GrowthMoveCategoryPayload,
        "categoryId" | "parentId"
      >
    >().toBeNever();
  });

  it("excludes redundant subcategory ancestry", () => {
    expectTypeOf<
      Extract<
        keyof GrowthMoveSubcategoryPayload,
        "domainId" | "parentId"
      >
    >().toBeNever();
  });

  it("excludes presentation changes from category movement", () => {
    expectTypeOf<
      Extract<
        keyof GrowthMoveCategoryPayload,
        "name" | "description" | "color" | "icon" | "order"
      >
    >().toBeNever();
  });

  it("excludes presentation changes from subcategory movement", () => {
    expectTypeOf<
      Extract<
        keyof GrowthMoveSubcategoryPayload,
        "name" | "description" | "color" | "icon" | "order"
      >
    >().toBeNever();
  });
});
