import { describe, expect, it } from "vitest";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

import {
  GROWTH_PATH_RESULT_SCHEMAS,
  getGrowthPathResultSchema,
  findGrowthPathResultSchema,
} from "./pathResultRegistry";

import {
  growthPathMutationResultSchema,
  growthPathCreationResultSchema,
  growthPathStepMutationResultSchema,
  growthPathStepCreationResultSchema,
} from "./pathResults";

/* =========================================================
   Operation classifications
========================================================= */

const pathCreationOperations = [
  "path.createPath",
] as const;

const pathMutationOperations = [
  "path.updatePath",
  "path.setStatus",
  "path.archivePath",
  "path.restorePath",
] as const;

const stepCreationOperations = [
  "path.createStep",
] as const;

const stepMutationOperations = [
  "path.updateStep",
  "path.setStepStatus",
  "path.archiveStep",
  "path.restoreStep",
  "path.reorderStep",
  "path.setStepDependencies",
] as const;

const allOperations = [
  ...pathCreationOperations,
  ...pathMutationOperations,
  ...stepCreationOperations,
  ...stepMutationOperations,
] as const satisfies readonly GrowthPathOperationType[];

/* =========================================================
   Result fixtures
========================================================= */

const pathResult = {
  entityId: "path-123",
  version: 3,
  changed: true,
};

const pathCreationResult = {
  ...pathResult,
  version: 1,
};

const stepResult = {
  entityId: "step-123",
  version: 3,
  changed: true,
  pathId: "path-123",
  pathVersion: 5,
};

const stepCreationResult = {
  ...stepResult,
  version: 1,
};

/* =========================================================
   Registry completeness
========================================================= */

describe("Development path result registry completeness", () => {
  it("contains exactly twelve operations", () => {
    expect(
      Object.keys(GROWTH_PATH_RESULT_SCHEMAS),
    ).toHaveLength(12);
  });

  it("contains every expected operation", () => {
    expect(
      Object.keys(GROWTH_PATH_RESULT_SCHEMAS).sort(),
    ).toEqual([...allOperations].sort());
  });

  it("contains no duplicate operation classifications", () => {
    expect(
      new Set(allOperations).size,
    ).toBe(allOperations.length);
  });

  it("is frozen", () => {
    expect(
      Object.isFrozen(GROWTH_PATH_RESULT_SCHEMAS),
    ).toBe(true);
  });

  it.each(allOperations)(
    "resolves %s through both lookup functions",
    (operation) => {
      const expected =
        GROWTH_PATH_RESULT_SCHEMAS[operation];

      expect(
        getGrowthPathResultSchema(operation),
      ).toBe(expected);

      expect(
        findGrowthPathResultSchema(operation),
      ).toBe(expected);
    },
  );
});

/* =========================================================
   Exact schema selection
========================================================= */

describe("Development path result schema selection", () => {
  it.each(pathCreationOperations)(
    "%s uses the path creation schema",
    (operation) => {
      expect(
        getGrowthPathResultSchema(operation),
      ).toBe(growthPathCreationResultSchema);
    },
  );

  it.each(pathMutationOperations)(
    "%s uses the path mutation schema",
    (operation) => {
      expect(
        getGrowthPathResultSchema(operation),
      ).toBe(growthPathMutationResultSchema);
    },
  );

  it.each(stepCreationOperations)(
    "%s uses the step creation schema",
    (operation) => {
      expect(
        getGrowthPathResultSchema(operation),
      ).toBe(growthPathStepCreationResultSchema);
    },
  );

  it.each(stepMutationOperations)(
    "%s uses the step mutation schema",
    (operation) => {
      expect(
        getGrowthPathResultSchema(operation),
      ).toBe(growthPathStepMutationResultSchema);
    },
  );
});

/* =========================================================
   Path creation result enforcement
========================================================= */

describe.each(pathCreationOperations)(
  "%s result enforcement",
  (operation) => {
    const schema = getGrowthPathResultSchema(operation);

    it("accepts changed version-one creation", () => {
      expect(
        schema.parse(pathCreationResult),
      ).toEqual(pathCreationResult);
    });

    it("rejects later entity versions", () => {
      expect(
        schema.safeParse(pathResult).success,
      ).toBe(false);
    });

    it("rejects unchanged creation", () => {
      expect(
        schema.safeParse({
          ...pathCreationResult,
          changed: false,
        }).success,
      ).toBe(false);
    });

    it("rejects step creation results", () => {
      expect(
        schema.safeParse(stepCreationResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Existing path result enforcement
========================================================= */

describe.each(pathMutationOperations)(
  "%s result enforcement",
  (operation) => {
    const schema = getGrowthPathResultSchema(operation);

    it("accepts changed results", () => {
      expect(
        schema.parse(pathResult),
      ).toEqual(pathResult);
    });

    it("accepts unchanged results", () => {
      const result = {
        ...pathResult,
        changed: false,
      };

      expect(schema.parse(result)).toEqual(result);
    });

    it("accepts version-one results", () => {
      expect(
        schema.safeParse(pathCreationResult).success,
      ).toBe(true);
    });

    it("rejects step results", () => {
      expect(
        schema.safeParse(stepResult).success,
      ).toBe(false);
    });

    it("rejects unexpected metadata", () => {
      expect(
        schema.safeParse({
          ...pathResult,
          operationType: operation,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Step creation result enforcement
========================================================= */

describe.each(stepCreationOperations)(
  "%s result enforcement",
  (operation) => {
    const schema = getGrowthPathResultSchema(operation);

    it("accepts changed version-one step creation", () => {
      expect(
        schema.parse(stepCreationResult),
      ).toEqual(stepCreationResult);
    });

    it("rejects later step versions", () => {
      expect(
        schema.safeParse(stepResult).success,
      ).toBe(false);
    });

    it("rejects unchanged creation", () => {
      expect(
        schema.safeParse({
          ...stepCreationResult,
          changed: false,
        }).success,
      ).toBe(false);
    });

    it("rejects missing parent identifier", () => {
      expect(
        schema.safeParse({
          ...stepCreationResult,
          pathId: undefined,
        }).success,
      ).toBe(false);
    });

    it("rejects missing parent version", () => {
      expect(
        schema.safeParse({
          ...stepCreationResult,
          pathVersion: undefined,
        }).success,
      ).toBe(false);
    });

    it("rejects single-entity creation results", () => {
      expect(
        schema.safeParse(pathCreationResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Existing step result enforcement
========================================================= */

describe.each(stepMutationOperations)(
  "%s result enforcement",
  (operation) => {
    const schema = getGrowthPathResultSchema(operation);

    it("accepts changed step results", () => {
      expect(
        schema.parse(stepResult),
      ).toEqual(stepResult);
    });

    it("accepts unchanged step results", () => {
      const result = {
        ...stepResult,
        changed: false,
      };

      expect(schema.parse(result)).toEqual(result);
    });

    it("accepts version-one step results", () => {
      expect(
        schema.safeParse(stepCreationResult).success,
      ).toBe(true);
    });

    it("requires the parent identifier", () => {
      expect(
        schema.safeParse({
          ...stepResult,
          pathId: undefined,
        }).success,
      ).toBe(false);
    });

    it("requires the parent version", () => {
      expect(
        schema.safeParse({
          ...stepResult,
          pathVersion: undefined,
        }).success,
      ).toBe(false);
    });

    it("rejects invalid parent versions", () => {
      expect(
        schema.safeParse({
          ...stepResult,
          pathVersion: 0,
        }).success,
      ).toBe(false);
    });

    it("rejects single-entity results", () => {
      expect(
        schema.safeParse(pathResult).success,
      ).toBe(false);
    });

    it("rejects unexpected metadata", () => {
      expect(
        schema.safeParse({
          ...stepResult,
          operationType: operation,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Unsupported operation isolation
========================================================= */

describe("Development path registry isolation", () => {
  it.each([
    "learning.createItem",
    "learning.updateUnit",
    "practice.recordSession",
    "practice.startTimer",
    "skill.createSkill",
    "organization.createDomain",
    "path.deletePath",
    "path.deleteStep",
    "path.unknown",
    "path",
    "path.createPath ",
    "Path.createPath",
    "PATH.CREATEPATH",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "hasOwnProperty",
    "",
    null,
    undefined,
    0,
    123,
    true,
    false,
  ])(
    "rejects unsupported operation %s",
    (operation) => {
      expect(
        findGrowthPathResultSchema(operation),
      ).toBeUndefined();
    },
  );

  it("rejects arrays containing valid operations", () => {
    expect(
      findGrowthPathResultSchema(["path.createPath"]),
    ).toBeUndefined();
  });

  it("rejects objects containing valid operations", () => {
    expect(
      findGrowthPathResultSchema({
        operationType: "path.createPath",
      }),
    ).toBeUndefined();
  });

  it("rejects boxed operation strings", () => {
    expect(
      findGrowthPathResultSchema(
        Object("path.createPath"),
      ),
    ).toBeUndefined();
  });
});
