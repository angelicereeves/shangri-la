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

import {
  GROWTH_CAREER_OPERATION_TYPES,
} from "@/types/growth/careerOperations";

import {
  getGrowthCareerResultSchema,
} from "@/lib/validation/growth/careerResultRegistry";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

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

/* =========================================================
   Career execution result fixtures
========================================================= */

const careerCreationOperations = [
  "career.createDirection",
  "career.createRole",
  "career.createHistory",
] as const;

const careerUpdateOperations = [
  "career.updateDirection",
  "career.changeDirectionStatus",
  "career.updateRole",
  "career.correctHistory",
] as const;

const careerLifecycleOperations = [
  "career.archiveDirection",
  "career.restoreDirection",
  "career.archiveRole",
  "career.restoreRole",
  "career.voidHistory",
  "career.restoreHistory",
] as const;

const careerEntityResult = {
  entityId: "career-entity-123",
  version: 3,
  changed: true,
};

const careerCreationResult = {
  ...careerEntityResult,
  version: 1,
};

const careerUnchangedResult = {
  ...careerEntityResult,
  changed: false,
};

const careerUnchangedInitialResult = {
  ...careerCreationResult,
  changed: false,
};

const careerIntegrityError = {
  code: "INTEGRITY_ERROR",
};

const invalidAuthoritativeResult = {
  ...careerIntegrityError,
  message: "Invalid Growth mutation result.",
};

const invalidExecutionResult = {
  ...careerIntegrityError,
  message:
    "Growth mutation result does not match its execution contract.",
};

const authoritativeTransformationError = {
  ...careerIntegrityError,
  message:
    "Authoritative Growth result validation changed result data.",
};

const executionDisagreementError = {
  ...careerIntegrityError,
  message:
    "Growth result validation contracts disagree.",
};

/* =========================================================
   Complete Career operation compatibility
========================================================= */

describe("Career mutation result execution compatibility", () => {
  it("covers every supported Career operation exactly once", () => {
    const operations = [
      ...careerCreationOperations,
      ...careerUpdateOperations,
      ...careerLifecycleOperations,
    ];

    expect(operations).toHaveLength(13);

    expect(
      new Set(operations).size,
    ).toBe(13);

    expect(
      [...operations].sort(),
    ).toEqual(
      [...GROWTH_CAREER_OPERATION_TYPES].sort(),
    );
  });

  it.each(GROWTH_CAREER_OPERATION_TYPES)(
    "validates the authoritative result for %s",
    (operation) => {
      const authoritative =
        findGrowthMutationResultSchema(operation)!;

      const execution =
        getGrowthCareerResultSchema(operation);

      const result =
        operation.startsWith("career.create")
          ? careerCreationResult
          : careerEntityResult;

      expect(authoritative).toBe(execution);

      expect(
        validateGrowthEntityMutationResult(
          result,
          authoritative,
          execution,
        ),
      ).toStrictEqual(result);
    },
  );
});

/* =========================================================
   Career creation invariant enforcement
========================================================= */

describe.each(careerCreationOperations)(
  "%s execution creation invariants",
  (operation) => {
    const authoritative =
      findGrowthMutationResultSchema(operation)!;

    const execution =
      getGrowthCareerResultSchema(operation);

    it("accepts a changed initial-version result", () => {
      expect(
        validateGrowthEntityMutationResult(
          careerCreationResult,
          authoritative,
          execution,
        ),
      ).toStrictEqual(careerCreationResult);
    });

    it.each([
      careerEntityResult,
      careerUnchangedResult,
      careerUnchangedInitialResult,
      {
        ...careerCreationResult,
        version: 2,
      },
    ])(
      "rejects invalid creation result %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it.each([
      careerEntityResult,
      careerUnchangedResult,
      careerUnchangedInitialResult,
    ])(
      "prevents permissive execution bypass for %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            growthEntityMutationResultSchema,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it.each([
      careerEntityResult,
      careerUnchangedResult,
      careerUnchangedInitialResult,
    ])(
      "enforces creation execution constraints for %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            growthEntityMutationResultSchema,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidExecutionResult,
          ),
        );
      },
    );
  },
);

/* =========================================================
   Career update invariant enforcement
========================================================= */

describe.each(careerUpdateOperations)(
  "%s execution update invariants",
  (operation) => {
    const authoritative =
      findGrowthMutationResultSchema(operation)!;

    const execution =
      getGrowthCareerResultSchema(operation);

    it.each([
      careerEntityResult,
      careerUnchangedResult,
      careerUnchangedInitialResult,
      {
        ...careerEntityResult,
        version: 2,
      },
    ])(
      "preserves valid update result %j",
      (result) => {
        expect(
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            execution,
          ),
        ).toStrictEqual(result);
      },
    );

    it("rejects changed initial-version updates", () => {
      expect(() =>
        validateGrowthEntityMutationResult(
          careerCreationResult,
          authoritative,
          execution,
        ),
      ).toThrow(
        expect.objectContaining(
          invalidAuthoritativeResult,
        ),
      );
    });

    it("prevents permissive execution bypass", () => {
      expect(() =>
        validateGrowthEntityMutationResult(
          careerCreationResult,
          authoritative,
          growthEntityMutationResultSchema,
        ),
      ).toThrow(
        expect.objectContaining(
          invalidAuthoritativeResult,
        ),
      );
    });

    it("enforces stricter execution constraints", () => {
      expect(() =>
        validateGrowthEntityMutationResult(
          careerCreationResult,
          growthEntityMutationResultSchema,
          execution,
        ),
      ).toThrow(
        expect.objectContaining(
          invalidExecutionResult,
        ),
      );
    });
  },
);

/* =========================================================
   Career lifecycle invariant enforcement
========================================================= */

describe.each(careerLifecycleOperations)(
  "%s execution lifecycle invariants",
  (operation) => {
    const authoritative =
      findGrowthMutationResultSchema(operation)!;

    const execution =
      getGrowthCareerResultSchema(operation);

    it.each([
      careerEntityResult,
      {
        ...careerEntityResult,
        version: 2,
      },
    ])(
      "preserves valid lifecycle result %j",
      (result) => {
        expect(
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            execution,
          ),
        ).toStrictEqual(result);
      },
    );

    it.each([
      careerCreationResult,
      careerUnchangedInitialResult,
      careerUnchangedResult,
    ])(
      "rejects invalid lifecycle result %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it.each([
      careerCreationResult,
      careerUnchangedInitialResult,
      careerUnchangedResult,
    ])(
      "prevents permissive execution bypass for %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            growthEntityMutationResultSchema,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it.each([
      careerCreationResult,
      careerUnchangedInitialResult,
      careerUnchangedResult,
    ])(
      "enforces stricter execution constraints for %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            growthEntityMutationResultSchema,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidExecutionResult,
          ),
        );
      },
    );
  },
);

/* =========================================================
   Career execution result structure isolation
========================================================= */

describe.each(GROWTH_CAREER_OPERATION_TYPES)(
  "%s execution result boundaries",
  (operation) => {
    const authoritative =
      findGrowthMutationResultSchema(operation)!;

    const execution =
      getGrowthCareerResultSchema(operation);

    const validResult =
      operation.startsWith("career.create")
        ? careerCreationResult
        : careerEntityResult;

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
        ...validResult,
        entityId: "",
      },
      {
        ...validResult,
        version: 0,
      },
      {
        ...validResult,
        version: -1,
      },
      {
        ...validResult,
        version: 1.5,
      },
      {
        ...validResult,
        version: NaN,
      },
      {
        ...validResult,
        version: Infinity,
      },
      {
        ...validResult,
        version: "3",
      },
      {
        ...validResult,
        changed: "true",
      },
    ])(
      "rejects malformed result %j",
      (result) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            result,
            authoritative,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it.each([
      { userId: "user-123" },
      { operationId: "operation-123" },
      { operationType: operation },
      { schemaVersion: 1 },
      { expectedVersion: 2 },
      { pathId: "path-123" },
      { pathVersion: 3 },
      { pathId: "path-123", pathVersion: 3 },
      { revisionId: "revision-123" },
      { currentRevisionId: "revision-123" },
      { previousRevisionId: "revision-122" },
      { revisionNumber: 3 },
      { snapshot: {} },
      { action: "corrected" },
      { recordedAt: "2026-12-17T12:00:00.000Z" },
      { reason: "Historical correction" },
      { status: "recorded" },
      { archivedAt: "2026-12-17T12:00:00.000Z" },
      { entity: {} },
      { receipt: {} },
      { unexpected: undefined },
    ])(
      "rejects unrelated result metadata %j",
      (fields) => {
        expect(() =>
          validateGrowthEntityMutationResult(
            {
              ...validResult,
              ...fields,
            },
            authoritative,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it.each([
      "entityId",
      "version",
      "changed",
    ] as const)(
      "rejects missing result field %s",
      (field) => {
        const candidate: Record<string, unknown> = {
          ...validResult,
        };

        delete candidate[field];

        expect(() =>
          validateGrowthEntityMutationResult(
            candidate,
            authoritative,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            invalidAuthoritativeResult,
          ),
        );
      },
    );

    it("preserves frozen result inputs", () => {
      const candidate = Object.freeze({
        ...validResult,
      });

      expect(
        validateGrowthEntityMutationResult(
          candidate,
          authoritative,
          execution,
        ),
      ).toStrictEqual(validResult);

      expect(candidate).toStrictEqual(
        validResult,
      );
    });
  },
);

/* =========================================================
   Career result transformation protection
========================================================= */

describe.each(GROWTH_CAREER_OPERATION_TYPES)(
  "%s result data preservation",
  (operation) => {
    const authoritative =
      findGrowthMutationResultSchema(operation)!;

    const execution =
      getGrowthCareerResultSchema(operation);

    const validResult =
      operation.startsWith("career.create")
        ? careerCreationResult
        : careerEntityResult;

    const transformations = [
      {
        field: "entityId",
        transform: (result: typeof careerEntityResult) => ({
          ...result,
          entityId: `${result.entityId}-different`,
        }),
      },
      {
        field: "version",
        transform: (result: typeof careerEntityResult) => ({
          ...result,
          version: result.version + 1,
        }),
      },
      {
        field: "changed",
        transform: (result: typeof careerEntityResult) => ({
          ...result,
          changed: !result.changed,
        }),
      },
    ];

    it.each(transformations)(
      "rejects authoritative transformation of $field",
      ({ transform }) => {
        const transformedSchema =
          execution.transform(transform);

        expect(() =>
          validateGrowthEntityMutationResult(
            validResult,
            transformedSchema,
            execution,
          ),
        ).toThrow(
          expect.objectContaining(
            authoritativeTransformationError,
          ),
        );
      },
    );

    it.each(transformations)(
      "rejects execution transformation of $field",
      ({ transform }) => {
        const transformedSchema =
          execution.transform(transform);

        expect(() =>
          validateGrowthEntityMutationResult(
            validResult,
            authoritative,
            transformedSchema,
          ),
        ).toThrow(
          expect.objectContaining(
            executionDisagreementError,
          ),
        );
      },
    );

    it("rejects authoritative introduction of metadata", () => {
      const transformedSchema =
        execution.transform((result) => ({
          ...result,
          revisionNumber: 1,
        }));

      expect(() =>
        validateGrowthEntityMutationResult(
          validResult,
          transformedSchema,
          execution,
        ),
      ).toThrow(
        expect.objectContaining(
          authoritativeTransformationError,
        ),
      );
    });

    it("rejects execution introduction of metadata", () => {
      const transformedSchema =
        execution.transform((result) => ({
          ...result,
          revisionNumber: 1,
        }));

      expect(() =>
        validateGrowthEntityMutationResult(
          validResult,
          authoritative,
          transformedSchema,
        ),
      ).toThrow(
        expect.objectContaining(
          executionDisagreementError,
        ),
      );
    });

    it("rejects authoritative silent field removal", () => {
      const strippingSchema = z.object(
        growthEntityMutationResultSchema.shape,
      );

      const candidate = {
        ...validResult,
        revisionNumber: 1,
      };

      expect(() =>
        validateGrowthEntityMutationResult(
          candidate,
          strippingSchema,
          execution,
        ),
      ).toThrow(
        expect.objectContaining(
          authoritativeTransformationError,
        ),
      );
    });

    it("rejects introduced execution defaults", () => {
      const defaultingSchema =
        growthEntityMutationResultSchema.extend({
          revisionId: z.string().default(
            "revision-default",
          ),
        });

      expect(() =>
        validateGrowthEntityMutationResult(
          validResult,
          authoritative,
          defaultingSchema,
        ),
      ).toThrow(
        expect.objectContaining(
          executionDisagreementError,
        ),
      );
    });

    it("accepts equivalent result property ordering", () => {
      const reorderedSchema =
        execution.transform((result) => ({
          changed: result.changed,
          version: result.version,
          entityId: result.entityId,
        }));

      expect(
        validateGrowthEntityMutationResult(
          validResult,
          authoritative,
          reorderedSchema,
        ),
      ).toStrictEqual(validResult);
    });

    it("accepts an equivalent independent execution schema", () => {
      const independentSchema = z.strictObject({
        ...growthEntityMutationResultSchema.shape,
      });

      expect(
        validateGrowthEntityMutationResult(
          validResult,
          authoritative,
          independentSchema,
        ),
      ).toStrictEqual(validResult);
    });

    it("rejects an incompatible path step execution schema", () => {
      expect(() =>
        validateGrowthEntityMutationResult(
          validResult,
          authoritative,
          growthPathStepMutationResultSchema,
        ),
      ).toThrow(
        expect.objectContaining(
          invalidExecutionResult,
        ),
      );
    });
  },
);
