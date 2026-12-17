import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_PERSONAL_OPERATION_TYPES,
  type GrowthPersonalOperationType,
} from "@/types/growth/personalOperations";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
} from "./personalMutations";

import {
  growthPersonalMutationResultSchema,
  growthPersonalCreationResultSchema,
  growthPersonalUpdateResultSchema,
  growthPersonalLifecycleResultSchema,
} from "./personalResults";

import {
  GROWTH_PERSONAL_RESULT_SCHEMAS,
  getGrowthPersonalResultSchema,
  findGrowthPersonalResultSchema,
  type GrowthPersonalResult,
  type GrowthPersonalResultFor,
} from "./personalResultRegistry";

/* =========================================================
   Shared result fixtures
========================================================= */

const initialVersion =
  GROWTH_INITIAL_ENTITY_VERSION;

const maximumVersion =
  GROWTH_VALIDATION_LIMITS.maximumVersion;

const validResult = {
  entityId: "personal-entity-1",
  version: initialVersion + 1,
  changed: true,
};

const creationResult = {
  ...validResult,
  version: initialVersion,
};

const resultCases = [
  {
    name: "base mutation",
    schema: growthPersonalMutationResultSchema,
    valid: validResult,
  },
  {
    name: "creation",
    schema: growthPersonalCreationResultSchema,
    valid: creationResult,
  },
  {
    name: "update",
    schema: growthPersonalUpdateResultSchema,
    valid: validResult,
  },
  {
    name: "lifecycle",
    schema: growthPersonalLifecycleResultSchema,
    valid: validResult,
  },
] as const;

/* =========================================================
   Shared structural result validation
========================================================= */

describe.each(resultCases)(
  "$name result contract",
  ({ schema, valid }) => {
    it("accepts a canonical result", () => {
      expect(schema.parse(valid))
        .toStrictEqual(valid);
    });

    it.each([
      "entityId",
      "version",
      "changed",
    ] as const)(
      "requires %s",
      (field) => {
        const candidate: Record<string, unknown> = {
          ...valid,
        };

        delete candidate[field];

        expect(
          schema.safeParse(candidate).success,
        ).toBe(false);
      },
    );

    it.each([
      null,
      undefined,
      true,
      false,
      1,
      "result",
      [],
      {},
    ])(
      "rejects an invalid result container: %j",
      (candidate) => {
        expect(
          schema.safeParse(candidate).success,
        ).toBe(false);
      },
    );

    it.each([
      "",
      " ",
      " entity-1",
      "entity-1 ",
      ".",
      "..",
      "entity/1",
      "__reserved__",
      "entity\n1",
      "entity\u00001",
      "x".repeat(
        GROWTH_VALIDATION_LIMITS.entityIdLength + 1,
      ),
      null,
      undefined,
      1,
      {},
      [],
    ])(
      "rejects an invalid entity identifier: %j",
      (entityId) => {
        expect(
          schema.safeParse({
            ...valid,
            entityId,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      0,
      -1,
      1.5,
      maximumVersion + 1,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NaN,
      "1",
      null,
      undefined,
      true,
      {},
      [],
    ])(
      "rejects an invalid version: %j",
      (version) => {
        expect(
          schema.safeParse({
            ...valid,
            version,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      0,
      1,
      "true",
      "false",
      null,
      undefined,
      {},
      [],
    ])(
      "rejects a non-boolean changed value: %j",
      (changed) => {
        expect(
          schema.safeParse({
            ...valid,
            changed,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      { userId: "user-1" },
      { operationId: "operation-1" },
      { operationType: "personal.createInterest" },
      { schemaVersion: 1 },
      { createdAt: "2026-12-17T12:00:00.000Z" },
      { updatedAt: "2026-12-17T12:00:00.000Z" },
      { archivedAt: "2026-12-17T12:00:00.000Z" },
      { entity: {} },
      { success: true },
      { unexpected: undefined },
    ])(
      "rejects unexpected result fields: %j",
      (fields) => {
        expect(
          schema.safeParse({
            ...valid,
            ...fields,
          }).success,
        ).toBe(false);
      },
    );

    it("accepts the maximum permitted identifier length", () => {
      const entityId = "x".repeat(
        GROWTH_VALIDATION_LIMITS.entityIdLength,
      );

      expect(
        schema.parse({
          ...valid,
          entityId,
        }),
      ).toStrictEqual({
        ...valid,
        entityId,
      });
    });

    it("does not mutate frozen result input", () => {
      const candidate = Object.freeze({
        ...valid,
      });

      expect(schema.parse(candidate))
        .toStrictEqual(candidate);
    });
  },
);

/* =========================================================
   Operation-specific semantic validation
========================================================= */

const semanticCases = [
  {
    version: initialVersion,
    changed: true,
    base: true,
    creation: true,
    update: false,
    lifecycle: false,
  },
  {
    version: initialVersion,
    changed: false,
    base: true,
    creation: false,
    update: true,
    lifecycle: false,
  },
  {
    version: initialVersion + 1,
    changed: true,
    base: true,
    creation: false,
    update: true,
    lifecycle: true,
  },
  {
    version: initialVersion + 1,
    changed: false,
    base: true,
    creation: false,
    update: true,
    lifecycle: false,
  },
  {
    version: 10,
    changed: true,
    base: true,
    creation: false,
    update: true,
    lifecycle: true,
  },
  {
    version: 10,
    changed: false,
    base: true,
    creation: false,
    update: true,
    lifecycle: false,
  },
  {
    version: maximumVersion,
    changed: true,
    base: true,
    creation: false,
    update: true,
    lifecycle: true,
  },
  {
    version: maximumVersion,
    changed: false,
    base: true,
    creation: false,
    update: true,
    lifecycle: false,
  },
  {
    version: 0,
    changed: true,
    base: false,
    creation: false,
    update: false,
    lifecycle: false,
  },
  {
    version: maximumVersion + 1,
    changed: false,
    base: false,
    creation: false,
    update: false,
    lifecycle: false,
  },
] as const;

describe("Personal result semantic contracts", () => {
  describe.each(semanticCases)(
    "version $version, changed $changed",
    (entry) => {
      const result = {
        entityId: validResult.entityId,
        version: entry.version,
        changed: entry.changed,
      };

      it("enforces the base result contract", () => {
        expect(
          growthPersonalMutationResultSchema
            .safeParse(result).success,
        ).toBe(entry.base);
      });

      it("enforces the creation result contract", () => {
        expect(
          growthPersonalCreationResultSchema
            .safeParse(result).success,
        ).toBe(entry.creation);
      });

      it("enforces the update result contract", () => {
        expect(
          growthPersonalUpdateResultSchema
            .safeParse(result).success,
        ).toBe(entry.update);
      });

      it("enforces the lifecycle result contract", () => {
        expect(
          growthPersonalLifecycleResultSchema
            .safeParse(result).success,
        ).toBe(entry.lifecycle);
      });
    },
  );
});

/* =========================================================
   Result registry completeness
========================================================= */

const operationCases = [
  {
    operation: "personal.createInterest",
    schema: growthPersonalCreationResultSchema,
    contract: "creation",
  },
  {
    operation: "personal.updateInterest",
    schema: growthPersonalUpdateResultSchema,
    contract: "update",
  },
  {
    operation: "personal.archiveInterest",
    schema: growthPersonalLifecycleResultSchema,
    contract: "lifecycle",
  },
  {
    operation: "personal.restoreInterest",
    schema: growthPersonalLifecycleResultSchema,
    contract: "lifecycle",
  },
  {
    operation: "personal.createDevelopmentArea",
    schema: growthPersonalCreationResultSchema,
    contract: "creation",
  },
  {
    operation: "personal.updateDevelopmentArea",
    schema: growthPersonalUpdateResultSchema,
    contract: "update",
  },
  {
    operation: "personal.archiveDevelopmentArea",
    schema: growthPersonalLifecycleResultSchema,
    contract: "lifecycle",
  },
  {
    operation: "personal.restoreDevelopmentArea",
    schema: growthPersonalLifecycleResultSchema,
    contract: "lifecycle",
  },
] as const;

describe("Personal result registry", () => {
  it("contains exactly the eight supported operations", () => {
    expect(
      Object.keys(GROWTH_PERSONAL_RESULT_SCHEMAS)
        .sort(),
    ).toEqual(
      [...GROWTH_PERSONAL_OPERATION_TYPES].sort(),
    );

    expect(
      Object.keys(GROWTH_PERSONAL_RESULT_SCHEMAS),
    ).toHaveLength(8);
  });

  it("matches the request registry", () => {
    expect(
      Object.keys(GROWTH_PERSONAL_RESULT_SCHEMAS)
        .sort(),
    ).toEqual(
      Object.keys(GROWTH_PERSONAL_REQUEST_SCHEMAS)
        .sort(),
    );
  });

  it("is frozen", () => {
    expect(
      Object.isFrozen(
        GROWTH_PERSONAL_RESULT_SCHEMAS,
      ),
    ).toBe(true);
  });

  it("provides complete compile-time operation coverage", () => {
    expectTypeOf<
      keyof typeof GROWTH_PERSONAL_RESULT_SCHEMAS
    >().toEqualTypeOf<
      GrowthPersonalOperationType
    >();
  });

  it("preserves the shared result structure", () => {
    expectTypeOf<
      GrowthPersonalResult
    >().toEqualTypeOf<
      z.output<typeof growthPersonalMutationResultSchema>
    >();
  });

  it("provides operation-specific result types", () => {
    expectTypeOf<
      GrowthPersonalResultFor<"personal.createInterest">
    >().toEqualTypeOf<
      z.output<typeof growthPersonalCreationResultSchema>
    >();

    expectTypeOf<
      GrowthPersonalResultFor<"personal.updateInterest">
    >().toEqualTypeOf<
      z.output<typeof growthPersonalUpdateResultSchema>
    >();

    expectTypeOf<
      GrowthPersonalResultFor<"personal.archiveInterest">
    >().toEqualTypeOf<
      z.output<typeof growthPersonalLifecycleResultSchema>
    >();
  });

  describe.each(operationCases)(
    "$operation result lookup",
    ({ operation, schema, contract }) => {
      it("registers the correct schema", () => {
        expect(
          GROWTH_PERSONAL_RESULT_SCHEMAS[operation],
        ).toBe(schema);
      });

      it("returns the correct typed schema", () => {
        expect(
          getGrowthPersonalResultSchema(operation),
        ).toBe(schema);
      });

      it("returns the correct dynamic schema", () => {
        expect(
          findGrowthPersonalResultSchema(operation),
        ).toBe(schema);
      });

      it.each(semanticCases)(
        "enforces version $version and changed $changed",
        (entry) => {
          const result = {
            entityId: validResult.entityId,
            version: entry.version,
            changed: entry.changed,
          };

          expect(
            getGrowthPersonalResultSchema(operation)
              .safeParse(result).success,
          ).toBe(entry[contract]);
        },
      );
    },
  );

  it.each([
    "",
    "personal",
    "personal.unknown",
    "personal.deleteInterest",
    "personal.deleteDevelopmentArea",
    "personal.createinterest",
    "personal.createInterest ",
    " personal.createInterest",
    "skill.createSkill",
    "learning.createItem",
    "practice.recordSession",
    "path.createPath",
    "organization.createDomain",
    "career.createDirection",
    "constructor",
    "__proto__",
    "prototype",
    "toString",
    "hasOwnProperty",
    null,
    undefined,
    true,
    false,
    1,
    {},
    [],
    ["personal.createInterest"],
    new String("personal.createInterest"),
  ])(
    "does not resolve unsupported operation %j",
    (operation) => {
      expect(
        findGrowthPersonalResultSchema(operation),
      ).toBeUndefined();
    },
  );
});
