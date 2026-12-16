import { describe, expect, it } from "vitest";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

import {
  findGrowthMutationResultSchema,
} from "./mutationResultRegistry";

import {
  GROWTH_PATH_RESULT_SCHEMAS,
  getGrowthPathResultSchema,
} from "./pathResultRegistry";

import {
  growthEntityMutationResultSchema,
} from "./operations";

import {
  findGrowthOrganizationResultSchema,
} from "./organizationDispatch";

/* =========================================================
   Test fixtures
========================================================= */

const entityResult = {
  entityId: "entity-123",
  version: 3,
  changed: true,
};

const creationResult = {
  ...entityResult,
  version: 1,
};

const stepResult = {
  ...entityResult,
  pathId: "path-123",
  pathVersion: 5,
};

const stepCreationResult = {
  ...stepResult,
  version: 1,
};

const pathOperations = Object.keys(
  GROWTH_PATH_RESULT_SCHEMAS,
) as GrowthPathOperationType[];

const existingCreationOperations = [
  "skill.createSkill",
  "skill.recordAssessment",
  "learning.createItem",
  "learning.createUnit",
  "practice.recordSession",
  "practice.startTimer",
  "practice.finishTimer",
] as const satisfies readonly GrowthOperationType[];

const existingMutationOperations = [
  "learning.updateItem",
  "learning.archiveItem",
  "learning.restoreItem",
  "learning.setProgress",
  "learning.setProgressMode",
  "learning.setStatus",
  "learning.updateUnit",
  "learning.archiveUnit",
  "learning.restoreUnit",
  "practice.correctSession",
  "practice.voidSession",
  "practice.restoreSession",
  "practice.pauseTimer",
  "practice.resumeTimer",
  "practice.discardTimer",
] as const satisfies readonly GrowthOperationType[];

const organizationOperations = [
  "organization.createDomain",
  "organization.createCategory",
  "organization.createSubcategory",
  "organization.createTag",
  "organization.updateDomain",
  "organization.updateCategory",
  "organization.updateSubcategory",
  "organization.updateTag",
] as const satisfies readonly GrowthOperationType[];

/* =========================================================
   Development path registry integration
========================================================= */

describe("Shared Growth path result registry", () => {
  it.each(pathOperations)(
    "resolves the exact dedicated schema for %s",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBe(getGrowthPathResultSchema(operation));
    },
  );

  it("resolves all twelve development path operations", () => {
    expect(pathOperations).toHaveLength(12);

    for (const operation of pathOperations) {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBeDefined();
    }
  });

  it("preserves path creation invariants", () => {
    const schema = findGrowthMutationResultSchema(
      "path.createPath",
    )!;

    expect(schema.parse(creationResult)).toEqual(
      creationResult,
    );

    expect(
      schema.safeParse(entityResult).success,
    ).toBe(false);

    expect(
      schema.safeParse({
        ...creationResult,
        changed: false,
      }).success,
    ).toBe(false);
  });

  it("preserves step creation invariants", () => {
    const schema = findGrowthMutationResultSchema(
      "path.createStep",
    )!;

    expect(schema.parse(stepCreationResult)).toEqual(
      stepCreationResult,
    );

    expect(
      schema.safeParse(stepResult).success,
    ).toBe(false);

    expect(
      schema.safeParse(creationResult).success,
    ).toBe(false);
  });

  it("preserves authoritative parent metadata", () => {
    const schema = findGrowthMutationResultSchema(
      "path.updateStep",
    )!;

    expect(schema.parse(stepResult)).toEqual(stepResult);
  });

  it("requires parent metadata for step mutations", () => {
    const schema = findGrowthMutationResultSchema(
      "path.updateStep",
    )!;

    expect(
      schema.safeParse(entityResult).success,
    ).toBe(false);
  });

  it("rejects step metadata for path mutations", () => {
    const schema = findGrowthMutationResultSchema(
      "path.updatePath",
    )!;

    expect(
      schema.safeParse(stepResult).success,
    ).toBe(false);
  });
});

/* =========================================================
   Existing creation result compatibility
========================================================= */

describe.each(existingCreationOperations)(
  "Shared registry creation compatibility: %s",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    it("resolves an existing result schema", () => {
      expect(schema).toBeDefined();
    });

    it("accepts changed version-one results", () => {
      expect(schema.parse(creationResult)).toEqual(
        creationResult,
      );
    });

    it("rejects later creation versions", () => {
      expect(
        schema.safeParse(entityResult).success,
      ).toBe(false);
    });

    it("rejects unchanged creation", () => {
      expect(
        schema.safeParse({
          ...creationResult,
          changed: false,
        }).success,
      ).toBe(false);
    });

    it("rejects development path step metadata", () => {
      expect(
        schema.safeParse(stepCreationResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Existing mutation result compatibility
========================================================= */

describe.each(existingMutationOperations)(
  "Shared registry mutation compatibility: %s",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    it("preserves the original single-entity schema", () => {
      expect(schema).toBe(
        growthEntityMutationResultSchema,
      );
    });

    it("accepts changed entity results", () => {
      expect(schema.parse(entityResult)).toEqual(
        entityResult,
      );
    });

    it("accepts unchanged entity results", () => {
      const result = {
        ...entityResult,
        changed: false,
      };

      expect(schema.parse(result)).toEqual(result);
    });

    it("rejects development path step metadata", () => {
      expect(
        schema.safeParse(stepResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Organization registry compatibility
========================================================= */

describe("Shared registry organization compatibility", () => {
  it.each(organizationOperations)(
    "preserves organization delegation for %s",
    (operation) => {
      const expected =
        findGrowthOrganizationResultSchema(operation);

      expect(expected).toBeDefined();

      expect(
        findGrowthMutationResultSchema(operation),
      ).toBe(expected);
    },
  );
});

/* =========================================================
   Unsupported operation isolation
========================================================= */

describe("Shared registry unsupported operation isolation", () => {
  it.each([
    "path.deletePath",
    "path.deleteStep",
    "path.unknown",
    "skill.unknown",
    "learning.unknown",
    "practice.unknown",
    "organization.unknown",
    "unknown.operation",
    "path.createPath ",
    "Path.createPath",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "hasOwnProperty",
    "",
    null,
    undefined,
    123,
    true,
    false,
    [],
    {},
  ])(
    "does not resolve unsupported operation %s",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(
          operation as GrowthOperationType,
        ),
      ).toBeUndefined();
    },
  );
});
