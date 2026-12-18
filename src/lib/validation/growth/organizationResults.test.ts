import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import type {
  GrowthEntityMutationResult,
} from "@/types/growth/operations";

import {
  GROWTH_ORGANIZATION_OPERATIONS,
} from "@/types/growth/organizationOperations";

import {
  growthOrganizationCreationResultSchema,
  growthOrganizationMutationResultSchema,

  growthCreateDomainResultSchema,
  growthCreateCategoryResultSchema,
  growthCreateSubcategoryResultSchema,
  growthCreateTagResultSchema,

  growthUpdateDomainResultSchema,
  growthUpdateCategoryResultSchema,
  growthUpdateSubcategoryResultSchema,
  growthUpdateTagResultSchema,

  growthMoveCategoryResultSchema,
  growthMoveSubcategoryResultSchema,

  growthArchiveDomainResultSchema,
  growthArchiveCategoryResultSchema,
  growthArchiveSubcategoryResultSchema,
  growthArchiveTagResultSchema,

  growthRestoreDomainResultSchema,
  growthRestoreCategoryResultSchema,
  growthRestoreSubcategoryResultSchema,
  growthRestoreTagResultSchema,

  growthReorderDomainResultSchema,
  growthReorderCategoryResultSchema,
  growthReorderSubcategoryResultSchema,
} from "./organizationResults";

import type {
  GrowthOrganizationCreationResult,
  GrowthOrganizationMutationResult,

  GrowthCreateDomainResult,
  GrowthCreateCategoryResult,
  GrowthCreateSubcategoryResult,
  GrowthCreateTagResult,

  GrowthUpdateDomainResult,
  GrowthUpdateCategoryResult,
  GrowthUpdateSubcategoryResult,
  GrowthUpdateTagResult,

  GrowthMoveCategoryResult,
  GrowthMoveSubcategoryResult,

  GrowthArchiveDomainResult,
  GrowthArchiveCategoryResult,
  GrowthArchiveSubcategoryResult,
  GrowthArchiveTagResult,

  GrowthRestoreDomainResult,
  GrowthRestoreCategoryResult,
  GrowthRestoreSubcategoryResult,
  GrowthRestoreTagResult,

  GrowthReorderDomainResult,
  GrowthReorderCategoryResult,
  GrowthReorderSubcategoryResult,
} from "./organizationResults";

import {
  createGrowthOperationReceiptSchema,
} from "./receipts";

/* =========================================================
   Fixtures
========================================================= */

const creationResult = {
  entityId: "entity-1",
  version: GROWTH_INITIAL_ENTITY_VERSION,
  changed: true,
};

const changedResult = {
  entityId: "entity-1",
  version: 5,
  changed: true,
};

const unchangedResult = {
  entityId: "entity-1",
  version: 4,
  changed: false,
};

const creationCases = [
  {
    operation: "organization.createDomain",
    schema: growthCreateDomainResultSchema,
  },
  {
    operation: "organization.createCategory",
    schema: growthCreateCategoryResultSchema,
  },
  {
    operation: "organization.createSubcategory",
    schema: growthCreateSubcategoryResultSchema,
  },
  {
    operation: "organization.createTag",
    schema: growthCreateTagResultSchema,
  },
] as const;

const mutationCases = [
  {
    operation: "organization.updateDomain",
    schema: growthUpdateDomainResultSchema,
  },
  {
    operation: "organization.updateCategory",
    schema: growthUpdateCategoryResultSchema,
  },
  {
    operation: "organization.updateSubcategory",
    schema: growthUpdateSubcategoryResultSchema,
  },
  {
    operation: "organization.updateTag",
    schema: growthUpdateTagResultSchema,
  },
  {
    operation: "organization.moveCategory",
    schema: growthMoveCategoryResultSchema,
  },
  {
    operation: "organization.moveSubcategory",
    schema: growthMoveSubcategoryResultSchema,
  },
  {
    operation: "organization.archiveDomain",
    schema: growthArchiveDomainResultSchema,
  },
  {
    operation: "organization.archiveCategory",
    schema: growthArchiveCategoryResultSchema,
  },
  {
    operation: "organization.archiveSubcategory",
    schema: growthArchiveSubcategoryResultSchema,
  },
  {
    operation: "organization.archiveTag",
    schema: growthArchiveTagResultSchema,
  },
  {
    operation: "organization.restoreDomain",
    schema: growthRestoreDomainResultSchema,
  },
  {
    operation: "organization.restoreCategory",
    schema: growthRestoreCategoryResultSchema,
  },
  {
    operation: "organization.restoreSubcategory",
    schema: growthRestoreSubcategoryResultSchema,
  },
  {
    operation: "organization.restoreTag",
    schema: growthRestoreTagResultSchema,
  },
  {
    operation: "organization.reorderDomain",
    schema: growthReorderDomainResultSchema,
  },
  {
    operation: "organization.reorderCategory",
    schema: growthReorderCategoryResultSchema,
  },
  {
    operation: "organization.reorderSubcategory",
    schema: growthReorderSubcategoryResultSchema,
  },
] as const;

const sharedCases = [
  {
    label: "creation",
    schema: growthOrganizationCreationResultSchema,
    result: creationResult,
  },
  {
    label: "existing entity mutation",
    schema: growthOrganizationMutationResultSchema,
    result: changedResult,
  },
] as const;

/* =========================================================
   Result inventory
========================================================= */

describe("Growth organization result inventory", () => {
  it("defines four creation result contracts", () => {
    expect(creationCases).toHaveLength(4);
  });

  it("defines seventeen existing entity result contracts", () => {
    expect(mutationCases).toHaveLength(17);
  });

  it("covers every supported organization operation", () => {
    const operations = [
      ...creationCases,
      ...mutationCases,
    ].map(({ operation }) => operation);

    expect(operations).toHaveLength(21);
    expect(new Set(operations).size).toBe(21);

    expect([...operations].sort()).toEqual(
      [...GROWTH_ORGANIZATION_OPERATIONS].sort(),
    );
  });
});

/* =========================================================
   Shared creation result validation
========================================================= */

describe("Growth organization creation results", () => {
  const schema =
    growthOrganizationCreationResultSchema;

  it("accepts a valid creation result", () => {
    expect(schema.parse(creationResult))
      .toEqual(creationResult);
  });

  it.each([
    0,
    -1,
    2,
    3,
    100,
    1.5,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
    NaN,
    Infinity,
    "1",
    null,
    undefined,
    true,
    {},
    [],
  ])("rejects invalid creation version %j", (version) => {
    expect(
      schema.safeParse({
        ...creationResult,
        version,
      }).success,
    ).toBe(false);
  });

  it.each([
    false,
    "true",
    "false",
    1,
    0,
    null,
    undefined,
    {},
    [],
  ])("rejects invalid creation changed value %j", (changed) => {
    expect(
      schema.safeParse({
        ...creationResult,
        changed,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Existing entity mutation result validation
========================================================= */

describe("Growth organization existing entity results", () => {
  const schema =
    growthOrganizationMutationResultSchema;

  it("accepts a meaningful mutation result", () => {
    expect(schema.parse(changedResult))
      .toEqual(changedResult);
  });

  it("accepts a no-op mutation result", () => {
    expect(schema.parse(unchangedResult))
      .toEqual(unchangedResult);
  });

  it.each([
    1,
    2,
    5,
    100,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid entity version %j", (version) => {
    for (const changed of [true, false]) {
      expect(
        schema.parse({
          ...changedResult,
          version,
          changed,
        }),
      ).toEqual({
        ...changedResult,
        version,
        changed,
      });
    }
  });

  it.each([
    0,
    -1,
    -100,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    "",
    null,
    undefined,
    true,
    false,
    {},
    [],
  ])("rejects invalid entity version %j", (version) => {
    expect(
      schema.safeParse({
        ...changedResult,
        version,
      }).success,
    ).toBe(false);
  });

  it.each([
    "true",
    "false",
    1,
    0,
    "",
    null,
    undefined,
    {},
    [],
  ])("rejects non-boolean changed value %j", (changed) => {
    expect(
      schema.safeParse({
        ...changedResult,
        changed,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared strict result boundaries
========================================================= */

describe.each(sharedCases)(
  "Growth $label result boundaries",
  ({ schema, result }) => {
    it("preserves exactly the supported result fields", () => {
      expect(
        Object.keys(schema.parse(result)).sort(),
      ).toEqual([
        "changed",
        "entityId",
        "version",
      ]);
    });

    it.each([
      "entityId",
      "version",
      "changed",
    ])("requires field %s", (field) => {
      const candidate: Record<string, unknown> = {
        ...result,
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
    ])("rejects invalid root result %j", (candidate) => {
      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });

    it.each([
      "entity-1",
      "domain-123",
      "category-123",
      "subcategory-123",
      "tag-123",
      "a".repeat(150),
    ])("accepts valid entity ID %j", (entityId) => {
      expect(
        schema.parse({
          ...result,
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
          ...result,
          entityId,
        }).success,
      ).toBe(false);
    });

    it.each([
      ["id", "replacement-id"],
      ["userId", "user-1"],
      ["schemaVersion", 1],
      ["expectedVersion", 4],
      ["createdAt", "2026-12-11T08:00:00.000Z"],
      ["updatedAt", "2026-12-11T09:00:00.000Z"],
      ["archivedAt", null],
      ["operationId", "operation-1"],
      ["operationType", "organization.createDomain"],
      ["requestFingerprint", "a".repeat(64)],
      ["completedAt", "2026-12-11T09:00:00.000Z"],
      ["replayed", true],
      ["success", true],
      ["data", result],
      ["entity", { id: "entity-1" }],
      ["name", "Software Development"],
      ["normalizedName", "software development"],
      ["kind", "domain"],
      ["domainId", "domain-1"],
      ["categoryId", "category-1"],
      ["order", 10],
      ["tagIds", ["tag-1"]],
      ["changes", {}],
      ["error", { code: "NOT_FOUND" }],
      ["unexpected", true],
    ])("rejects unsupported field %s", (field, value) => {
      expect(
        schema.safeParse({
          ...result,
          [field as string]: value,
        }).success,
      ).toBe(false);
    });

    it("does not mutate frozen input", () => {
      const candidate = Object.freeze({
        ...result,
      });

      schema.parse(candidate);

      expect(candidate).toEqual(result);
    });

    it("returns an independent parsed object", () => {
      const candidate = { ...result };

      const parsed = schema.parse(candidate);

      expect(parsed).not.toBe(candidate);

      parsed.entityId = "replacement-id";

      expect(candidate.entityId).toBe("entity-1");
    });

    it("produces deterministic output", () => {
      expect(schema.parse(result))
        .toEqual(schema.parse(result));
    });

    it("accepts previously parsed output", () => {
      const parsed = schema.parse(result);

      expect(schema.parse(parsed)).toEqual(parsed);
    });
  },
);

/* =========================================================
   Operation-specific creation results
========================================================= */

describe.each(creationCases)(
  "Growth $operation result",
  ({ schema }) => {
    it("accepts the initial creation result", () => {
      expect(schema.parse(creationResult))
        .toEqual(creationResult);
    });

    it("rejects a no-op creation result", () => {
      expect(
        schema.safeParse({
          ...creationResult,
          changed: false,
        }).success,
      ).toBe(false);
    });

    it("rejects a later entity version", () => {
      expect(
        schema.safeParse({
          ...creationResult,
          version: 2,
        }).success,
      ).toBe(false);
    });

    it("rejects a missing entity identifier", () => {
      expect(
        schema.safeParse({
          version: 1,
          changed: true,
        }).success,
      ).toBe(false);
    });

    it("rejects additional metadata", () => {
      expect(
        schema.safeParse({
          ...creationResult,
          userId: "user-1",
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Operation-specific existing entity results
========================================================= */

describe.each(mutationCases)(
  "Growth $operation result",
  ({ schema }) => {
    it("accepts a meaningful mutation result", () => {
      expect(schema.parse(changedResult))
        .toEqual(changedResult);
    });

    it("accepts a no-op result", () => {
      expect(schema.parse(unchangedResult))
        .toEqual(unchangedResult);
    });

    it("rejects an invalid entity version", () => {
      expect(
        schema.safeParse({
          ...changedResult,
          version: 0,
        }).success,
      ).toBe(false);
    });

    it("rejects a non-boolean changed value", () => {
      expect(
        schema.safeParse({
          ...changedResult,
          changed: "true",
        }).success,
      ).toBe(false);
    });

    it("rejects a missing entity identifier", () => {
      expect(
        schema.safeParse({
          version: 5,
          changed: true,
        }).success,
      ).toBe(false);
    });

    it("rejects additional metadata", () => {
      expect(
        schema.safeParse({
          ...changedResult,
          userId: "user-1",
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Receipt schema compatibility
========================================================= */

const receiptMetadata = {
  id: "operation-1",
  userId: "user-1",
  schemaVersion: 1,
  requestFingerprint: "a".repeat(64),
  completedAt: "2026-12-11T09:00:00.000Z",
};

describe.each(creationCases)(
  "Growth $operation receipt result compatibility",
  ({ operation, schema }) => {
    const receiptSchema =
      createGrowthOperationReceiptSchema(
        operation,
        schema,
      );

    it("accepts the original creation result", () => {
      const receipt = {
        ...receiptMetadata,
        operationType: operation,
        result: creationResult,
      };

      expect(receiptSchema.parse(receipt))
        .toEqual(receipt);
    });

    it("rejects a corrupted creation version", () => {
      expect(
        receiptSchema.safeParse({
          ...receiptMetadata,
          operationType: operation,
          result: {
            ...creationResult,
            version: 2,
          },
        }).success,
      ).toBe(false);
    });

    it("rejects a corrupted creation changed status", () => {
      expect(
        receiptSchema.safeParse({
          ...receiptMetadata,
          operationType: operation,
          result: {
            ...creationResult,
            changed: false,
          },
        }).success,
      ).toBe(false);
    });

    it("rejects a mismatched operation name", () => {
      expect(
        receiptSchema.safeParse({
          ...receiptMetadata,
          operationType: "organization.updateDomain",
          result: creationResult,
        }).success,
      ).toBe(false);
    });
  },
);

describe.each(mutationCases)(
  "Growth $operation receipt result compatibility",
  ({ operation, schema }) => {
    const receiptSchema =
      createGrowthOperationReceiptSchema(
        operation,
        schema,
      );

    it("accepts a meaningful mutation receipt", () => {
      const receipt = {
        ...receiptMetadata,
        operationType: operation,
        result: changedResult,
      };

      expect(receiptSchema.parse(receipt))
        .toEqual(receipt);
    });

    it("accepts a no-op mutation receipt", () => {
      const receipt = {
        ...receiptMetadata,
        operationType: operation,
        result: unchangedResult,
      };

      expect(receiptSchema.parse(receipt))
        .toEqual(receipt);
    });

    it("rejects a corrupted result", () => {
      expect(
        receiptSchema.safeParse({
          ...receiptMetadata,
          operationType: operation,
          result: {
            ...changedResult,
            version: 0,
          },
        }).success,
      ).toBe(false);
    });

    it("rejects a mismatched operation name", () => {
      expect(
        receiptSchema.safeParse({
          ...receiptMetadata,
          operationType: "organization.createDomain",
          result: changedResult,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Compile-time result contracts
========================================================= */

describe("Growth organization result type contracts", () => {
  it("preserves the generic creation result contract", () => {
    expectTypeOf<GrowthOrganizationCreationResult>()
      .toExtend<GrowthEntityMutationResult>();
  });

  it("preserves the generic mutation result contract", () => {
    expectTypeOf<GrowthOrganizationMutationResult>()
      .toEqualTypeOf<GrowthEntityMutationResult>();
  });

  it("matches the creation runtime schema", () => {
    expectTypeOf<GrowthOrganizationCreationResult>()
      .toEqualTypeOf<
        Readonly<
          z.output<typeof growthOrganizationCreationResultSchema>
        >
      >();
  });

  it("matches the mutation runtime schema", () => {
    expectTypeOf<GrowthOrganizationMutationResult>()
      .toEqualTypeOf<
        Readonly<
          z.output<typeof growthOrganizationMutationResultSchema>
        >
      >();
  });

  it("restricts creation to the initial entity version", () => {
    expectTypeOf<
      GrowthOrganizationCreationResult["version"]
    >().toEqualTypeOf<
      typeof GROWTH_INITIAL_ENTITY_VERSION
    >();
  });

  it("restricts creation changed status to true", () => {
    expectTypeOf<
      GrowthOrganizationCreationResult["changed"]
    >().toEqualTypeOf<true>();
  });

  it("supports both mutation changed states", () => {
    expectTypeOf<
      GrowthOrganizationMutationResult["changed"]
    >().toEqualTypeOf<boolean>();
  });

  it("preserves exact creation result fields", () => {
    expectTypeOf<
      keyof GrowthOrganizationCreationResult
    >().toEqualTypeOf<
      "entityId" | "version" | "changed"
    >();
  });

  it("preserves exact mutation result fields", () => {
    expectTypeOf<
      keyof GrowthOrganizationMutationResult
    >().toEqualTypeOf<
      "entityId" | "version" | "changed"
    >();
  });

  it("preserves all creation result aliases", () => {
    expectTypeOf<GrowthCreateDomainResult>()
      .toEqualTypeOf<GrowthOrganizationCreationResult>();

    expectTypeOf<GrowthCreateCategoryResult>()
      .toEqualTypeOf<GrowthOrganizationCreationResult>();

    expectTypeOf<GrowthCreateSubcategoryResult>()
      .toEqualTypeOf<GrowthOrganizationCreationResult>();

    expectTypeOf<GrowthCreateTagResult>()
      .toEqualTypeOf<GrowthOrganizationCreationResult>();
  });

  it("preserves all update result aliases", () => {
    expectTypeOf<GrowthUpdateDomainResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthUpdateCategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthUpdateSubcategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthUpdateTagResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();
  });

  it("preserves all movement result aliases", () => {
    expectTypeOf<GrowthMoveCategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthMoveSubcategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();
  });

  it("preserves all archive result aliases", () => {
    expectTypeOf<GrowthArchiveDomainResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthArchiveCategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthArchiveSubcategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthArchiveTagResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();
  });

  it("preserves all restore result aliases", () => {
    expectTypeOf<GrowthRestoreDomainResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthRestoreCategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthRestoreSubcategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthRestoreTagResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();
  });

  it("preserves all reorder result aliases", () => {
    expectTypeOf<GrowthReorderDomainResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthReorderCategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();

    expectTypeOf<GrowthReorderSubcategoryResult>()
      .toEqualTypeOf<GrowthOrganizationMutationResult>();
  });
});
