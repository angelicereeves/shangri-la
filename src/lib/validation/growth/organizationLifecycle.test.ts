import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  growthOrganizationLifecyclePayloadSchema,
  growthArchiveDomainPayloadSchema,
  growthRestoreDomainPayloadSchema,
  growthArchiveCategoryPayloadSchema,
  growthRestoreCategoryPayloadSchema,
  growthArchiveSubcategoryPayloadSchema,
  growthRestoreSubcategoryPayloadSchema,
  growthArchiveTagPayloadSchema,
  growthRestoreTagPayloadSchema,
} from "./organizationMutations";

import type {
  GrowthOrganizationLifecyclePayload,
  GrowthArchiveDomainPayload,
  GrowthRestoreDomainPayload,
  GrowthArchiveCategoryPayload,
  GrowthRestoreCategoryPayload,
  GrowthArchiveSubcategoryPayload,
  GrowthRestoreSubcategoryPayload,
  GrowthArchiveTagPayload,
  GrowthRestoreTagPayload,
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
};

const schema =
  growthOrganizationLifecyclePayloadSchema;

const lifecycleCases = [
  {
    label: "archive domain",
    schema: growthArchiveDomainPayloadSchema,
  },
  {
    label: "restore domain",
    schema: growthRestoreDomainPayloadSchema,
  },
  {
    label: "archive category",
    schema: growthArchiveCategoryPayloadSchema,
  },
  {
    label: "restore category",
    schema: growthRestoreCategoryPayloadSchema,
  },
  {
    label: "archive subcategory",
    schema: growthArchiveSubcategoryPayloadSchema,
  },
  {
    label: "restore subcategory",
    schema: growthRestoreSubcategoryPayloadSchema,
  },
  {
    label: "archive tag",
    schema: growthArchiveTagPayloadSchema,
  },
  {
    label: "restore tag",
    schema: growthRestoreTagPayloadSchema,
  },
] as const;

/* =========================================================
   Shared lifecycle payload validation
========================================================= */

describe("Growth organization lifecycle payload", () => {
  it("accepts a valid lifecycle payload", () => {
    expect(schema.parse(payload)).toEqual(payload);
  });

  it("preserves exact payload fields", () => {
    expect(
      Object.keys(schema.parse(payload)).sort(),
    ).toEqual([
      "entityId",
      "expectedVersion",
    ]);
  });

  it("requires an entity identifier", () => {
    expect(
      schema.safeParse({
        expectedVersion: 4,
      }).success,
    ).toBe(false);
  });

  it("requires an expected version", () => {
    expect(
      schema.safeParse({
        entityId: "entity-1",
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
});

/* =========================================================
   Entity identifier validation
========================================================= */

describe("Growth lifecycle entity identifiers", () => {
  it.each([
    "entity-1",
    "entity_2",
    "domain-123",
    "category-123",
    "subcategory-123",
    "tag-123",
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

describe("Growth lifecycle expected versions", () => {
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

describe("Growth lifecycle metadata protection", () => {
  it.each([
    ["id", "replacement-id"],
    ["userId", "another-user"],
    ["schemaVersion", 1],
    ["version", 5],
    ["createdAt", "2026-12-11T08:00:00.000Z"],
    ["updatedAt", "2026-12-11T09:00:00.000Z"],
    ["archivedAt", "2026-12-11T09:00:00.000Z"],
    ["archivedAt", null],
    ["archivedAt", undefined],
    ["restoredAt", "2026-12-11T09:00:00.000Z"],
    ["normalizedName", "replacement name"],
    ["kind", "domain"],
    ["operationId", "operation-1"],
    ["operationType", "organization.archiveDomain"],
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
   Lifecycle responsibility boundaries
========================================================= */

describe("Growth lifecycle operation boundaries", () => {
  it.each([
    ["archived", true],
    ["archived", false],
    ["active", true],
    ["status", "archived"],
    ["state", "active"],
    ["action", "archive"],
    ["action", "restore"],
    ["cascade", true],
    ["cascade", false],
    ["cascadeArchive", true],
    ["cascadeRestore", true],
    ["includeDescendants", true],
    ["force", true],
    ["permanent", true],
    ["delete", true],
    ["hardDelete", true],
    ["reason", "No longer needed"],
    ["descendantIds", ["entity-2"]],
    ["domainId", "domain-2"],
    ["categoryId", "category-2"],
    ["subcategoryId", "subcategory-2"],
    ["parentId", "parent-2"],
    ["name", "Replacement Name"],
    ["description", "Replacement description"],
    ["color", "#10B981"],
    ["icon", "code"],
    ["order", 5],
    ["changes", { name: "Replacement Name" }],
    ["tagIds", ["tag-1"]],
    ["organization", { kind: "domain", id: "domain-1" }],
    ["unexpected", true],
  ])("rejects unsupported field %s", (field, value) => {
    expect(
      schema.safeParse({
        ...payload,
        [field as string]: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Operation-specific schema compatibility
========================================================= */

describe.each(lifecycleCases)(
  "Growth $label payload contract",
  ({ schema: operationSchema }) => {
    it("accepts the shared lifecycle payload", () => {
      expect(
        operationSchema.parse(payload),
      ).toEqual(payload);
    });

    it("preserves the shared lifecycle fields", () => {
      expect(
        Object.keys(
          operationSchema.parse(payload),
        ).sort(),
      ).toEqual([
        "entityId",
        "expectedVersion",
      ]);
    });

    it("requires entity identity", () => {
      expect(
        operationSchema.safeParse({
          expectedVersion: 4,
        }).success,
      ).toBe(false);
    });

    it("requires optimistic concurrency metadata", () => {
      expect(
        operationSchema.safeParse({
          entityId: "entity-1",
        }).success,
      ).toBe(false);
    });

    it("rejects client-controlled archival timestamps", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          archivedAt: "2026-12-11T09:00:00.000Z",
        }).success,
      ).toBe(false);
    });

    it("rejects cascade instructions", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          cascade: true,
        }).success,
      ).toBe(false);
    });

    it("rejects unrelated mutation fields", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          changes: {
            name: "Replacement Name",
          },
        }).success,
      ).toBe(false);
    });

    it("rejects permanent deletion instructions", () => {
      expect(
        operationSchema.safeParse({
          ...payload,
          permanent: true,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Input immutability and parsing stability
========================================================= */

describe("Growth lifecycle parsing integrity", () => {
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

    expect(candidate.entityId).toBe("entity-1");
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
    const archived =
      growthArchiveDomainPayloadSchema.parse(payload);

    const restored =
      growthRestoreDomainPayloadSchema.parse(payload);

    expect(archived).toEqual(restored);
    expect(archived).not.toBe(restored);

    archived.expectedVersion = 10;

    expect(restored.expectedVersion).toBe(4);
  });
});

/* =========================================================
   Compile-time lifecycle contracts
========================================================= */

describe("Growth lifecycle payload type contracts", () => {
  it("preserves versioned mutation metadata", () => {
    expectTypeOf<GrowthOrganizationLifecyclePayload>()
      .toExtend<GrowthVersionedMutationPayload>();
  });

  it("defines the exact lifecycle payload fields", () => {
    expectTypeOf<keyof GrowthOrganizationLifecyclePayload>()
      .toEqualTypeOf<
        "entityId" | "expectedVersion"
      >();
  });

  it("requires a string entity identifier", () => {
    expectTypeOf<
      GrowthOrganizationLifecyclePayload["entityId"]
    >().toEqualTypeOf<string>();
  });

  it("requires a numerical expected version", () => {
    expectTypeOf<
      GrowthOrganizationLifecyclePayload["expectedVersion"]
    >().toEqualTypeOf<number>();
  });

  it("preserves the archive domain contract", () => {
    expectTypeOf<GrowthArchiveDomainPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the restore domain contract", () => {
    expectTypeOf<GrowthRestoreDomainPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the archive category contract", () => {
    expectTypeOf<GrowthArchiveCategoryPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the restore category contract", () => {
    expectTypeOf<GrowthRestoreCategoryPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the archive subcategory contract", () => {
    expectTypeOf<GrowthArchiveSubcategoryPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the restore subcategory contract", () => {
    expectTypeOf<GrowthRestoreSubcategoryPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the archive tag contract", () => {
    expectTypeOf<GrowthArchiveTagPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });

  it("preserves the restore tag contract", () => {
    expectTypeOf<GrowthRestoreTagPayload>()
      .toEqualTypeOf<GrowthOrganizationLifecyclePayload>();
  });
});
