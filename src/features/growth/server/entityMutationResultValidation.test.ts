import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { z } from "zod";

vi.mock("server-only", () => ({}));

import {
  validateGrowthEntityMutationResult,
} from "./entityMutationResultValidation";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import {
  growthPathMutationResultSchema,
  growthPathCreationResultSchema,
  growthPathStepMutationResultSchema,
  growthPathStepCreationResultSchema,
} from "@/lib/validation/growth/pathResults";

import {
  GROWTH_PATH_RESULT_SCHEMAS,
} from "@/lib/validation/growth/pathResultRegistry";

/* =========================================================
   Test fixtures
========================================================= */

const entityResult = {
  entityId: "entity-123",
  version: 3,
  changed: true,
};

const pathResult = {
  entityId: "path-123",
  version: 4,
  changed: true,
};

const stepResult = {
  entityId: "step-123",
  version: 3,
  changed: true,
  pathId: "path-123",
  pathVersion: 7,
};

const entityCreationResult = {
  ...entityResult,
  version: 1,
};

const pathCreationResult = {
  ...pathResult,
  version: 1,
};

const stepCreationResult = {
  ...stepResult,
  version: 1,
};

/* =========================================================
   Valid single-entity results
========================================================= */

describe("Single-entity mutation result validation", () => {
  it.each([
    entityResult,
    entityCreationResult,
    {
      ...entityResult,
      changed: false,
    },
    {
      ...entityCreationResult,
      changed: false,
    },
  ])("preserves valid entity result %j", (result) => {
    expect(
      validateGrowthEntityMutationResult(
        result,
        growthEntityMutationResultSchema,
        growthEntityMutationResultSchema,
      ),
    ).toEqual(result);
  });

  it("does not mutate the supplied result", () => {
    const result = Object.freeze({
      ...entityResult,
    });

    expect(
      validateGrowthEntityMutationResult(
        result,
        growthEntityMutationResultSchema,
        growthEntityMutationResultSchema,
      ),
    ).toEqual(entityResult);

    expect(result).toEqual(entityResult);
  });
});

/* =========================================================
   Valid development path results
========================================================= */

describe("Development path mutation result validation", () => {
  it("preserves a path mutation result", () => {
    expect(
      validateGrowthEntityMutationResult(
        pathResult,
        growthPathMutationResultSchema,
        growthPathMutationResultSchema,
      ),
    ).toEqual(pathResult);
  });

  it("preserves a path creation result", () => {
    expect(
      validateGrowthEntityMutationResult(
        pathCreationResult,
        growthPathCreationResultSchema,
        growthPathCreationResultSchema,
      ),
    ).toEqual(pathCreationResult);
  });

  it("preserves all step mutation metadata", () => {
    expect(
      validateGrowthEntityMutationResult(
        stepResult,
        growthPathStepMutationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toEqual(stepResult);
  });

  it("preserves all step creation metadata", () => {
    expect(
      validateGrowthEntityMutationResult(
        stepCreationResult,
        growthPathStepCreationResultSchema,
        growthPathStepCreationResultSchema,
      ),
    ).toEqual(stepCreationResult);
  });

  it("preserves unchanged step results", () => {
    const result = {
      ...stepResult,
      changed: false,
    };

    expect(
      validateGrowthEntityMutationResult(
        result,
        growthPathStepMutationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toEqual(result);
  });

  it("does not mutate frozen step results", () => {
    const result = Object.freeze({
      ...stepResult,
    });

    expect(
      validateGrowthEntityMutationResult(
        result,
        growthPathStepMutationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toEqual(stepResult);

    expect(result).toEqual(stepResult);
  });
});

/* =========================================================
   Complete path registry compatibility
========================================================= */

describe("Registered path result compatibility", () => {
  it.each(
    Object.entries(GROWTH_PATH_RESULT_SCHEMAS),
  )(
    "validates the registered result for %s",
    (operationType, schema) => {
      const result =
        operationType === "path.createPath"
          ? pathCreationResult
          : operationType === "path.createStep"
            ? stepCreationResult
            : operationType.includes("Step")
              ? stepResult
              : pathResult;

      expect(
        validateGrowthEntityMutationResult(
          result,
          schema,
          schema,
        ),
      ).toEqual(result);
    },
  );
});

/* =========================================================
   Authoritative schema rejection
========================================================= */

describe("Authoritative result schema rejection", () => {
  it.each([
    undefined,
    null,
    true,
    false,
    123,
    "result",
    [],
    {},
    {
      ...entityResult,
      entityId: "",
    },
    {
      ...entityResult,
      version: 0,
    },
    {
      ...entityResult,
      version: -1,
    },
    {
      ...entityResult,
      version: 1.5,
    },
    {
      ...entityResult,
      version: NaN,
    },
    {
      ...entityResult,
      version: Infinity,
    },
    {
      ...entityResult,
      version: "3",
    },
    {
      ...entityResult,
      changed: "true",
    },
    {
      ...entityResult,
      unexpected: true,
    },
    stepResult,
  ])("rejects malformed entity result %j", (result) => {
    expect(() =>
      validateGrowthEntityMutationResult(
        result,
        growthEntityMutationResultSchema,
        growthEntityMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
        message: "Invalid Growth mutation result.",
      }),
    );
  });

  it.each([
    entityResult,
    {
      ...stepResult,
      pathId: "",
    },
    {
      ...stepResult,
      pathVersion: 0,
    },
    {
      ...stepResult,
      pathVersion: -1,
    },
    {
      ...stepResult,
      pathVersion: 1.5,
    },
    {
      ...stepResult,
      pathVersion: "7",
    },
    {
      ...stepResult,
      pathVersion: NaN,
    },
    {
      ...stepResult,
      pathVersion: Infinity,
    },
    {
      ...stepResult,
      unexpected: true,
    },
  ])("rejects malformed step result %j", (result) => {
    expect(() =>
      validateGrowthEntityMutationResult(
        result,
        growthPathStepMutationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it.each([
    "entityId",
    "version",
    "changed",
    "pathId",
    "pathVersion",
  ] as const)(
    "rejects a step result missing %s",
    (field) => {
      const result: Record<string, unknown> = {
        ...stepResult,
      };

      delete result[field];

      expect(() =>
        validateGrowthEntityMutationResult(
          result,
          growthPathStepMutationResultSchema,
          growthPathStepMutationResultSchema,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );
});

/* =========================================================
   Creation invariant enforcement
========================================================= */

describe("Creation result invariant enforcement", () => {
  it.each([
    pathResult,
    {
      ...pathCreationResult,
      changed: false,
    },
  ])("rejects invalid path creation %j", (result) => {
    expect(() =>
      validateGrowthEntityMutationResult(
        result,
        growthPathCreationResultSchema,
        growthPathMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it.each([
    stepResult,
    {
      ...stepCreationResult,
      changed: false,
    },
  ])("rejects invalid step creation %j", (result) => {
    expect(() =>
      validateGrowthEntityMutationResult(
        result,
        growthPathStepCreationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});

/* =========================================================
   Execution contract enforcement
========================================================= */

describe("Typed execution contract enforcement", () => {
  it("rejects an entity result under a step execution contract", () => {
    expect(() =>
      validateGrowthEntityMutationResult(
        entityResult,
        growthEntityMutationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
        message:
          "Growth mutation result does not match its execution contract.",
      }),
    );
  });

  it("rejects a step result under an entity execution contract", () => {
    expect(() =>
      validateGrowthEntityMutationResult(
        stepResult,
        growthPathStepMutationResultSchema,
        growthEntityMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("does not allow a permissive execution schema to bypass creation invariants", () => {
    expect(() =>
      validateGrowthEntityMutationResult(
        stepResult,
        growthPathStepCreationResultSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("does not allow a permissive authoritative schema to bypass execution invariants", () => {
    expect(() =>
      validateGrowthEntityMutationResult(
        stepResult,
        growthPathStepMutationResultSchema,
        growthPathStepCreationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});

/* =========================================================
   Authoritative data preservation
========================================================= */

describe("Authoritative result data preservation", () => {
  it("rejects silent field removal", () => {
    const strippingSchema = z.object(
      growthEntityMutationResultSchema.shape,
    );

    expect(() =>
      validateGrowthEntityMutationResult(
        stepResult,
        strippingSchema,
        growthPathStepMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
        message:
          "Authoritative Growth result validation changed result data.",
      }),
    );
  });

  it("rejects transformed versions", () => {
    const schema =
      growthEntityMutationResultSchema.transform(
        (result) => ({
          ...result,
          version: result.version + 1,
        }),
      );

    expect(() =>
      validateGrowthEntityMutationResult(
        entityResult,
        schema,
        growthEntityMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects introduced default fields", () => {
    const schema =
      growthEntityMutationResultSchema.extend({
        extra: z.string().default("default"),
      });

    expect(() =>
      validateGrowthEntityMutationResult(
        entityResult,
        schema,
        growthEntityMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects transformed parent versions", () => {
    const schema =
      growthPathStepMutationResultSchema.transform(
        (result) => ({
          ...result,
          pathVersion: result.pathVersion + 1,
        }),
      );

    expect(() =>
      validateGrowthEntityMutationResult(
        stepResult,
        schema,
        growthPathStepMutationResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});

/* =========================================================
   Execution schema data preservation
========================================================= */

describe("Execution result data preservation", () => {
  it("rejects silently stripped parent metadata", () => {
    const strippingSchema = z.object(
      growthEntityMutationResultSchema.shape,
    );

    expect(() =>
      validateGrowthEntityMutationResult(
        stepResult,
        growthPathStepMutationResultSchema,
        strippingSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
        message:
          "Growth result validation contracts disagree.",
      }),
    );
  });

  it.each([
    "entityId",
    "version",
    "changed",
    "pathId",
    "pathVersion",
  ] as const)(
    "rejects execution transformations of %s",
    (field) => {
      const schema =
        growthPathStepMutationResultSchema.transform(
          (result) => ({
            ...result,
            [field]:
              typeof result[field] === "number"
                ? result[field] + 1
                : typeof result[field] === "boolean"
                  ? !result[field]
                  : `${result[field]}-different`,
          }),
        );

      expect(() =>
        validateGrowthEntityMutationResult(
          stepResult,
          growthPathStepMutationResultSchema,
          schema,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
          message:
            "Growth result validation contracts disagree.",
        }),
      );
    },
  );

  it("rejects introduced execution defaults", () => {
    const schema =
      growthEntityMutationResultSchema.extend({
        extra: z.string().default("default"),
      });

    expect(() =>
      validateGrowthEntityMutationResult(
        entityResult,
        growthEntityMutationResultSchema,
        schema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("accepts equivalent results with different property ordering", () => {
    const schema =
      growthPathStepMutationResultSchema.transform(
        (result) => ({
          pathVersion: result.pathVersion,
          pathId: result.pathId,
          changed: result.changed,
          version: result.version,
          entityId: result.entityId,
        }),
      );

    expect(
      validateGrowthEntityMutationResult(
        stepResult,
        growthPathStepMutationResultSchema,
        schema,
      ),
    ).toEqual(stepResult);
  });

  it("accepts equivalent independently constructed schemas", () => {
    const schema = z.strictObject({
      ...growthEntityMutationResultSchema.shape,
    });

    expect(
      validateGrowthEntityMutationResult(
        entityResult,
        growthEntityMutationResultSchema,
        schema,
      ),
    ).toEqual(entityResult);
  });
});
