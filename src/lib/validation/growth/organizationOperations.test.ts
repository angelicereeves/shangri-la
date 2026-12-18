import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_ORGANIZATION_OPERATIONS,
  GROWTH_ORGANIZATION_CREATE_OPERATIONS,
  GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
  GROWTH_ORGANIZATION_MOVE_OPERATIONS,
  GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
  GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
  GROWTH_ORGANIZATION_REORDER_OPERATIONS,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationOperation,
  GrowthOrganizationCreateOperation,
  GrowthOrganizationUpdateOperation,
  GrowthOrganizationMoveOperation,
  GrowthOrganizationArchiveOperation,
  GrowthOrganizationRestoreOperation,
  GrowthOrganizationReorderOperation,
  GrowthOrganizationLifecycleOperation,
  GrowthOrganizationVersionedOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  growthOrganizationOperationSchema,
  growthOrganizationCreateOperationSchema,
  growthOrganizationUpdateOperationSchema,
  growthOrganizationMoveOperationSchema,
  growthOrganizationArchiveOperationSchema,
  growthOrganizationRestoreOperationSchema,
  growthOrganizationReorderOperationSchema,
  growthOrganizationLifecycleOperationSchema,
  growthOrganizationVersionedOperationSchema,
  isGrowthOrganizationOperation,
  isGrowthOrganizationCreateOperation,
  isGrowthOrganizationVersionedOperation,
  isGrowthOrganizationLifecycleOperation,
} from "./organizationOperations";

import {
  growthOperationTypeSchema,
} from "./operations";

import type { z } from "zod";

/* =========================================================
   Independent expected operation inventory
========================================================= */

const expectedOperations = [
  "organization.createDomain",
  "organization.createCategory",
  "organization.createSubcategory",
  "organization.createTag",

  "organization.updateDomain",
  "organization.updateCategory",
  "organization.updateSubcategory",
  "organization.updateTag",

  "organization.moveCategory",
  "organization.moveSubcategory",

  "organization.archiveDomain",
  "organization.archiveCategory",
  "organization.archiveSubcategory",
  "organization.archiveTag",

  "organization.restoreDomain",
  "organization.restoreCategory",
  "organization.restoreSubcategory",
  "organization.restoreTag",

  "organization.reorderDomain",
  "organization.reorderCategory",
  "organization.reorderSubcategory",
] as const;

const families = [
  {
    label: "creation",
    operations: GROWTH_ORGANIZATION_CREATE_OPERATIONS,
    schema: growthOrganizationCreateOperationSchema,
    count: 4,
    prefix: "organization.create",
  },
  {
    label: "update",
    operations: GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
    schema: growthOrganizationUpdateOperationSchema,
    count: 4,
    prefix: "organization.update",
  },
  {
    label: "movement",
    operations: GROWTH_ORGANIZATION_MOVE_OPERATIONS,
    schema: growthOrganizationMoveOperationSchema,
    count: 2,
    prefix: "organization.move",
  },
  {
    label: "archive",
    operations: GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
    schema: growthOrganizationArchiveOperationSchema,
    count: 4,
    prefix: "organization.archive",
  },
  {
    label: "restore",
    operations: GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
    schema: growthOrganizationRestoreOperationSchema,
    count: 4,
    prefix: "organization.restore",
  },
  {
    label: "reordering",
    operations: GROWTH_ORGANIZATION_REORDER_OPERATIONS,
    schema: growthOrganizationReorderOperationSchema,
    count: 3,
    prefix: "organization.reorder",
  },
] as const;

/* =========================================================
   Allowlist integrity
========================================================= */

describe("Growth organization operation inventory", () => {
  it("contains exactly 21 operations", () => {
    expect(GROWTH_ORGANIZATION_OPERATIONS)
      .toHaveLength(21);
  });

  it("contains no duplicate operations", () => {
    expect(
      new Set(GROWTH_ORGANIZATION_OPERATIONS).size,
    ).toBe(21);
  });

  it("matches the independently specified inventory", () => {
    expect(
      [...GROWTH_ORGANIZATION_OPERATIONS].sort(),
    ).toEqual(
      [...expectedOperations].sort(),
    );
  });

  it("contains exactly the combined operation families", () => {
    const combined = families.flatMap(
      ({ operations }) => [...operations],
    );

    expect(combined).toHaveLength(21);

    expect([...combined].sort()).toEqual(
      [...expectedOperations].sort(),
    );
  });

  it("uses the organization namespace exclusively", () => {
    expect(
      GROWTH_ORGANIZATION_OPERATIONS.every(
        (operation) =>
          operation.startsWith("organization."),
      ),
    ).toBe(true);
  });

  it("freezes the complete operation allowlist", () => {
    expect(
      Object.isFrozen(GROWTH_ORGANIZATION_OPERATIONS),
    ).toBe(true);
  });

  it("prevents runtime modification of the allowlist", () => {
    expect(
      Reflect.set(
        GROWTH_ORGANIZATION_OPERATIONS,
        "0",
        "organization.deleteDomain",
      ),
    ).toBe(false);

    expect(
      Reflect.set(
        GROWTH_ORGANIZATION_OPERATIONS,
        "21",
        "organization.deleteDomain",
      ),
    ).toBe(false);

    expect(GROWTH_ORGANIZATION_OPERATIONS)
      .toHaveLength(21);
  });
});

/* =========================================================
   Supported operations
========================================================= */

describe("Growth supported organization operations", () => {
  it.each(expectedOperations)(
    "accepts registered operation %s",
    (operation) => {
      expect(
        growthOrganizationOperationSchema.parse(operation),
      ).toBe(operation);

      expect(
        isGrowthOrganizationOperation(operation),
      ).toBe(true);
    },
  );

  it.each(expectedOperations)(
    "preserves generic Growth compatibility for %s",
    (operation) => {
      expect(
        growthOperationTypeSchema.safeParse(operation)
          .success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   Unsupported but syntactically valid operations
========================================================= */

describe("Growth unsupported organization operations", () => {
  it.each([
    "organization.deleteDomain",
    "organization.deleteCategory",
    "organization.deleteSubcategory",
    "organization.deleteTag",
    "organization.moveDomain",
    "organization.moveTag",
    "organization.reorderTag",
    "organization.createOrganization",
    "organization.updateOrganization",
    "organization.archiveOrganization",
    "organization.restoreOrganization",
    "organization.mergeDomain",
    "organization.mergeCategory",
    "organization.bulkCreate",
    "organization.bulkUpdate",
    "organization.bulkArchive",
    "organization.bulkRestore",
    "organization.bulkReorder",
    "organization.hardDeleteDomain",
    "organization.purgeTag",
    "organization.create",
    "organization.update",
    "organization.archive",
    "organization.restore",
    "organization.reorder",
    "organization.constructor",
    "organization.toString",
  ])("rejects unsupported operation %s", (operation) => {
    expect(
      growthOperationTypeSchema.safeParse(operation)
        .success,
    ).toBe(true);

    expect(
      growthOrganizationOperationSchema.safeParse(
        operation,
      ).success,
    ).toBe(false);

    expect(
      isGrowthOrganizationOperation(operation),
    ).toBe(false);
  });
});

/* =========================================================
   Other Growth namespaces
========================================================= */

describe("Growth organization namespace isolation", () => {
  it.each([
    "skill.create",
    "learning.create",
    "practice.create",
    "path.create",
    "personal.create",
    "career.create",
    "job.create",
    "achievement.create",
    "resource.create",
  ])("rejects operation from another namespace: %s", (operation) => {
    expect(
      growthOperationTypeSchema.safeParse(operation)
        .success,
    ).toBe(true);

    expect(
      isGrowthOrganizationOperation(operation),
    ).toBe(false);
  });
});

/* =========================================================
   Malformed operation names
========================================================= */

describe("Growth malformed organization operation names", () => {
  it.each([
    "",
    " ",
    "organization",
    "organization.",
    ".createDomain",
    "organization.CreateDomain",
    "Organization.createDomain",
    "ORGANIZATION.createDomain",
    "organization.createdomain",
    "organization.CREATE_DOMAIN",
    "organization.create_domain",
    "organization.create-domain",
    "organization.domain.create",
    "organization..createDomain",
    " organization.createDomain",
    "organization.createDomain ",
    "organization.createDomain\n",
    "organization.createDomain\t",
    "organization.createDomain\u0000",
    "organization.createDomain.extra",
    "organization/createDomain",
    "organization: createDomain",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "hasOwnProperty",
    "a".repeat(101),
  ])("rejects malformed operation %j", (operation) => {
    expect(
      growthOrganizationOperationSchema.safeParse(
        operation,
      ).success,
    ).toBe(false);

    expect(
      isGrowthOrganizationOperation(operation),
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    0,
    1,
    true,
    false,
    {},
    [],
    ["organization.createDomain"],
    { operationType: "organization.createDomain" },
    new String("organization.createDomain"),
  ])("rejects non-string operation %j", (operation) => {
    expect(
      growthOrganizationOperationSchema.safeParse(
        operation,
      ).success,
    ).toBe(false);

    expect(
      isGrowthOrganizationOperation(operation),
    ).toBe(false);
  });
});

/* =========================================================
   Individual operation families
========================================================= */

describe.each(families)(
  "Growth organization $label operation family",
  ({ operations, schema, count, prefix }) => {
    it("contains the expected number of operations", () => {
      expect(operations).toHaveLength(count);
    });

    it("contains no duplicates", () => {
      expect(new Set(operations).size).toBe(count);
    });

    it("is immutable", () => {
      expect(Object.isFrozen(operations)).toBe(true);
    });

    it("contains only the independently expected family", () => {
      const expected = expectedOperations.filter(
        (operation) => operation.startsWith(prefix),
      );

      expect([...operations].sort()).toEqual(
        [...expected].sort(),
      );
    });

    it.each(expectedOperations)(
      "correctly classifies %s",
      (operation) => {
        const expected = operation.startsWith(prefix);

        expect(
          schema.safeParse(operation).success,
        ).toBe(expected);
      },
    );

    it("rejects unsupported operations", () => {
      expect(
        schema.safeParse("organization.deleteDomain")
          .success,
      ).toBe(false);
    });

    it("rejects non-string values", () => {
      expect(schema.safeParse(null).success)
        .toBe(false);

      expect(schema.safeParse({}).success)
        .toBe(false);
    });
  },
);

/* =========================================================
   Composite operation families
========================================================= */

describe("Growth composite organization operation families", () => {
  it("contains exactly eight lifecycle operations", () => {
    expect(
      growthOrganizationLifecycleOperationSchema.options,
    ).toHaveLength(8);
  });

  it("contains exactly seventeen versioned operations", () => {
    expect(
      growthOrganizationVersionedOperationSchema.options,
    ).toHaveLength(17);
  });

  it.each(expectedOperations)(
    "correctly classifies lifecycle operation %s",
    (operation) => {
      const expected =
        operation.startsWith("organization.archive") ||
        operation.startsWith("organization.restore");

      expect(
        growthOrganizationLifecycleOperationSchema
          .safeParse(operation).success,
      ).toBe(expected);

      expect(
        isGrowthOrganizationLifecycleOperation(operation),
      ).toBe(expected);
    },
  );

  it.each(expectedOperations)(
    "correctly classifies versioned operation %s",
    (operation) => {
      const expected =
        !operation.startsWith("organization.create");

      expect(
        growthOrganizationVersionedOperationSchema
          .safeParse(operation).success,
      ).toBe(expected);

      expect(
        isGrowthOrganizationVersionedOperation(operation),
      ).toBe(expected);
    },
  );

  it.each(expectedOperations)(
    "correctly classifies creation operation %s",
    (operation) => {
      const expected =
        operation.startsWith("organization.create");

      expect(
        isGrowthOrganizationCreateOperation(operation),
      ).toBe(expected);
    },
  );

  it.each(expectedOperations)(
    "belongs to exactly one concurrency family: %s",
    (operation) => {
      const creation =
        isGrowthOrganizationCreateOperation(operation);

      const versioned =
        isGrowthOrganizationVersionedOperation(operation);

      expect(
        Number(creation) + Number(versioned),
      ).toBe(1);
    },
  );

  it.each([
    "organization.deleteDomain",
    "organization.moveTag",
    "organization.reorderTag",
    "skill.create",
    "",
    null,
    undefined,
    {},
  ])("rejects unsupported composite operation %j", (operation) => {
    expect(
      isGrowthOrganizationCreateOperation(operation),
    ).toBe(false);

    expect(
      isGrowthOrganizationVersionedOperation(operation),
    ).toBe(false);

    expect(
      isGrowthOrganizationLifecycleOperation(operation),
    ).toBe(false);
  });
});

/* =========================================================
   Compile-time operation contracts
========================================================= */

describe("Growth organization operation type contracts", () => {
  it("matches the independently specified operation union", () => {
    expectTypeOf<GrowthOrganizationOperation>()
      .toEqualTypeOf<
        (typeof expectedOperations)[number]
      >();
  });

  it("extends the generic Growth operation type", () => {
    expectTypeOf<GrowthOrganizationOperation>()
      .toExtend<GrowthOperationType>();
  });

  it("matches the complete runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationOperation>();
  });

  it("matches the creation runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationCreateOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationCreateOperation>();
  });

  it("matches the update runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationUpdateOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationUpdateOperation>();
  });

  it("matches the movement runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationMoveOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationMoveOperation>();
  });

  it("matches the archive runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationArchiveOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationArchiveOperation>();
  });

  it("matches the restore runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationRestoreOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationRestoreOperation>();
  });

  it("matches the reordering runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationReorderOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationReorderOperation>();
  });

  it("matches the lifecycle runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationLifecycleOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationLifecycleOperation>();
  });

  it("matches the versioned runtime schema", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationVersionedOperationSchema>
    >().toEqualTypeOf<GrowthOrganizationVersionedOperation>();
  });

  it("combines creation and versioned operation types", () => {
    expectTypeOf<
      GrowthOrganizationCreateOperation |
      GrowthOrganizationVersionedOperation
    >().toEqualTypeOf<GrowthOrganizationOperation>();
  });

  it("keeps creation and versioned operations disjoint", () => {
    expectTypeOf<
      Extract<
        GrowthOrganizationCreateOperation,
        GrowthOrganizationVersionedOperation
      >
    >().toBeNever();
  });

  it("includes lifecycle operations in versioned operations", () => {
    expectTypeOf<GrowthOrganizationLifecycleOperation>()
      .toExtend<GrowthOrganizationVersionedOperation>();
  });

  it("excludes unsupported operations", () => {
    expectTypeOf<
      Extract<
        GrowthOrganizationOperation,
        | "organization.deleteDomain"
        | "organization.moveTag"
        | "organization.reorderTag"
        | "skill.create"
      >
    >().toBeNever();
  });

  it("narrows unknown values to supported operations", () => {
    const candidate: unknown =
      "organization.createDomain";

    if (isGrowthOrganizationOperation(candidate)) {
      expectTypeOf(candidate)
        .toEqualTypeOf<GrowthOrganizationOperation>();
    } else {
      throw new Error("Expected supported operation.");
    }
  });

  it("narrows creation operations", () => {
    const candidate: unknown =
      "organization.createTag";

    if (isGrowthOrganizationCreateOperation(candidate)) {
      expectTypeOf(candidate)
        .toEqualTypeOf<GrowthOrganizationCreateOperation>();
    } else {
      throw new Error("Expected creation operation.");
    }
  });

  it("narrows versioned operations", () => {
    const candidate: unknown =
      "organization.updateDomain";

    if (isGrowthOrganizationVersionedOperation(candidate)) {
      expectTypeOf(candidate)
        .toEqualTypeOf<GrowthOrganizationVersionedOperation>();
    } else {
      throw new Error("Expected versioned operation.");
    }
  });

  it("narrows lifecycle operations", () => {
    const candidate: unknown =
      "organization.archiveTag";

    if (isGrowthOrganizationLifecycleOperation(candidate)) {
      expectTypeOf(candidate)
        .toEqualTypeOf<GrowthOrganizationLifecycleOperation>();
    } else {
      throw new Error("Expected lifecycle operation.");
    }
  });
});
