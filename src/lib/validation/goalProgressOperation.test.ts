import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import type {
  SetNumericalValueOperation,
  AddContributionOperation,
  SubtractContributionOperation,
  SetPercentageOperation,
  RecordAssessmentOperation,
  RecordObservationOperation,
  GoalProgressOperation,
  GoalProgressOperationType,
} from "@/types/goalProgress";

import {
  setNumericalValueOperationSchema,
  addContributionOperationSchema,
  subtractContributionOperationSchema,
  setPercentageOperationSchema,
  recordAssessmentOperationSchema,
  recordObservationOperationSchema,
  goalProgressOperationSchema,
  goalProgressOperationTypeSchema,
} from "./goalProgressOperation";

const MAX_SCALED_VALUE = 1_000_000_000_000;

/* =========================================================
   Type alignment
   ========================================================= */

describe("Progress operation type alignment", () => {
  it("matches the absolute numerical operation", () => {
    expectTypeOf<
      z.infer<typeof setNumericalValueOperationSchema>
    >().toEqualTypeOf<SetNumericalValueOperation>();
  });

  it("matches the contribution addition operation", () => {
    expectTypeOf<
      z.infer<typeof addContributionOperationSchema>
    >().toEqualTypeOf<AddContributionOperation>();
  });

  it("matches the contribution subtraction operation", () => {
    expectTypeOf<
      z.infer<typeof subtractContributionOperationSchema>
    >().toEqualTypeOf<SubtractContributionOperation>();
  });

  it("matches the percentage operation", () => {
    expectTypeOf<
      z.infer<typeof setPercentageOperationSchema>
    >().toEqualTypeOf<SetPercentageOperation>();
  });

  it("matches the qualitative assessment operation", () => {
    expectTypeOf<
      z.infer<typeof recordAssessmentOperationSchema>
    >().toEqualTypeOf<RecordAssessmentOperation>();
  });

  it("matches the observation operation", () => {
    expectTypeOf<
      z.infer<typeof recordObservationOperationSchema>
    >().toEqualTypeOf<RecordObservationOperation>();
  });

  it("matches the combined progress operation", () => {
    expectTypeOf<
      z.infer<typeof goalProgressOperationSchema>
    >().toEqualTypeOf<GoalProgressOperation>();
  });

  it("matches the operation discriminator", () => {
    expectTypeOf<
      z.infer<typeof goalProgressOperationTypeSchema>
    >().toEqualTypeOf<GoalProgressOperationType>();
  });
});

/* =========================================================
   Absolute numerical values
   ========================================================= */

describe("Absolute numerical progress operations", () => {
  it.each([
    -MAX_SCALED_VALUE,
    -100,
    -1,
    0,
    1,
    100,
    MAX_SCALED_VALUE,
  ])("accepts the scaled value %s", (value) => {
    const operation = {
      type: "set_value",
      value,
    };

    expect(
      goalProgressOperationSchema.parse(operation),
    ).toEqual(operation);
  });

  it.each([
    { value: -MAX_SCALED_VALUE - 1 },
    { value: MAX_SCALED_VALUE + 1 },
    { value: 0.5 },
    { value: -0.5 },
    { value: Number.NaN },
    { value: Infinity },
    { value: -Infinity },
    { value: "100" },
    { value: "" },
    { value: null },
    { value: undefined },
    { value: true },
    { value: [] },
    { value: {} },
  ])("rejects invalid numerical input $value", ({ value }) => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "set_value",
        value,
      }).success,
    ).toBe(false);
  });

  it("requires an absolute numerical value", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "set_value",
      }).success,
    ).toBe(false);
  });

  it("rejects contribution fields on absolute operations", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "set_value",
        value: 100,
        amount: 50,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Contribution operations
   ========================================================= */

describe.each([
  "add_contribution",
  "subtract_contribution",
] as const)(
  "%s operations",
  (type) => {
    it.each([
      1,
      100,
      10_000,
      MAX_SCALED_VALUE,
    ])("accepts positive amount %s", (amount) => {
      const operation = {
        type,
        amount,
      };

      expect(
        goalProgressOperationSchema.parse(operation),
      ).toEqual(operation);
    });

    it.each([
      { amount: 0 },
      { amount: -1 },
      { amount: -100 },
      { amount: 0.5 },
      { amount: MAX_SCALED_VALUE + 1 },
      { amount: Number.NaN },
      { amount: Infinity },
      { amount: -Infinity },
      { amount: "100" },
      { amount: null },
      { amount: undefined },
      { amount: true },
      { amount: [] },
      { amount: {} },
    ])("rejects invalid amount $amount", ({ amount }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          type,
          amount,
        }).success,
      ).toBe(false);
    });

    it("requires an amount", () => {
      expect(
        goalProgressOperationSchema.safeParse({
          type,
        }).success,
      ).toBe(false);
    });

    it("rejects absolute value fields", () => {
      expect(
        goalProgressOperationSchema.safeParse({
          type,
          amount: 100,
          value: 200,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Manual percentage operations
   ========================================================= */

describe("Manual percentage progress operations", () => {
  it.each([
    0,
    1,
    50,
    100,
    2500,
    5000,
    9999,
    10000,
  ])("accepts %s basis points", (percentage) => {
    const operation = {
      type: "set_percentage",
      percentage,
    };

    expect(
      goalProgressOperationSchema.parse(operation),
    ).toEqual(operation);
  });

  it.each([
    { percentage: -1 },
    { percentage: 10001 },
    { percentage: 50.5 },
    { percentage: Number.NaN },
    { percentage: Infinity },
    { percentage: "5000" },
    { percentage: null },
    { percentage: undefined },
    { percentage: true },
    { percentage: [] },
    { percentage: {} },
  ])(
    "rejects invalid percentage $percentage",
    ({ percentage }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          type: "set_percentage",
          percentage,
        }).success,
      ).toBe(false);
    },
  );

  it("requires a percentage", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "set_percentage",
      }).success,
    ).toBe(false);
  });

  it("rejects numerical contribution fields", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "set_percentage",
        percentage: 5000,
        amount: 100,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Qualitative assessment operations
   ========================================================= */

describe("Qualitative assessment operations", () => {
  it.each([
    1,
    2,
    3,
    4,
    5,
  ])("accepts assessment level %s", (assessment) => {
    const operation = {
      type: "record_assessment",
      assessment,
    };

    expect(
      goalProgressOperationSchema.parse(operation),
    ).toEqual(operation);
  });

  it.each([
    { assessment: 0 },
    { assessment: -1 },
    { assessment: 6 },
    { assessment: 2.5 },
    { assessment: Number.NaN },
    { assessment: Infinity },
    { assessment: "3" },
    { assessment: null },
    { assessment: undefined },
    { assessment: true },
    { assessment: [] },
    { assessment: {} },
  ])(
    "rejects invalid assessment $assessment",
    ({ assessment }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          type: "record_assessment",
          assessment,
        }).success,
      ).toBe(false);
    },
  );

  it("requires an assessment", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "record_assessment",
      }).success,
    ).toBe(false);
  });

  it("rejects percentage fields", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "record_assessment",
        assessment: 3,
        percentage: 6000,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Maintain-range observations
   ========================================================= */

describe("Maintain-range observation operations", () => {
  it.each([
    -MAX_SCALED_VALUE,
    -100,
    -1,
    0,
    1,
    100,
    MAX_SCALED_VALUE,
  ])("accepts observation value %s", (value) => {
    const operation = {
      type: "record_observation",
      value,
      assessmentSlotKey: "2026-12-07",
    };

    expect(
      goalProgressOperationSchema.parse(operation),
    ).toEqual(operation);
  });

  it.each([
    "2024-02-29",
    "2026-01-01",
    "2026-12-31",
    "2000-02-29",
  ])("accepts valid assessment slot %s", (assessmentSlotKey) => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "record_observation",
        value: 100,
        assessmentSlotKey,
      }).success,
    ).toBe(true);
  });

  it.each([
    { assessmentSlotKey: "2026-02-29" },
    { assessmentSlotKey: "1900-02-29" },
    { assessmentSlotKey: "2026-02-30" },
    { assessmentSlotKey: "2026-13-01" },
    { assessmentSlotKey: "2026-00-01" },
    { assessmentSlotKey: "2026-12-00" },
    { assessmentSlotKey: "2026-12-32" },
    { assessmentSlotKey: "0000-01-01" },
    { assessmentSlotKey: "2026-1-1" },
    { assessmentSlotKey: "12/07/2026" },
    { assessmentSlotKey: "2026-12-07T00:00:00Z" },
    { assessmentSlotKey: " 2026-12-07 " },
    { assessmentSlotKey: "" },
    { assessmentSlotKey: null },
    { assessmentSlotKey: undefined },
    { assessmentSlotKey: 20261207 },
    { assessmentSlotKey: [] },
    { assessmentSlotKey: {} },
  ])(
    "rejects invalid assessment slot $assessmentSlotKey",
    ({ assessmentSlotKey }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          type: "record_observation",
          value: 100,
          assessmentSlotKey,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    { value: MAX_SCALED_VALUE + 1 },
    { value: -MAX_SCALED_VALUE - 1 },
    { value: 0.5 },
    { value: Number.NaN },
    { value: Infinity },
    { value: "100" },
    { value: null },
    { value: undefined },
    { value: [] },
    { value: {} },
  ])("rejects invalid observation value $value", ({ value }) => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "record_observation",
        value,
        assessmentSlotKey: "2026-12-07",
      }).success,
    ).toBe(false);
  });

  it("requires an assessment slot", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "record_observation",
        value: 100,
      }).success,
    ).toBe(false);
  });

  it("requires an observation value", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "record_observation",
        assessmentSlotKey: "2026-12-07",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Operation discriminator
   ========================================================= */

describe("Progress operation discriminators", () => {
  it.each([
    "set_value",
    "add_contribution",
    "subtract_contribution",
    "set_percentage",
    "record_assessment",
    "record_observation",
  ])("accepts operation type %s", (type) => {
    expect(
      goalProgressOperationTypeSchema.parse(type),
    ).toBe(type);
  });

  it.each([
    { type: "unknown" },
    { type: "SET_VALUE" },
    { type: " set_value " },
    { type: "complete_goal" },
    { type: "complete_milestone" },
    { type: "complete_action" },
    { type: "correct_record" },
    { type: "void_record" },
    { type: "restore_record" },
    { type: "" },
    { type: null },
    { type: undefined },
    { type: 1 },
    { type: [] },
    { type: {} },
  ])("rejects unsupported type $type", ({ type }) => {
    expect(
      goalProgressOperationTypeSchema.safeParse(type)
        .success,
    ).toBe(false);

    expect(
      goalProgressOperationSchema.safeParse({
        type,
        value: 100,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Strict object validation
   ========================================================= */

describe("Strict progress operation validation", () => {
  const validOperations: GoalProgressOperation[] = [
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
      amount: 100,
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

  it.each(
    validOperations.map((operation) => ({
      operation,
    })),
  )(
    "rejects unknown fields on $operation.type",
    ({ operation }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          ...operation,
          unexpected: true,
        }).success,
      ).toBe(false);
    },
  );

  it.each(
    validOperations.map((operation) => ({
      operation,
    })),
  )(
    "rejects ownership fields on $operation.type",
    ({ operation }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          ...operation,
          userId: "user-1",
          goalId: "goal-1",
        }).success,
      ).toBe(false);
    },
  );

  it.each(
    validOperations.map((operation) => ({
      operation,
    })),
  )(
    "rejects record metadata on $operation.type",
    ({ operation }) => {
      expect(
        goalProgressOperationSchema.safeParse({
          ...operation,
          version: 1,
          sequence: 1,
          recordedAt: "2026-12-07T12:00:00Z",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    { input: null },
    { input: undefined },
    { input: [] },
    { input: {} },
    { input: "set_value" },
    { input: 100 },
    { input: true },
  ])("rejects invalid operation input", ({ input }) => {
    expect(
      goalProgressOperationSchema.safeParse(input)
        .success,
    ).toBe(false);
  });

  it("rejects missing operation discriminators", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        value: 100,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Fixed-point representation
   ========================================================= */

describe("Fixed-point progress operation representation", () => {
  it("preserves numerical values without conversion", () => {
    expect(
      goalProgressOperationSchema.parse({
        type: "set_value",
        value: 123456,
      }),
    ).toEqual({
      type: "set_value",
      value: 123456,
    });
  });

  it("preserves percentage basis points", () => {
    expect(
      goalProgressOperationSchema.parse({
        type: "set_percentage",
        percentage: 7532,
      }),
    ).toEqual({
      type: "set_percentage",
      percentage: 7532,
    });
  });

  it("does not round fractional scaled values", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "set_value",
        value: 100.25,
      }).success,
    ).toBe(false);
  });

  it("does not coerce numerical strings", () => {
    expect(
      goalProgressOperationSchema.safeParse({
        type: "add_contribution",
        amount: "100",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Input immutability
   ========================================================= */

describe("Progress operation immutability", () => {
  it("does not mutate valid operations", () => {
    const operation = {
      type: "record_observation",
      value: 100,
      assessmentSlotKey: "2026-12-07",
    };

    const original = structuredClone(operation);

    goalProgressOperationSchema.parse(operation);

    expect(operation).toEqual(original);
  });

  it("does not mutate invalid operations", () => {
    const operation = {
      type: "add_contribution",
      amount: -100,
    };

    const original = structuredClone(operation);

    goalProgressOperationSchema.safeParse(operation);

    expect(operation).toEqual(original);
  });

  it("supports frozen operation inputs", () => {
    const operation = Object.freeze({
      type: "set_percentage",
      percentage: 5000,
    });

    expect(
      goalProgressOperationSchema.parse(operation),
    ).toEqual(operation);
  });

  it("returns an independent parsed object", () => {
    const operation = {
      type: "set_value",
      value: 100,
    };

    const parsed =
      goalProgressOperationSchema.parse(operation);

    expect(parsed).not.toBe(operation);
  });
});