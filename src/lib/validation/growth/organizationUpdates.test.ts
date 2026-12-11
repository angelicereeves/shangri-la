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
  growthOrganizationChangesSchema,
  growthTagChangesSchema,
  growthUpdateDomainPayloadSchema,
  growthUpdateCategoryPayloadSchema,
  growthUpdateSubcategoryPayloadSchema,
  growthUpdateTagPayloadSchema,
} from "./organizationMutations";

import type {
  GrowthOrganizationChanges,
  GrowthTagChanges,
  GrowthUpdateDomainPayload,
  GrowthUpdateCategoryPayload,
  GrowthUpdateSubcategoryPayload,
  GrowthUpdateTagPayload,
} from "./organizationMutations";

import type {
  GrowthVersionedMutationPayload,
} from "@/types/growth/operations";

/* =========================================================
   Fixtures
========================================================= */

const basePayload = {
  entityId: "entity-1",
  expectedVersion: 4,
};

const updateCases = [
  {
    label: "domain",
    schema: growthUpdateDomainPayloadSchema,
    nameLimit: GROWTH_VALIDATION_LIMITS.nameLength,
  },
  {
    label: "category",
    schema: growthUpdateCategoryPayloadSchema,
    nameLimit: GROWTH_VALIDATION_LIMITS.nameLength,
  },
  {
    label: "subcategory",
    schema: growthUpdateSubcategoryPayloadSchema,
    nameLimit: GROWTH_VALIDATION_LIMITS.nameLength,
  },
  {
    label: "tag",
    schema: growthUpdateTagPayloadSchema,
    nameLimit: GROWTH_VALIDATION_LIMITS.tagLength,
  },
] as const;

/* =========================================================
   Shared update validation
========================================================= */

describe.each(updateCases)(
  "Growth $label update payload",
  ({ schema, nameLimit }) => {
    it("accepts a name-only update", () => {
      const payload = {
        ...basePayload,
        changes: {
          name: "Updated Name",
        },
      };

      expect(schema.parse(payload)).toEqual(payload);
    });

    it("accepts a description-only update", () => {
      const payload = {
        ...basePayload,
        changes: {
          description: "Updated description",
        },
      };

      expect(schema.parse(payload)).toEqual(payload);
    });

    it("accepts a color-only update", () => {
      const payload = {
        ...basePayload,
        changes: {
          color: "#10B981",
        },
      };

      expect(schema.parse(payload)).toEqual(payload);
    });

    it("accepts multiple simultaneous changes", () => {
      const payload = {
        ...basePayload,
        changes: {
          name: "Updated Name",
          description: "Updated description",
          color: "#10B981",
        },
      };

      expect(schema.parse(payload)).toEqual(payload);
    });

    it("trims replacement names", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            name: "  Updated Name  ",
          },
        }).changes.name,
      ).toBe("Updated Name");
    });

    it("trims replacement descriptions", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            description: "  Updated description  ",
          },
        }).changes.description,
      ).toBe("Updated description");
    });

    it("preserves display capitalization", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            name: "JavaScript",
          },
        }).changes.name,
      ).toBe("JavaScript");
    });

    it("preserves Unicode names", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            name: "Développement",
          },
        }).changes.name,
      ).toBe("Développement");
    });

    it("accepts maximum-length names", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            name: "a".repeat(nameLimit),
          },
        }).success,
      ).toBe(true);
    });

    it("rejects oversized names", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            name: "a".repeat(nameLimit + 1),
          },
        }).success,
      ).toBe(false);
    });

    it("accepts maximum-length descriptions", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            description: "a".repeat(
              GROWTH_VALIDATION_LIMITS.descriptionLength,
            ),
          },
        }).success,
      ).toBe(true);
    });

    it("rejects oversized descriptions", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            description: "a".repeat(
              GROWTH_VALIDATION_LIMITS.descriptionLength + 1,
            ),
          },
        }).success,
      ).toBe(false);
    });

    it.each([
      "",
      " ",
      "\t\n",
      null,
      123,
      true,
      [],
      {},
    ])("rejects invalid replacement name %j", (name) => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: { name },
        }).success,
      ).toBe(false);
    });

    it.each([
      123,
      true,
      [],
      {},
    ])(
      "rejects invalid replacement description %j",
      (description) => {
        expect(
          schema.safeParse({
            ...basePayload,
            changes: { description },
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "#fff",
      "#12345678",
      "red",
      "123456",
      "#GGGGGG",
      "",
      123,
      true,
      [],
      {},
    ])("rejects invalid replacement color %j", (color) => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: { color },
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Optional field removal
========================================================= */

describe.each(updateCases)(
  "Growth $label optional field semantics",
  ({ schema }) => {
    it("accepts explicit description removal", () => {
      const parsed = schema.parse({
        ...basePayload,
        changes: {
          description: null,
        },
      });

      expect(parsed.changes.description).toBeNull();
    });

    it("accepts explicit color removal", () => {
      const parsed = schema.parse({
        ...basePayload,
        changes: {
          color: null,
        },
      });

      expect(parsed.changes.color).toBeNull();
    });

    it("accepts simultaneous optional field removal", () => {
      const parsed = schema.parse({
        ...basePayload,
        changes: {
          description: null,
          color: null,
        },
      });

      expect(parsed.changes).toEqual({
        description: null,
        color: null,
      });
    });

    it("distinguishes an empty description from removal", () => {
      const empty = schema.parse({
        ...basePayload,
        changes: {
          description: "",
        },
      });

      const removed = schema.parse({
        ...basePayload,
        changes: {
          description: null,
        },
      });

      expect(empty.changes.description).toBe("");
      expect(removed.changes.description).toBeNull();
      expect(empty.changes).not.toEqual(removed.changes);
    });

    it("accepts a whitespace-only description as empty", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            description: "   ",
          },
        }).changes.description,
      ).toBe("");
    });

    it("does not introduce omitted fields", () => {
      const parsed = schema.parse({
        ...basePayload,
        changes: {
          name: "Updated Name",
        },
      });

      expect(Object.keys(parsed.changes))
        .toEqual(["name"]);
    });

    it("accepts undefined alongside a meaningful change", () => {
      const parsed = schema.parse({
        ...basePayload,
        changes: {
          name: undefined,
          description: null,
        },
      });

      expect(parsed.changes.name).toBeUndefined();
      expect(parsed.changes.description).toBeNull();
    });

    it("accepts removal alongside replacement", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            name: "Updated Name",
            color: null,
          },
        }).changes,
      ).toEqual({
        name: "Updated Name",
        color: null,
      });
    });

    it("rejects removal of the required name", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            name: null,
            color: null,
          },
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Empty and malformed changes
========================================================= */

describe.each(updateCases)(
  "Growth $label changes integrity",
  ({ schema }) => {
    it.each([
      {},
      { name: undefined },
      { description: undefined },
      { color: undefined },
      {
        name: undefined,
        description: undefined,
        color: undefined,
      },
      null,
      undefined,
      "",
      "name",
      123,
      true,
      [],
    ])("rejects invalid changes %j", (changes) => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes,
        }).success,
      ).toBe(false);
    });

    it("requires the changes object", () => {
      expect(
        schema.safeParse(basePayload).success,
      ).toBe(false);
    });

    it("rejects mixed valid and invalid changes", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            name: "Updated Name",
            color: "invalid",
          },
        }).success,
      ).toBe(false);
    });

    it("rejects flattened update fields", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          name: "Updated Name",
        }).success,
      ).toBe(false);
    });

    it("rejects extra flattened fields with valid changes", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          name: "Unexpected Name",
          changes: {
            name: "Updated Name",
          },
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Entity identity and optimistic concurrency
========================================================= */

describe.each(updateCases)(
  "Growth $label update concurrency",
  ({ schema }) => {
    const changes = {
      name: "Updated Name",
    };

    it("requires an entity identifier", () => {
      expect(
        schema.safeParse({
          expectedVersion: 4,
          changes,
        }).success,
      ).toBe(false);
    });

    it("requires an expected version", () => {
      expect(
        schema.safeParse({
          entityId: "entity-1",
          changes,
        }).success,
      ).toBe(false);
    });

    it.each([
      "entity-1",
      "entity_2",
      "a".repeat(150),
    ])("accepts valid entity ID %j", (entityId) => {
      expect(
        schema.safeParse({
          ...basePayload,
          entityId,
          changes,
        }).success,
      ).toBe(true);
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
      "a".repeat(151),
      null,
      undefined,
      123,
      true,
    ])("rejects invalid entity ID %j", (entityId) => {
      expect(
        schema.safeParse({
          ...basePayload,
          entityId,
          changes,
        }).success,
      ).toBe(false);
    });

    it.each([
      1,
      4,
      100,
      Number.MAX_SAFE_INTEGER,
    ])("accepts valid expected version %j", (expectedVersion) => {
      expect(
        schema.parse({
          ...basePayload,
          expectedVersion,
          changes,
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
    ])("rejects invalid expected version %j", (expectedVersion) => {
      expect(
        schema.safeParse({
          ...basePayload,
          expectedVersion,
          changes,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Server-controlled fields
========================================================= */

const prohibitedFields = [
  ["id", "replacement-id"],
  ["userId", "another-user"],
  ["schemaVersion", 1],
  ["version", 5],
  ["createdAt", "2026-12-11T08:00:00.000Z"],
  ["updatedAt", "2026-12-11T09:00:00.000Z"],
  ["archivedAt", "2026-12-11T09:00:00.000Z"],
  ["normalizedName", "updated name"],
  ["kind", "domain"],
  ["domainId", "domain-2"],
  ["categoryId", "category-2"],
  ["subcategoryId", "subcategory-2"],
  ["parentId", "parent-2"],
  ["order", 5],
  ["operationId", "operation-1"],
  ["operationType", "organization.updateDomain"],
  ["unexpected", true],
] as const;

describe.each(updateCases)(
  "Growth $label update field protection",
  ({ schema }) => {
    it.each(prohibitedFields)(
      "rejects prohibited root field %s",
      (field, value) => {
        expect(
          schema.safeParse({
            ...basePayload,
            changes: {
              name: "Updated Name",
            },
            [field]: value,
          }).success,
        ).toBe(false);
      },
    );

    it.each(prohibitedFields)(
      "rejects prohibited changes field %s",
      (field, value) => {
        expect(
          schema.safeParse({
            ...basePayload,
            changes: {
              name: "Updated Name",
              [field]: value,
            },
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      ["entityId", "another-entity"],
      ["expectedVersion", 5],
    ])(
      "rejects mutation metadata inside changes: %s",
      (field, value) => {
        expect(
          schema.safeParse({
            ...basePayload,
            changes: {
              name: "Updated Name",
              [field as string]: value,
            },
          }).success,
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Organization icon changes
========================================================= */

const organizationCases = [
  {
    label: "domain",
    schema: growthUpdateDomainPayloadSchema,
  },
  {
    label: "category",
    schema: growthUpdateCategoryPayloadSchema,
  },
  {
    label: "subcategory",
    schema: growthUpdateSubcategoryPayloadSchema,
  },
] as const;

describe.each(organizationCases)(
  "Growth $label icon updates",
  ({ schema }) => {
    it.each([
      "code",
      "book-open",
      "graduation-cap",
      "circle-2",
      "a".repeat(100),
    ])("accepts valid replacement icon %j", (icon) => {
      expect(
        schema.parse({
          ...basePayload,
          changes: { icon },
        }).changes.icon,
      ).toBe(icon);
    });

    it("accepts explicit icon removal", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            icon: null,
          },
        }).changes.icon,
      ).toBeNull();
    });

    it("rejects an undefined-only icon change", () => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: {
            icon: undefined,
          },
        }).success,
      ).toBe(false);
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
      123,
      true,
      "a".repeat(101),
    ])("rejects invalid replacement icon %j", (icon) => {
      expect(
        schema.safeParse({
          ...basePayload,
          changes: { icon },
        }).success,
      ).toBe(false);
    });

    it("accepts removal of all optional presentation fields", () => {
      expect(
        schema.parse({
          ...basePayload,
          changes: {
            description: null,
            color: null,
            icon: null,
          },
        }).changes,
      ).toEqual({
        description: null,
        color: null,
        icon: null,
      });
    });
  },
);

/* =========================================================
   Tag independence
========================================================= */

describe("Growth tag update restrictions", () => {
  it.each([
    "tag",
    null,
    undefined,
    123,
  ])("rejects unsupported icon change %j", (icon) => {
    expect(
      growthUpdateTagPayloadSchema.safeParse({
        ...basePayload,
        changes: {
          name: "Updated Tag",
          icon,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared changes schemas
========================================================= */

describe("Growth standalone changes schemas", () => {
  it("accepts standalone organization changes", () => {
    expect(
      growthOrganizationChangesSchema.parse({
        name: "Technology",
        icon: null,
      }),
    ).toEqual({
      name: "Technology",
      icon: null,
    });
  });

  it("accepts standalone tag changes", () => {
    expect(
      growthTagChangesSchema.parse({
        name: "JavaScript",
        color: null,
      }),
    ).toEqual({
      name: "JavaScript",
      color: null,
    });
  });

  it("rejects empty standalone organization changes", () => {
    expect(
      growthOrganizationChangesSchema.safeParse({})
        .success,
    ).toBe(false);
  });

  it("rejects empty standalone tag changes", () => {
    expect(
      growthTagChangesSchema.safeParse({})
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Input immutability and deterministic parsing
========================================================= */

describe.each(updateCases)(
  "Growth $label update parsing integrity",
  ({ schema }) => {
    it("does not mutate frozen input", () => {
      const changes = Object.freeze({
        name: "  Updated Name  ",
        description: null,
      });

      const payload = Object.freeze({
        ...basePayload,
        changes,
      });

      schema.parse(payload);

      expect(payload.changes.name)
        .toBe("  Updated Name  ");

      expect(payload.changes.description)
        .toBeNull();
    });

    it("returns independent parsed objects", () => {
      const payload = {
        ...basePayload,
        changes: {
          name: "Updated Name",
        },
      };

      const parsed = schema.parse(payload);

      expect(parsed).not.toBe(payload);
      expect(parsed.changes).not.toBe(payload.changes);

      parsed.changes.name = "Different Name";

      expect(payload.changes.name)
        .toBe("Updated Name");
    });

    it("produces deterministic parsed output", () => {
      const payload = {
        ...basePayload,
        changes: {
          name: "  Updated Name  ",
          description: null,
        },
      };

      expect(schema.parse(payload))
        .toEqual(schema.parse(payload));
    });

    it("accepts previously parsed output", () => {
      const parsed = schema.parse({
        ...basePayload,
        changes: {
          name: "  Updated Name  ",
          color: null,
        },
      });

      expect(schema.parse(parsed)).toEqual(parsed);
    });
  },
);

/* =========================================================
   Compile-time mutation contracts
========================================================= */

describe("Growth update payload type contracts", () => {
  it("defines exact organization changes fields", () => {
    expectTypeOf<keyof GrowthOrganizationChanges>()
      .toEqualTypeOf<
        "name" | "description" | "color" | "icon"
      >();
  });

  it("defines exact tag changes fields", () => {
    expectTypeOf<keyof GrowthTagChanges>()
      .toEqualTypeOf<
        "name" | "description" | "color"
      >();
  });

  it("does not permit null organization names", () => {
    expectTypeOf<GrowthOrganizationChanges["name"]>()
      .toEqualTypeOf<string | undefined>();
  });

  it("does not permit null tag names", () => {
    expectTypeOf<GrowthTagChanges["name"]>()
      .toEqualTypeOf<string | undefined>();
  });

  it("supports organization description removal", () => {
    expectTypeOf<
      GrowthOrganizationChanges["description"]
    >().toEqualTypeOf<string | null | undefined>();
  });

  it("supports organization color removal", () => {
    expectTypeOf<
      GrowthOrganizationChanges["color"]
    >().toEqualTypeOf<string | null | undefined>();
  });

  it("supports organization icon removal", () => {
    expectTypeOf<
      GrowthOrganizationChanges["icon"]
    >().toEqualTypeOf<string | null | undefined>();
  });

  it("supports tag description removal", () => {
    expectTypeOf<GrowthTagChanges["description"]>()
      .toEqualTypeOf<string | null | undefined>();
  });

  it("supports tag color removal", () => {
    expectTypeOf<GrowthTagChanges["color"]>()
      .toEqualTypeOf<string | null | undefined>();
  });

  it("preserves versioned domain mutation metadata", () => {
    expectTypeOf<GrowthUpdateDomainPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("preserves versioned category mutation metadata", () => {
    expectTypeOf<GrowthUpdateCategoryPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("preserves versioned subcategory mutation metadata", () => {
    expectTypeOf<GrowthUpdateSubcategoryPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("preserves versioned tag mutation metadata", () => {
    expectTypeOf<GrowthUpdateTagPayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("defines exact domain update payload fields", () => {
    expectTypeOf<keyof GrowthUpdateDomainPayload>()
      .toEqualTypeOf<
        "entityId" | "expectedVersion" | "changes"
      >();
  });

  it("keeps category and domain update shapes compatible", () => {
    expectTypeOf<GrowthUpdateCategoryPayload>()
      .toEqualTypeOf<GrowthUpdateDomainPayload>();
  });

  it("keeps subcategory and domain update shapes compatible", () => {
    expectTypeOf<GrowthUpdateSubcategoryPayload>()
      .toEqualTypeOf<GrowthUpdateDomainPayload>();
  });

  it("defines exact tag update payload fields", () => {
    expectTypeOf<keyof GrowthUpdateTagPayload>()
      .toEqualTypeOf<
        "entityId" | "expectedVersion" | "changes"
      >();
  });

  it("uses organization changes for domain updates", () => {
    expectTypeOf<GrowthUpdateDomainPayload["changes"]>()
      .toEqualTypeOf<GrowthOrganizationChanges>();
  });

  it("uses tag changes for tag updates", () => {
    expectTypeOf<GrowthUpdateTagPayload["changes"]>()
      .toEqualTypeOf<GrowthTagChanges>();
  });
});
