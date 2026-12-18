import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthCreateDomainPayloadSchema,
  growthCreateCategoryPayloadSchema,
  growthCreateSubcategoryPayloadSchema,
  growthCreateTagPayloadSchema,
} from "./organizationMutations";

import type {
  GrowthCreateDomainPayload,
  GrowthCreateCategoryPayload,
  GrowthCreateSubcategoryPayload,
  GrowthCreateTagPayload,
} from "./organizationMutations";

/* =========================================================
   Fixtures
========================================================= */

const domain = {
  name: "Technology",
  order: 0,
};

const category = {
  name: "Software Development",
  domainId: "domain-1",
  order: 0,
};

const subcategory = {
  name: "Frontend Development",
  categoryId: "category-1",
  order: 0,
};

const tag = {
  name: "JavaScript",
};

const creationCases = [
  {
    label: "domain",
    schema: growthCreateDomainPayloadSchema,
    payload: domain,
    nameLimit: GROWTH_VALIDATION_LIMITS.nameLength,
  },
  {
    label: "category",
    schema: growthCreateCategoryPayloadSchema,
    payload: category,
    nameLimit: GROWTH_VALIDATION_LIMITS.nameLength,
  },
  {
    label: "subcategory",
    schema: growthCreateSubcategoryPayloadSchema,
    payload: subcategory,
    nameLimit: GROWTH_VALIDATION_LIMITS.nameLength,
  },
  {
    label: "tag",
    schema: growthCreateTagPayloadSchema,
    payload: tag,
    nameLimit: GROWTH_VALIDATION_LIMITS.tagLength,
  },
] as const;

/* =========================================================
   Shared creation payload validation
========================================================= */

describe.each(creationCases)(
  "Growth $label creation payload",
  ({ schema, payload, nameLimit }) => {
    it("accepts a minimal valid payload", () => {
      expect(schema.parse(payload)).toEqual(payload);
    });

    it("accepts optional presentation fields", () => {
      const candidate = {
        ...payload,
        description: "A useful description.",
        color: "#10B981",
      };

      expect(schema.parse(candidate)).toEqual(candidate);
    });

    it("trims display names", () => {
      expect(
        schema.parse({
          ...payload,
          name: "  Example Name  ",
        }).name,
      ).toBe("Example Name");
    });

    it("preserves display name capitalization", () => {
      expect(
        schema.parse({
          ...payload,
          name: "JavaScript",
        }).name,
      ).toBe("JavaScript");
    });

    it("preserves Unicode display names", () => {
      expect(
        schema.parse({
          ...payload,
          name: "Développement",
        }).name,
      ).toBe("Développement");
    });

    it("trims descriptions", () => {
      expect(
        schema.parse({
          ...payload,
          description: "  Example description  ",
        }).description,
      ).toBe("Example description");
    });

    it("accepts an empty description", () => {
      expect(
        schema.parse({
          ...payload,
          description: "",
        }).description,
      ).toBe("");
    });

    it("accepts the maximum name length", () => {
      expect(
        schema.safeParse({
          ...payload,
          name: "a".repeat(nameLimit),
        }).success,
      ).toBe(true);
    });

    it("rejects names above the maximum length", () => {
      expect(
        schema.safeParse({
          ...payload,
          name: "a".repeat(nameLimit + 1),
        }).success,
      ).toBe(false);
    });

    it("accepts the maximum description length", () => {
      expect(
        schema.safeParse({
          ...payload,
          description: "a".repeat(
            GROWTH_VALIDATION_LIMITS.descriptionLength,
          ),
        }).success,
      ).toBe(true);
    });

    it("rejects descriptions above the maximum length", () => {
      expect(
        schema.safeParse({
          ...payload,
          description: "a".repeat(
            GROWTH_VALIDATION_LIMITS.descriptionLength + 1,
          ),
        }).success,
      ).toBe(false);
    });

    it("requires a name", () => {
      const candidate: Record<string, unknown> = {
        ...payload,
      };

      delete candidate.name;

      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });

    it.each([
      "",
      " ",
      "\t\n",
      null,
      undefined,
      123,
      true,
      [],
      {},
    ])("rejects invalid name %j", (name) => {
      expect(
        schema.safeParse({
          ...payload,
          name,
        }).success,
      ).toBe(false);
    });

    it.each([
      null,
      123,
      true,
      [],
      {},
    ])("rejects invalid description %j", (description) => {
      expect(
        schema.safeParse({
          ...payload,
          description,
        }).success,
      ).toBe(false);
    });

    it.each([
      "#fff",
      "#12345678",
      "red",
      "123456",
      "#GGGGGG",
      "",
      null,
      123,
    ])("rejects invalid color %j", (color) => {
      expect(
        schema.safeParse({
          ...payload,
          color,
        }).success,
      ).toBe(false);
    });

    it.each([
      ["id", "client-id"],
      ["entityId", "client-id"],
      ["userId", "another-user"],
      ["schemaVersion", 1],
      ["version", 1],
      ["expectedVersion", 1],
      ["createdAt", "2026-12-11T08:00:00.000Z"],
      ["updatedAt", "2026-12-11T08:00:00.000Z"],
      ["archivedAt", "2026-12-11T08:00:00.000Z"],
      ["normalizedName", "example"],
      ["kind", "domain"],
      ["operationId", "operation-1"],
      ["operationType", "organization.createDomain"],
      ["tagIds", []],
      ["organization", { kind: "domain", id: "domain-1" }],
      ["unexpected", true],
    ])("rejects prohibited field %s", (key, value) => {
      expect(
        schema.safeParse({
          ...payload,
          [key as string]: value,
        }).success,
      ).toBe(false);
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

    it("does not mutate the input", () => {
      const candidate = Object.freeze({
        ...payload,
        name: "  Example Name  ",
        description: "  Example description  ",
      });

      const original = { ...candidate };

      schema.parse(candidate);

      expect(candidate).toEqual(original);
    });

    it("returns an independent parsed object", () => {
      const candidate = { ...payload };

      const parsed = schema.parse(candidate);

      expect(parsed).not.toBe(candidate);

      parsed.name = "Changed";

      expect(candidate.name).toBe(payload.name);
    });

    it("produces deterministic parsed output", () => {
      const candidate = {
        ...payload,
        name: "  Example Name  ",
        description: "  Example description  ",
      };

      expect(schema.parse(candidate))
        .toEqual(schema.parse(candidate));
    });
  },
);

/* =========================================================
   Ordered organization creation
========================================================= */

const orderedCases = [
  {
    label: "domain",
    schema: growthCreateDomainPayloadSchema,
    payload: domain,
  },
  {
    label: "category",
    schema: growthCreateCategoryPayloadSchema,
    payload: category,
  },
  {
    label: "subcategory",
    schema: growthCreateSubcategoryPayloadSchema,
    payload: subcategory,
  },
] as const;

describe.each(orderedCases)(
  "Growth $label ordered creation",
  ({ schema, payload }) => {
    it("requires an order", () => {
      const candidate: Record<string, unknown> = {
        ...payload,
      };

      delete candidate.order;

      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });

    it.each([
      0,
      1,
      100,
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
      1.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "0",
      null,
      undefined,
      true,
    ])("rejects invalid order %j", (order) => {
      expect(
        schema.safeParse({
          ...payload,
          order,
        }).success,
      ).toBe(false);
    });

    it.each([
      "code",
      "book-open",
      "graduation-cap",
      "circle-2",
    ])("accepts valid icon %j", (icon) => {
      expect(
        schema.parse({
          ...payload,
          icon,
        }).icon,
      ).toBe(icon);
    });

    it.each([
      "",
      "BookOpen",
      "book_open",
      "book open",
      "-book",
      "book-",
      "book--open",
      "1book",
      null,
      123,
      "a".repeat(101),
    ])("rejects invalid icon %j", (icon) => {
      expect(
        schema.safeParse({
          ...payload,
          icon,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Domain hierarchy restrictions
========================================================= */

describe("Growth domain creation hierarchy", () => {
  it.each([
    "domainId",
    "categoryId",
    "subcategoryId",
    "parentId",
  ])("rejects parent field %s", (field) => {
    expect(
      growthCreateDomainPayloadSchema.safeParse({
        ...domain,
        [field]: "parent-1",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Category and subcategory parents
========================================================= */

const parentCases = [
  {
    label: "category",
    schema: growthCreateCategoryPayloadSchema,
    payload: category,
    parentField: "domainId",
    prohibitedFields: [
      "categoryId",
      "subcategoryId",
      "parentId",
    ],
  },
  {
    label: "subcategory",
    schema: growthCreateSubcategoryPayloadSchema,
    payload: subcategory,
    parentField: "categoryId",
    prohibitedFields: [
      "domainId",
      "subcategoryId",
      "parentId",
    ],
  },
] as const;

describe.each(parentCases)(
  "Growth $label creation parent",
  ({
    schema,
    payload,
    parentField,
    prohibitedFields,
  }) => {
    it("requires its direct parent identifier", () => {
      const candidate: Record<string, unknown> = {
        ...payload,
      };

      delete candidate[parentField];

      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });

    it.each([
      "parent-1",
      "parent_2",
      "a".repeat(150),
    ])("accepts valid parent ID %j", (parentId) => {
      expect(
        schema.safeParse({
          ...payload,
          [parentField]: parentId,
        }).success,
      ).toBe(true);
    });

    it.each([
      "",
      " ",
      ".",
      "..",
      "parent/child",
      " parent",
      "parent ",
      "__reserved__",
      "parent\nchild",
      "a".repeat(151),
      null,
      undefined,
      123,
      true,
      {},
      [],
    ])("rejects invalid parent ID %j", (parentId) => {
      expect(
        schema.safeParse({
          ...payload,
          [parentField]: parentId,
        }).success,
      ).toBe(false);
    });

    it.each(prohibitedFields)(
      "rejects unrelated hierarchy field %s",
      (field) => {
        expect(
          schema.safeParse({
            ...payload,
            [field]: "parent-1",
          }).success,
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Tag-specific restrictions
========================================================= */

describe("Growth tag creation restrictions", () => {
  it.each([
    ["domainId", "domain-1"],
    ["categoryId", "category-1"],
    ["subcategoryId", "subcategory-1"],
    ["parentId", "parent-1"],
    ["order", 0],
    ["icon", "tag"],
  ])("rejects unsupported field %s", (field, value) => {
    expect(
      growthCreateTagPayloadSchema.safeParse({
        ...tag,
        [field as string]: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Compile-time creation payload contracts
========================================================= */

describe("Growth creation payload type contracts", () => {
  it("defines the exact domain creation fields", () => {
    expectTypeOf<keyof GrowthCreateDomainPayload>()
      .toEqualTypeOf<
        "name" | "description" | "color" | "icon" | "order"
      >();
  });

  it("defines the exact category creation fields", () => {
    expectTypeOf<keyof GrowthCreateCategoryPayload>()
      .toEqualTypeOf<
        keyof GrowthCreateDomainPayload | "domainId"
      >();
  });

  it("defines the exact subcategory creation fields", () => {
    expectTypeOf<keyof GrowthCreateSubcategoryPayload>()
      .toEqualTypeOf<
        keyof GrowthCreateDomainPayload | "categoryId"
      >();
  });

  it("defines the exact tag creation fields", () => {
    expectTypeOf<keyof GrowthCreateTagPayload>()
      .toEqualTypeOf<
        "name" | "description" | "color"
      >();
  });

  it("requires category parent identifiers", () => {
    expectTypeOf<
      GrowthCreateCategoryPayload["domainId"]
    >().toEqualTypeOf<string>();
  });

  it("requires subcategory parent identifiers", () => {
    expectTypeOf<
      GrowthCreateSubcategoryPayload["categoryId"]
    >().toEqualTypeOf<string>();
  });

  it("requires organization order values", () => {
    expectTypeOf<
      GrowthCreateDomainPayload["order"]
    >().toEqualTypeOf<number>();
  });

  it("preserves optional organization descriptions", () => {
    expectTypeOf<
      GrowthCreateDomainPayload["description"]
    >().toEqualTypeOf<string | undefined>();
  });

  it("preserves optional tag colors", () => {
    expectTypeOf<
      GrowthCreateTagPayload["color"]
    >().toEqualTypeOf<string | undefined>();
  });
});
