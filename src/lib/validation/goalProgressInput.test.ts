import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import type {
  GoalProgressExpectation,
  GoalProgressRecordExpectation,
  GoalProgressOperation,
  CreateGoalProgressInput,
  CorrectGoalProgressInput,
  VoidGoalProgressInput,
  RestoreGoalProgressInput,
} from "@/types/goalProgress";

import {
  goalProgressExpectationSchema,
  goalProgressRecordExpectationSchema,
  createGoalProgressInputSchema,
  correctGoalProgressInputSchema,
  voidGoalProgressInputSchema,
  restoreGoalProgressInputSchema,
} from "./goalProgressInput";

/* =========================================================
   Fixtures
   ========================================================= */

const expectation: GoalProgressExpectation = {
  measurementRevision: 1,

  historyVersion: 1,
};

const recordExpectation: GoalProgressRecordExpectation = {
  ...expectation,

  recordVersion: 1,
};

const createInput: CreateGoalProgressInput = {
  goalId: "goal-1",

  operationId: "operation-1",

  operation: {
    type: "set_value",
    value: 100,
  },

  effectiveDateKey: "2026-12-07",

  expectation,
};

const correctInput: CorrectGoalProgressInput = {
  goalId: "goal-1",

  recordId: "record-1",

  operationId: "operation-2",

  expectation: recordExpectation,

  correctedOperation: {
    type: "set_value",
    value: 200,
  },
};

const voidInput: VoidGoalProgressInput = {
  goalId: "goal-1",

  recordId: "record-1",

  operationId: "operation-3",

  expectation: recordExpectation,
};

const restoreInput: RestoreGoalProgressInput = {
  goalId: "goal-1",

  recordId: "record-1",

  operationId: "operation-4",

  expectation: recordExpectation,
};

const operations: GoalProgressOperation[] = [
  {
    type: "set_value",
    value: 100,
  },
  {
    type: "add_contribution",
    amount: 100,
  },
  {
    type: "subtract_contribution",
    amount: 50,
  },
  {
    type: "set_percentage",
    percentage: 5000,
  },
  {
    type: "record_assessment",
    assessment: 3,
  },
  {
    type: "record_observation",
    value: 100,
    assessmentSlotKey: "2026-12-07",
  },
];

const inputSchemas = [
  {
    name: "create",
    schema: createGoalProgressInputSchema,
    input: createInput,
  },
  {
    name: "correct",
    schema: correctGoalProgressInputSchema,
    input: correctInput,
  },
  {
    name: "void",
    schema: voidGoalProgressInputSchema,
    input: voidInput,
  },
  {
    name: "restore",
    schema: restoreGoalProgressInputSchema,
    input: restoreInput,
  },
];

const existingRecordSchemas = [
  {
    name: "correct",
    schema: correctGoalProgressInputSchema,
    input: correctInput,
  },
  {
    name: "void",
    schema: voidGoalProgressInputSchema,
    input: voidInput,
  },
  {
    name: "restore",
    schema: restoreGoalProgressInputSchema,
    input: restoreInput,
  },
];

/* =========================================================
   Type alignment
   ========================================================= */

describe("Progress input type alignment", () => {
  it("matches progress expectations", () => {
    expectTypeOf<
      z.infer<typeof goalProgressExpectationSchema>
    >().toEqualTypeOf<GoalProgressExpectation>();
  });

  it("matches record expectations", () => {
    expectTypeOf<
      z.infer<typeof goalProgressRecordExpectationSchema>
    >().toEqualTypeOf<GoalProgressRecordExpectation>();
  });

  it("matches creation inputs", () => {
    expectTypeOf<
      z.infer<typeof createGoalProgressInputSchema>
    >().toEqualTypeOf<CreateGoalProgressInput>();
  });

  it("matches correction inputs", () => {
    expectTypeOf<
      z.infer<typeof correctGoalProgressInputSchema>
    >().toEqualTypeOf<CorrectGoalProgressInput>();
  });

  it("matches void inputs", () => {
    expectTypeOf<
      z.infer<typeof voidGoalProgressInputSchema>
    >().toEqualTypeOf<VoidGoalProgressInput>();
  });

  it("matches restoration inputs", () => {
    expectTypeOf<
      z.infer<typeof restoreGoalProgressInputSchema>
    >().toEqualTypeOf<RestoreGoalProgressInput>();
  });
});

/* =========================================================
   Concurrency expectations
   ========================================================= */

describe("Progress concurrency expectations", () => {
  it("accepts initial revisions", () => {
    expect(
      goalProgressExpectationSchema.parse(expectation),
    ).toEqual(expectation);
  });

  it("accepts independent revision numbers", () => {
    const input = {
      measurementRevision: 3,
      historyVersion: 25,
    };

    expect(
      goalProgressExpectationSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts maximum safe integer versions", () => {
    const input = {
      measurementRevision: Number.MAX_SAFE_INTEGER,

      historyVersion: Number.MAX_SAFE_INTEGER,
    };

    expect(
      goalProgressExpectationSchema.safeParse(input)
        .success,
    ).toBe(true);
  });

  it.each([
    { value: 0 },
    { value: -1 },
    { value: 1.5 },
    { value: Number.MAX_SAFE_INTEGER + 1 },
    { value: Number.NaN },
    { value: Infinity },
    { value: "1" },
    { value: null },
    { value: undefined },
    { value: true },
    { value: [] },
    { value: {} },
  ])("rejects invalid measurement revision $value", ({ value }) => {
    expect(
      goalProgressExpectationSchema.safeParse({
        ...expectation,
        measurementRevision: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    { value: 0 },
    { value: -1 },
    { value: 1.5 },
    { value: Number.MAX_SAFE_INTEGER + 1 },
    { value: Number.NaN },
    { value: Infinity },
    { value: "1" },
    { value: null },
    { value: undefined },
    { value: [] },
    { value: {} },
  ])("rejects invalid history version $value", ({ value }) => {
    expect(
      goalProgressExpectationSchema.safeParse({
        ...expectation,
        historyVersion: value,
      }).success,
    ).toBe(false);
  });

  it("requires a measurement revision", () => {
    expect(
      goalProgressExpectationSchema.safeParse({
        historyVersion: 1,
      }).success,
    ).toBe(false);
  });

  it("requires a history version", () => {
    expect(
      goalProgressExpectationSchema.safeParse({
        measurementRevision: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects record versions on creation expectations", () => {
    expect(
      goalProgressExpectationSchema.safeParse({
        ...expectation,
        recordVersion: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown expectation fields", () => {
    expect(
      goalProgressExpectationSchema.safeParse({
        ...expectation,
        force: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Record-specific concurrency expectations
   ========================================================= */

describe("Record concurrency expectations", () => {
  it("accepts complete record expectations", () => {
    expect(
      goalProgressRecordExpectationSchema.parse(
        recordExpectation,
      ),
    ).toEqual(recordExpectation);
  });

  it("accepts independent record and history versions", () => {
    const input = {
      measurementRevision: 2,
      historyVersion: 50,
      recordVersion: 4,
    };

    expect(
      goalProgressRecordExpectationSchema.parse(input),
    ).toEqual(input);
  });

  it("requires a record version", () => {
    expect(
      goalProgressRecordExpectationSchema.safeParse(
        expectation,
      ).success,
    ).toBe(false);
  });

  it.each([
    { value: 0 },
    { value: -1 },
    { value: 1.5 },
    { value: Number.MAX_SAFE_INTEGER + 1 },
    { value: Number.NaN },
    { value: Infinity },
    { value: "1" },
    { value: null },
    { value: undefined },
    { value: true },
    { value: [] },
    { value: {} },
  ])("rejects invalid record version $value", ({ value }) => {
    expect(
      goalProgressRecordExpectationSchema.safeParse({
        ...recordExpectation,
        recordVersion: value,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid inherited measurement revisions", () => {
    expect(
      goalProgressRecordExpectationSchema.safeParse({
        ...recordExpectation,
        measurementRevision: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid inherited history versions", () => {
    expect(
      goalProgressRecordExpectationSchema.safeParse({
        ...recordExpectation,
        historyVersion: -1,
      }).success,
    ).toBe(false);
  });

  it("rejects concurrency bypass flags", () => {
    expect(
      goalProgressRecordExpectationSchema.safeParse({
        ...recordExpectation,
        ignoreVersion: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared input validation
   ========================================================= */

describe.each(inputSchemas)(
  "$name progress input validation",
  ({ schema, input }) => {
    it("accepts a minimal valid input", () => {
      expect(schema.parse(input)).toEqual(input);
    });

    it.each([
      { value: "" },
      { value: " " },
      { value: " goal-1" },
      { value: "goal-1 " },
      { value: "goal/1" },
      { value: "." },
      { value: ".." },
      { value: "__reserved__" },
      { value: "a".repeat(151) },
      { value: "goal\n1" },
      { value: null },
      { value: undefined },
      { value: 100 },
      { value: [] },
      { value: {} },
    ])("rejects invalid goal ID $value", ({ value }) => {
      expect(
        schema.safeParse({
          ...input,
          goalId: value,
        }).success,
      ).toBe(false);
    });

    it.each([
      { value: "" },
      { value: " " },
      { value: " operation-1" },
      { value: "operation-1 " },
      { value: "operation/1" },
      { value: "." },
      { value: ".." },
      { value: "__reserved__" },
      { value: "a".repeat(151) },
      { value: null },
      { value: undefined },
      { value: 100 },
      { value: [] },
      { value: {} },
    ])("rejects invalid operation ID $value", ({ value }) => {
      expect(
        schema.safeParse({
          ...input,
          operationId: value,
        }).success,
      ).toBe(false);
    });

    it("accepts maximum-length identifiers", () => {
      expect(
        schema.safeParse({
          ...input,
          goalId: "g".repeat(150),
          operationId: "o".repeat(150),
        }).success,
      ).toBe(true);
    });

    it("accepts UUID operation identifiers", () => {
      expect(
        schema.safeParse({
          ...input,
          operationId:
            "550e8400-e29b-41d4-a716-446655440000",
        }).success,
      ).toBe(true);
    });

    it("preserves case-sensitive identifiers", () => {
      const result = schema.parse({
        ...input,
        goalId: "Goal-ABC",
        operationId: "Operation-XYZ",
      });

      expect(result.goalId).toBe("Goal-ABC");

      expect(result.operationId).toBe(
        "Operation-XYZ",
      );
    });

    it.each([
      { value: undefined },
      { value: null },
      { value: {} },
      { value: [] },
      { value: "latest" },
      { value: true },
    ])("rejects invalid expectations", ({ value }) => {
      expect(
        schema.safeParse({
          ...input,
          expectation: value,
        }).success,
      ).toBe(false);
    });

    it("rejects client-supplied ownership", () => {
      expect(
        schema.safeParse({
          ...input,
          userId: "user-1",
        }).success,
      ).toBe(false);
    });

    it.each([
      "createdAt",
      "updatedAt",
      "recordedAt",
      "sequence",
      "version",
      "currentRevision",
      "status",
      "voidedAt",
      "measurementProjection",
      "previousValue",
      "resultingValue",
      "force",
      "skipValidation",
      "ignoreConcurrency",
    ])("rejects client-supplied field %s", (field) => {
      expect(
        schema.safeParse({
          ...input,
          [field]: true,
        }).success,
      ).toBe(false);
    });

    it("rejects unknown fields", () => {
      expect(
        schema.safeParse({
          ...input,
          unexpected: true,
        }).success,
      ).toBe(false);
    });

    it.each([
      { value: null },
      { value: undefined },
      { value: [] },
      { value: {} },
      { value: "progress" },
      { value: 100 },
    ])("rejects invalid input objects", ({ value }) => {
      expect(
        schema.safeParse(value).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Progress creation
   ========================================================= */

describe("New progress creation", () => {
  it.each(
    operations.map((operation) => ({
      operation,
    })),
  )("accepts $operation.type", ({ operation }) => {
    const input = {
      ...createInput,
      operation,
    };

    expect(
      createGoalProgressInputSchema.parse(input),
    ).toEqual(input);
  });

  it("requires an operation", () => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        operation: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid nested operation", () => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        operation: {
          type: "add_contribution",
          amount: -100,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "2024-02-29",
    "2026-01-01",
    "2026-12-07",
    "2026-12-31",
  ])("accepts calendar date %s", (effectiveDateKey) => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        effectiveDateKey,
      }).success,
    ).toBe(true);
  });

  it.each([
    { value: "2026-02-29" },
    { value: "2026-13-01" },
    { value: "2026-12-32" },
    { value: "2026-1-1" },
    { value: "0000-01-01" },
    { value: "2026-12-07T12:00:00Z" },
    { value: "12/07/2026" },
    { value: "" },
    { value: null },
    { value: undefined },
    { value: 20261207 },
  ])("rejects invalid effective date $value", ({ value }) => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        effectiveDateKey: value,
      }).success,
    ).toBe(false);
  });

  it("accepts optional notes", () => {
    expect(
      createGoalProgressInputSchema.parse({
        ...createInput,
        notes: "Completed today's practice.",
      }).notes,
    ).toBe("Completed today's practice.");
  });

  it("trims surrounding whitespace from notes", () => {
    expect(
      createGoalProgressInputSchema.parse({
        ...createInput,
        notes: "  Completed practice.  ",
      }).notes,
    ).toBe("Completed practice.");
  });

  it("accepts maximum-length notes", () => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        notes: "a".repeat(10000),
      }).success,
    ).toBe(true);
  });

  it.each([
    { value: "" },
    { value: "   " },
    { value: "a".repeat(10001) },
    { value: null },
    { value: 100 },
    { value: [] },
    { value: {} },
  ])("rejects invalid notes", ({ value }) => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        notes: value,
      }).success,
    ).toBe(false);
  });

  it("rejects existing record identifiers", () => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        recordId: "record-1",
      }).success,
    ).toBe(false);
  });

  it("rejects correction fields", () => {
    expect(
      createGoalProgressInputSchema.safeParse({
        ...createInput,
        correctedOperation: createInput.operation,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Existing record identity
   ========================================================= */

describe.each(existingRecordSchemas)(
  "$name existing record identity",
  ({ schema, input }) => {
    it.each([
      { value: "" },
      { value: " " },
      { value: " record-1" },
      { value: "record-1 " },
      { value: "record/1" },
      { value: "." },
      { value: ".." },
      { value: "__reserved__" },
      { value: "a".repeat(151) },
      { value: null },
      { value: undefined },
      { value: 100 },
      { value: [] },
      { value: {} },
    ])("rejects invalid record ID $value", ({ value }) => {
      expect(
        schema.safeParse({
          ...input,
          recordId: value,
        }).success,
      ).toBe(false);
    });

    it("requires record-specific expectations", () => {
      expect(
        schema.safeParse({
          ...input,
          expectation,
        }).success,
      ).toBe(false);
    });

    it("accepts optional mutation reasons", () => {
      expect(
        schema.parse({
          ...input,
          reason: "Correcting an accidental entry.",
        }).reason,
      ).toBe("Correcting an accidental entry.");
    });

    it("trims surrounding whitespace from reasons", () => {
      expect(
        schema.parse({
          ...input,
          reason: "  Accidental entry.  ",
        }).reason,
      ).toBe("Accidental entry.");
    });

    it("accepts maximum-length reasons", () => {
      expect(
        schema.safeParse({
          ...input,
          reason: "a".repeat(10000),
        }).success,
      ).toBe(true);
    });

    it.each([
      { value: "" },
      { value: "   " },
      { value: "a".repeat(10001) },
      { value: null },
      { value: 100 },
      { value: [] },
      { value: {} },
    ])("rejects invalid reasons", ({ value }) => {
      expect(
        schema.safeParse({
          ...input,
          reason: value,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Progress corrections
   ========================================================= */

describe("Progress correction inputs", () => {
  it.each(
    operations.map((operation) => ({
      operation,
    })),
  )(
    "accepts corrected $operation.type",
    ({ operation }) => {
      const input = {
        ...correctInput,
        correctedOperation: operation,
      };

      expect(
        correctGoalProgressInputSchema.parse(input),
      ).toEqual(input);
    },
  );

  it("requires a corrected operation", () => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        correctedOperation: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid corrected operations", () => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        correctedOperation: {
          type: "set_percentage",
          percentage: 10001,
        },
      }).success,
    ).toBe(false);
  });

  it("accepts corrections without date changes", () => {
    expect(
      correctGoalProgressInputSchema.parse(
        correctInput,
      ),
    ).not.toHaveProperty(
      "correctedEffectiveDateKey",
    );
  });

  it("accepts corrected effective dates", () => {
    expect(
      correctGoalProgressInputSchema.parse({
        ...correctInput,
        correctedEffectiveDateKey: "2026-12-06",
      }).correctedEffectiveDateKey,
    ).toBe("2026-12-06");
  });

  it.each([
    { value: "2026-02-29" },
    { value: "2026-13-01" },
    { value: "2026-12-32" },
    { value: "2026-12-07T12:00:00Z" },
    { value: "" },
    { value: null },
    { value: 20261207 },
    { value: [] },
  ])("rejects invalid corrected dates", ({ value }) => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        correctedEffectiveDateKey: value,
      }).success,
    ).toBe(false);
  });

  it("accepts corrected notes and a correction reason", () => {
    const input = {
      ...correctInput,
      notes: "Updated practice duration.",
      reason: "Original duration was incorrect.",
    };

    expect(
      correctGoalProgressInputSchema.parse(input),
    ).toEqual(input);
  });

  it("rejects invalid corrected notes", () => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        notes: "a".repeat(10001),
      }).success,
    ).toBe(false);
  });

  it("rejects attempts to replace the original operation ID", () => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        originalOperationId: "replacement",
      }).success,
    ).toBe(false);
  });

  it("rejects attempts to replace the original sequence", () => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        originalSequence: 100,
      }).success,
    ).toBe(false);
  });

  it("rejects ordinary creation operation fields", () => {
    expect(
      correctGoalProgressInputSchema.safeParse({
        ...correctInput,
        operation: createInput.operation,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Void and restore restrictions
   ========================================================= */

describe.each([
  {
    name: "void",
    schema: voidGoalProgressInputSchema,
    input: voidInput,
  },
  {
    name: "restore",
    schema: restoreGoalProgressInputSchema,
    input: restoreInput,
  },
])(
  "$name mutation restrictions",
  ({ schema, input }) => {
    it("rejects replacement operations", () => {
      expect(
        schema.safeParse({
          ...input,
          operation: createInput.operation,
        }).success,
      ).toBe(false);
    });

    it("rejects corrected operations", () => {
      expect(
        schema.safeParse({
          ...input,
          correctedOperation: createInput.operation,
        }).success,
      ).toBe(false);
    });

    it("rejects effective date replacements", () => {
      expect(
        schema.safeParse({
          ...input,
          effectiveDateKey: "2026-12-06",
        }).success,
      ).toBe(false);
    });

    it("rejects corrected effective dates", () => {
      expect(
        schema.safeParse({
          ...input,
          correctedEffectiveDateKey: "2026-12-06",
        }).success,
      ).toBe(false);
    });

    it("rejects replacement notes", () => {
      expect(
        schema.safeParse({
          ...input,
          notes: "Replacement notes.",
        }).success,
      ).toBe(false);
    });

    it("rejects permanent deletion requests", () => {
      expect(
        schema.safeParse({
          ...input,
          permanentlyDelete: true,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Input immutability
   ========================================================= */

describe.each(inputSchemas)(
  "$name progress input immutability",
  ({ schema, input }) => {
    it("does not mutate valid inputs", () => {
      const original = structuredClone(input);

      schema.parse(input);

      expect(input).toEqual(original);
    });

    it("does not mutate invalid inputs", () => {
      const invalid = {
        ...structuredClone(input),
        operationId: "",
      };

      const original = structuredClone(invalid);

      schema.safeParse(invalid);

      expect(invalid).toEqual(original);
    });

    it("supports frozen inputs", () => {
      const frozen = structuredClone(input);

      Object.freeze(frozen.expectation);
      Object.freeze(frozen);

      expect(schema.parse(frozen)).toEqual(frozen);
    });

    it("returns independent parsed expectations", () => {
      const parsed = schema.parse(input);

      expect(parsed).not.toBe(input);

      expect(parsed.expectation).not.toBe(
        input.expectation,
      );
    });
  },
);
