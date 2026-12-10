import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GoalPlanningRevision,
} from "@/types/goalRevision";

import type {
  GoalPlanningConfig,
} from "@/types/goals";

import {
  goalPlanningRevisionSchema,
} from "./goalPlanningRevision";

/* =========================================================
   Planning configuration fixtures
   ========================================================= */

const openEndedConfiguration = {
  type: "open_ended",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const dailyConfiguration = {
  type: "daily",
  periodStartDate: "2026-12-07",
  periodEndDate: "2026-12-07",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const weeklyConfiguration = {
  type: "weekly",
  periodStartDate: "2026-12-07",
  periodEndDate: "2026-12-13",
  weekStartsOn: "monday",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const monthlyConfiguration = {
  type: "monthly",
  periodStartDate: "2026-12-01",
  periodEndDate: "2026-12-31",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const quarterlyConfiguration = {
  type: "quarterly",
  periodStartDate: "2026-10-01",
  periodEndDate: "2026-12-31",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const annualConfiguration = {
  type: "annual",
  periodStartDate: "2026-01-01",
  periodEndDate: "2026-12-31",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const multiYearConfiguration = {
  type: "multi_year",
  periodStartDate: "2026-01-01",
  periodEndDate: "2028-12-31",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const customConfiguration = {
  type: "custom",
  periodStartDate: "2026-12-07",
  periodEndDate: "2027-03-15",
  linearPacingEnabled: false,
} as const satisfies GoalPlanningConfig;

const planningConfigurations = [
  openEndedConfiguration,
  dailyConfiguration,
  weeklyConfiguration,
  monthlyConfiguration,
  quarterlyConfiguration,
  annualConfiguration,
  multiYearConfiguration,
  customConfiguration,
] as const;

/* =========================================================
   Revision fixtures
   ========================================================= */

function createInitialRevision(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: "planning-revision-1",
    userId: "user-1",
    goalId: "goal-1",

    revision: 1,
    previousRevision: null,

    operationId: "operation-1",

    effectiveDateKey: "2026-12-07",
    createdAt: "2026-12-07T10:00:00.000Z",

    type: "planning",

    configuration: openEndedConfiguration,

    ...overrides,
  };
}

function createSubsequentRevision(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return createInitialRevision({
    id: "planning-revision-2",

    revision: 2,
    previousRevision: 1,

    operationId: "operation-2",

    effectiveDateKey: "2026-12-08",
    createdAt: "2026-12-08T10:00:00.000Z",

    ...overrides,
  });
}

/* =========================================================
   Validation assertion helpers
   ========================================================= */

function expectInvalidRevision(
  input: unknown,
  expectedPath?: readonly (string | number)[],
): void {
  const result =
    goalPlanningRevisionSchema.safeParse(input);

  expect(result.success).toBe(false);

  if (!result.success && expectedPath !== undefined) {
    expect(
      result.error.issues.map((issue) => issue.path),
    ).toContainEqual(expectedPath);
  }
}

/* =========================================================
   Schema type alignment
   ========================================================= */

describe("Planning revision schema type contracts", () => {
  it("produces values assignable to GoalPlanningRevision", () => {
    expectTypeOf<
      z.infer<typeof goalPlanningRevisionSchema>
    >().toExtend<GoalPlanningRevision>();
  });

  it("accepts the declared GoalPlanningRevision contract", () => {
    expectTypeOf<
      GoalPlanningRevision
    >().toExtend<
      z.infer<typeof goalPlanningRevisionSchema>
    >();
  });

  it("preserves the planning revision discriminator", () => {
    expectTypeOf<
      z.infer<typeof goalPlanningRevisionSchema>["type"]
    >().toEqualTypeOf<"planning">();
  });

  it("preserves nullable predecessor numbering", () => {
    expectTypeOf<
      z.infer<
        typeof goalPlanningRevisionSchema
      >["previousRevision"]
    >().toEqualTypeOf<number | null>();
  });

  it("preserves the planning configuration contract", () => {
    expectTypeOf<
      z.infer<
        typeof goalPlanningRevisionSchema
      >["configuration"]
    >().toExtend<GoalPlanningConfig>();
  });
});

/* =========================================================
   Baseline fixture validation
   ========================================================= */

describe("Planning revision baseline fixtures", () => {
  it("accepts a valid initial planning revision", () => {
    const revision = createInitialRevision();

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts a valid subsequent planning revision", () => {
    const revision = createSubsequentRevision();

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts an optional reason identifier", () => {
    const revision = createSubsequentRevision({
      reasonId: "reason-1",
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("rejects an incorrect revision discriminator", () => {
    expectInvalidRevision(
      createInitialRevision({
        type: "measurement",
      }),
      ["type"],
    );
  });

  it.each(planningConfigurations)(
    "accepts an initial revision with $type planning",
    (configuration) => {
      const revision = createInitialRevision({
        configuration,
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each(planningConfigurations)(
    "accepts a subsequent revision with $type planning",
    (configuration) => {
      const revision = createSubsequentRevision({
        configuration,
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );
});

/* =========================================================
   Revision identifier validation
   ========================================================= */

describe("Planning revision identifiers", () => {
  const identifierFields = [
    "id",
    "userId",
    "goalId",
    "operationId",
  ] as const;

  const invalidIdentifiers = [
    { label: "empty", value: "" },
    { label: "whitespace only", value: "   " },
    { label: "leading whitespace", value: " id" },
    { label: "trailing whitespace", value: "id " },
    { label: "path separator", value: "parent/child" },
    { label: "current directory", value: "." },
    { label: "parent directory", value: ".." },
    { label: "reserved identifier", value: "__reserved__" },
    { label: "control character", value: "id\u0000" },
    { label: "excessive length", value: "a".repeat(151) },
    { label: "number", value: 123 },
    { label: "null", value: null },
    { label: "missing", value: undefined },
  ];

  describe.each(identifierFields)(
    "%s",
    (field) => {
      it.each(invalidIdentifiers)(
        "rejects $label",
        ({ value }) => {
          expectInvalidRevision(
            createInitialRevision({
              [field]: value,
            }),
            [field],
          );
        },
      );

      it("accepts a one-character identifier", () => {
        expect(
          goalPlanningRevisionSchema.safeParse(
            createInitialRevision({
              [field]: "a",
            }),
          ).success,
        ).toBe(true);
      });

      it("accepts a maximum-length identifier", () => {
        expect(
          goalPlanningRevisionSchema.safeParse(
            createInitialRevision({
              [field]: "a".repeat(150),
            }),
          ).success,
        ).toBe(true);
      });
    },
  );
});

/* =========================================================
   Optional reason identifier
   ========================================================= */

describe("Planning revision reason identifiers", () => {
  it.each([
    { label: "empty", value: "" },
    { label: "whitespace", value: "   " },
    { label: "path separator", value: "reason/1" },
    { label: "reserved identifier", value: "__reason__" },
    { label: "excessive length", value: "a".repeat(151) },
    { label: "null", value: null },
    { label: "number", value: 123 },
  ])(
    "rejects $label",
    ({ value }) => {
      expectInvalidRevision(
        createSubsequentRevision({
          reasonId: value,
        }),
        ["reasonId"],
      );
    },
  );

  it("accepts an omitted reason identifier", () => {
    const revision = createSubsequentRevision();

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).not.toHaveProperty("reasonId");
  });

  it("accepts an explicitly undefined reason identifier", () => {
    expect(
      goalPlanningRevisionSchema.safeParse(
        createSubsequentRevision({
          reasonId: undefined,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a maximum-length reason identifier", () => {
    expect(
      goalPlanningRevisionSchema.safeParse(
        createSubsequentRevision({
          reasonId: "a".repeat(150),
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Revision number validation
   ========================================================= */

describe("Planning revision numbering", () => {
  const invalidVersions = [
    { label: "zero", value: 0 },
    { label: "negative", value: -1 },
    { label: "fractional", value: 1.5 },
    { label: "unsafe integer", value: Number.MAX_SAFE_INTEGER + 1 },
    { label: "positive infinity", value: Infinity },
    { label: "negative infinity", value: -Infinity },
    { label: "NaN", value: NaN },
    { label: "numeric string", value: "1" },
    { label: "boolean", value: true },
    { label: "null", value: null },
    { label: "missing", value: undefined },
  ];

  it.each(invalidVersions)(
    "rejects a $label revision number",
    ({ value }) => {
      expectInvalidRevision(
        createInitialRevision({
          revision: value,
        }),
        ["revision"],
      );
    },
  );

  it.each(
    invalidVersions.filter(
      ({ label }) => label !== "null",
    ),
  )(
    "rejects a $label predecessor number",
    ({ value }) => {
      expectInvalidRevision(
        createSubsequentRevision({
          previousRevision: value,
        }),
        ["previousRevision"],
      );
    },
  );

  it("accepts the maximum safe consecutive revision", () => {
    const revision = createSubsequentRevision({
      revision: Number.MAX_SAFE_INTEGER,
      previousRevision: Number.MAX_SAFE_INTEGER - 1,
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });
});

/* =========================================================
   Revision sequence validation
   ========================================================= */

describe("Planning revision sequencing", () => {
  it("requires a null predecessor for the initial revision", () => {
    expect(
      goalPlanningRevisionSchema.safeParse(
        createInitialRevision({
          revision: 1,
          previousRevision: null,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([1, 2, 100, Number.MAX_SAFE_INTEGER])(
    "rejects predecessor %s on an initial revision",
    (previousRevision) => {
      expectInvalidRevision(
        createInitialRevision({
          previousRevision,
        }),
        ["previousRevision"],
      );
    },
  );

  it.each([
    { revision: 2, previousRevision: 1 },
    { revision: 3, previousRevision: 2 },
    { revision: 100, previousRevision: 99 },
    { revision: 10000, previousRevision: 9999 },
  ])(
    "accepts consecutive revision $revision",
    ({ revision, previousRevision }) => {
      expect(
        goalPlanningRevisionSchema.safeParse(
          createSubsequentRevision({
            revision,
            previousRevision,
          }),
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    {
      label: "null predecessor",
      revision: 2,
      previousRevision: null,
    },
    {
      label: "self-reference",
      revision: 2,
      previousRevision: 2,
    },
    {
      label: "future predecessor",
      revision: 2,
      previousRevision: 3,
    },
    {
      label: "skipped predecessor",
      revision: 3,
      previousRevision: 1,
    },
    {
      label: "large revision gap",
      revision: 100,
      previousRevision: 1,
    },
    {
      label: "maximum revision self-reference",
      revision: Number.MAX_SAFE_INTEGER,
      previousRevision: Number.MAX_SAFE_INTEGER,
    },
  ])(
    "rejects $label",
    ({ revision, previousRevision }) => {
      expectInvalidRevision(
        createSubsequentRevision({
          revision,
          previousRevision,
        }),
        ["previousRevision"],
      );
    },
  );
});

/* =========================================================
   Effective date validation
   ========================================================= */

describe("Planning revision effective dates", () => {
  it.each([
    "0001-01-01",
    "1900-02-28",
    "2000-02-29",
    "2028-02-29",
    "2026-12-31",
    "9999-12-31",
  ])(
    "accepts valid calendar date %s",
    (effectiveDateKey) => {
      expect(
        goalPlanningRevisionSchema.safeParse(
          createInitialRevision({
            effectiveDateKey,
          }),
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    { label: "year zero", value: "0000-01-01" },
    { label: "invalid leap day", value: "1900-02-29" },
    { label: "invalid February date", value: "2026-02-30" },
    { label: "invalid month", value: "2026-13-01" },
    { label: "invalid day", value: "2026-12-32" },
    { label: "non-padded date", value: "2026-1-1" },
    { label: "timestamp", value: "2026-12-07T10:00:00Z" },
    { label: "surrounding whitespace", value: " 2026-12-07 " },
    { label: "empty", value: "" },
    { label: "null", value: null },
    { label: "number", value: 20261207 },
    { label: "missing", value: undefined },
  ])(
    "rejects $label",
    ({ value }) => {
      expectInvalidRevision(
        createInitialRevision({
          effectiveDateKey: value,
        }),
        ["effectiveDateKey"],
      );
    },
  );
});

/* =========================================================
   Creation timestamp validation
   ========================================================= */

describe("Planning revision creation timestamps", () => {
  it.each([
    "2026-12-07T10:00:00Z",
    "2026-12-07T10:00:00.000Z",
    "2026-12-07T11:00:00+01:00",
    "2026-12-07T05:00:00-05:00",
    "2026-12-07T10:00:00.123456789Z",
  ])(
    "accepts timestamp %s",
    (createdAt) => {
      const revision = createInitialRevision({
        createdAt,
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    { label: "date only", value: "2026-12-07" },
    { label: "missing timezone", value: "2026-12-07T10:00:00" },
    { label: "invalid calendar date", value: "2026-02-30T10:00:00Z" },
    { label: "invalid hour", value: "2026-12-07T25:00:00Z" },
    { label: "invalid minute", value: "2026-12-07T10:60:00Z" },
    { label: "invalid second", value: "2026-12-07T10:00:99Z" },
    { label: "empty", value: "" },
    { label: "number", value: 1796637600000 },
    { label: "Date object", value: new Date("2026-12-07T10:00:00Z") },
    { label: "null", value: null },
    { label: "missing", value: undefined },
  ])(
    "rejects $label",
    ({ value }) => {
      expectInvalidRevision(
        createInitialRevision({
          createdAt: value,
        }),
        ["createdAt"],
      );
    },
  );
});

/* =========================================================
   Strict revision document boundaries
   ========================================================= */

describe("Planning revision document boundaries", () => {
  it.each([
    { label: "null", value: null },
    { label: "undefined", value: undefined },
    { label: "empty object", value: {} },
    { label: "empty array", value: [] },
    { label: "nonempty array", value: [1, 2] },
    { label: "string", value: "planning" },
    { label: "number", value: 1 },
    { label: "boolean", value: true },
  ])(
    "rejects a malformed $label document",
    ({ value }) => {
      expectInvalidRevision(value);
    },
  );

  it.each([
    "updatedAt",
    "archivedAt",
    "version",
    "measurementRevision",
    "planningRevision",
    "configurationRevision",
    "structuralVersion",
    "historyVersion",
    "transition",
    "milestoneAllocation",
    "status",
    "unexpected",
  ])(
    "rejects the unsupported root field %s",
    (field) => {
      expectInvalidRevision(
        createInitialRevision({
          [field]: true,
        }),
      );
    },
  );

  it.each([
    "id",
    "userId",
    "goalId",
    "revision",
    "previousRevision",
    "operationId",
    "effectiveDateKey",
    "createdAt",
    "type",
    "configuration",
  ])(
    "requires the root field %s",
    (field) => {
      const revision = createInitialRevision();

      delete revision[field];

      expectInvalidRevision(
        revision,
        [field],
      );
    },
  );

  it("reports multiple invalid metadata fields", () => {
    const result =
      goalPlanningRevisionSchema.safeParse(
        createInitialRevision({
          userId: "",
          goalId: "parent/child",
          operationId: null,
          effectiveDateKey: "2026-02-30",
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      const paths = result.error.issues.map(
        (issue) => issue.path,
      );

      expect(paths).toContainEqual(["userId"]);
      expect(paths).toContainEqual(["goalId"]);
      expect(paths).toContainEqual(["operationId"]);
      expect(paths).toContainEqual(["effectiveDateKey"]);
    }
  });
});

/* =========================================================
   Planning configuration document boundaries
   ========================================================= */

describe("Planning revision configuration boundaries", () => {
  it.each([
    { label: "null", value: null },
    { label: "undefined", value: undefined },
    { label: "empty object", value: {} },
    { label: "empty array", value: [] },
    { label: "nonempty array", value: [1, 2] },
    { label: "string", value: "weekly" },
    { label: "number", value: 123 },
    { label: "boolean", value: true },
  ])(
    "rejects a $label configuration",
    ({ value }) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: value,
        }),
      );
    },
  );

  it.each([
    { label: "unsupported", value: "biweekly" },
    { label: "incorrect capitalization", value: "Weekly" },
    { label: "empty", value: "" },
    { label: "null", value: null },
    { label: "number", value: 1 },
    { label: "missing", value: undefined },
  ])(
    "rejects a $label planning discriminator",
    ({ value }) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...weeklyConfiguration,
            type: value,
          },
        }),
        ["configuration", "type"],
      );
    },
  );

  it.each(planningConfigurations)(
    "rejects unknown fields in $type planning",
    (configuration) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...configuration,
            unexpected: true,
          },
        }),
        ["configuration"],
      );
    },
  );
});

/* =========================================================
   Open-ended planning integration
   ========================================================= */

describe("Open-ended planning revision integration", () => {
  it("accepts planning without any dates", () => {
    const revision = createInitialRevision({
      configuration: openEndedConfiguration,
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts an independent planned start date", () => {
    const revision = createInitialRevision({
      configuration: {
        ...openEndedConfiguration,
        plannedStartDate: "2026-12-07",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts an independent target date", () => {
    const revision = createInitialRevision({
      configuration: {
        ...openEndedConfiguration,
        targetDate: "2027-12-31",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it.each([
    "periodStartDate",
    "periodEndDate",
    "weekStartsOn",
  ])(
    "rejects the unsupported field %s",
    (field) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...openEndedConfiguration,
            [field]: "2026-12-07",
          },
        }),
        ["configuration"],
      );
    },
  );
});

/* =========================================================
   Daily planning integration
   ========================================================= */

describe("Daily planning revision integration", () => {
  it.each([
    "0001-01-01",
    "2000-02-29",
    "2028-02-29",
    "2026-12-31",
    "9999-12-31",
  ])(
    "accepts the single-day period %s",
    (dateKey) => {
      const revision = createInitialRevision({
        configuration: {
          ...dailyConfiguration,
          periodStartDate: dateKey,
          periodEndDate: dateKey,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    "2026-12-06",
    "2026-12-08",
    "2027-01-01",
  ])(
    "rejects the incorrect period ending %s",
    (periodEndDate) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...dailyConfiguration,
            periodEndDate,
          },
        }),
        ["configuration", "periodEndDate"],
      );
    },
  );
});

/* =========================================================
   Weekly planning integration
   ========================================================= */

describe("Weekly planning revision integration", () => {
  it.each([
    {
      weekStartsOn: "sunday",
      periodStartDate: "2026-12-06",
      periodEndDate: "2026-12-12",
    },
    {
      weekStartsOn: "monday",
      periodStartDate: "2026-12-07",
      periodEndDate: "2026-12-13",
    },
    {
      weekStartsOn: "tuesday",
      periodStartDate: "2026-12-08",
      periodEndDate: "2026-12-14",
    },
    {
      weekStartsOn: "wednesday",
      periodStartDate: "2026-12-09",
      periodEndDate: "2026-12-15",
    },
    {
      weekStartsOn: "thursday",
      periodStartDate: "2026-12-10",
      periodEndDate: "2026-12-16",
    },
    {
      weekStartsOn: "friday",
      periodStartDate: "2026-12-11",
      periodEndDate: "2026-12-17",
    },
    {
      weekStartsOn: "saturday",
      periodStartDate: "2026-12-12",
      periodEndDate: "2026-12-18",
    },
  ])(
    "preserves a $weekStartsOn-first week",
    (period) => {
      const revision = createInitialRevision({
        configuration: {
          ...weeklyConfiguration,
          ...period,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    {
      periodStartDate: "2026-11-30",
      periodEndDate: "2026-12-06",
    },
    {
      periodStartDate: "2026-12-28",
      periodEndDate: "2027-01-03",
    },
    {
      periodStartDate: "2028-02-28",
      periodEndDate: "2028-03-05",
    },
    {
      periodStartDate: "2026-03-23",
      periodEndDate: "2026-03-29",
    },
  ])(
    "accepts calendar boundary $periodStartDate through $periodEndDate",
    (period) => {
      const revision = createInitialRevision({
        configuration: {
          ...weeklyConfiguration,
          ...period,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    "2026-12-12",
    "2026-12-14",
    "2026-12-20",
  ])(
    "rejects an incorrect week ending %s",
    (periodEndDate) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...weeklyConfiguration,
            periodEndDate,
          },
        }),
        ["configuration", "periodEndDate"],
      );
    },
  );

  it("rejects a mismatched starting weekday", () => {
    expectInvalidRevision(
      createInitialRevision({
        configuration: {
          ...weeklyConfiguration,
          weekStartsOn: "sunday",
        },
      }),
      ["configuration", "periodStartDate"],
    );
  });

  it.each([
    { label: "missing", value: undefined },
    { label: "null", value: null },
    { label: "unsupported", value: "holiday" },
    { label: "capitalized", value: "Monday" },
  ])(
    "rejects a $label week start preference",
    ({ value }) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...weeklyConfiguration,
            weekStartsOn: value,
          },
        }),
        ["configuration", "weekStartsOn"],
      );
    },
  );
});

/* =========================================================
   Monthly planning integration
   ========================================================= */

describe("Monthly planning revision integration", () => {
  it.each([
    ["2026-01-01", "2026-01-31"],
    ["2026-02-01", "2026-02-28"],
    ["2028-02-01", "2028-02-29"],
    ["1900-02-01", "1900-02-28"],
    ["2000-02-01", "2000-02-29"],
    ["2026-04-01", "2026-04-30"],
    ["9999-12-01", "9999-12-31"],
  ])(
    "accepts the complete month %s through %s",
    (periodStartDate, periodEndDate) => {
      const revision = createInitialRevision({
        configuration: {
          ...monthlyConfiguration,
          periodStartDate,
          periodEndDate,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    ["2026-12-02", "2026-12-31"],
    ["2026-12-01", "2026-12-30"],
    ["2026-11-01", "2026-12-31"],
    ["2026-12-01", "2027-01-31"],
    ["2028-02-01", "2028-02-28"],
    ["2026-02-01", "2026-02-29"],
  ])(
    "rejects the invalid month %s through %s",
    (periodStartDate, periodEndDate) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...monthlyConfiguration,
            periodStartDate,
            periodEndDate,
          },
        }),
        ["configuration", "periodEndDate"],
      );
    },
  );
});

/* =========================================================
   Quarterly planning integration
   ========================================================= */

describe("Quarterly planning revision integration", () => {
  it.each([
    ["2026-01-01", "2026-03-31"],
    ["2026-04-01", "2026-06-30"],
    ["2026-07-01", "2026-09-30"],
    ["2026-10-01", "2026-12-31"],
    ["2028-01-01", "2028-03-31"],
  ])(
    "accepts the calendar quarter %s through %s",
    (periodStartDate, periodEndDate) => {
      const revision = createInitialRevision({
        configuration: {
          ...quarterlyConfiguration,
          periodStartDate,
          periodEndDate,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    ["2026-02-01", "2026-04-30"],
    ["2026-11-01", "2027-01-31"],
    ["2026-10-02", "2026-12-31"],
    ["2026-10-01", "2026-12-30"],
    ["2026-10-01", "2026-11-30"],
    ["2026-10-01", "2027-01-31"],
  ])(
    "rejects the invalid quarter %s through %s",
    (periodStartDate, periodEndDate) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...quarterlyConfiguration,
            periodStartDate,
            periodEndDate,
          },
        }),
        ["configuration", "periodEndDate"],
      );
    },
  );
});

/* =========================================================
   Annual planning integration
   ========================================================= */

describe("Annual planning revision integration", () => {
  it.each([
    "0001",
    "1900",
    "2000",
    "2026",
    "2028",
    "9999",
  ])(
    "accepts the complete calendar year %s",
    (year) => {
      const revision = createInitialRevision({
        configuration: {
          ...annualConfiguration,
          periodStartDate: `${year}-01-01`,
          periodEndDate: `${year}-12-31`,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    ["2026-01-02", "2026-12-31"],
    ["2026-01-01", "2026-12-30"],
    ["2026-01-01", "2027-01-31"],
    ["2026-01-01", "2027-12-31"],
  ])(
    "rejects the invalid annual period %s through %s",
    (periodStartDate, periodEndDate) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...annualConfiguration,
            periodStartDate,
            periodEndDate,
          },
        }),
        ["configuration", "periodEndDate"],
      );
    },
  );
});

/* =========================================================
   Multi-year planning integration
   ========================================================= */

describe("Multi-year planning revision integration", () => {
  it.each([
    ["0001-01-01", "0002-12-31"],
    ["2026-01-01", "2027-12-31"],
    ["2026-01-01", "2028-12-31"],
    ["2026-01-01", "2036-12-31"],
    ["9998-01-01", "9999-12-31"],
  ])(
    "accepts the multi-year period %s through %s",
    (periodStartDate, periodEndDate) => {
      const revision = createInitialRevision({
        configuration: {
          ...multiYearConfiguration,
          periodStartDate,
          periodEndDate,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it.each([
    ["2026-01-01", "2026-12-31"],
    ["2026-01-02", "2028-12-31"],
    ["2026-01-01", "2028-12-30"],
    ["2026-06-01", "2028-05-31"],
  ])(
    "rejects the invalid multi-year period %s through %s",
    (periodStartDate, periodEndDate) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...multiYearConfiguration,
            periodStartDate,
            periodEndDate,
          },
        }),
        ["configuration", "periodEndDate"],
      );
    },
  );
});

/* =========================================================
   Custom planning integration
   ========================================================= */

describe("Custom planning revision integration", () => {
  it.each([
    ["2026-12-07", "2026-12-07"],
    ["2026-12-07", "2027-03-15"],
    ["2028-02-28", "2028-03-01"],
    ["2020-01-01", "2030-12-31"],
    ["0001-01-01", "9999-12-31"],
  ])(
    "accepts the custom period %s through %s",
    (periodStartDate, periodEndDate) => {
      const revision = createInitialRevision({
        configuration: {
          ...customConfiguration,
          periodStartDate,
          periodEndDate,
        },
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it("rejects reversed custom period boundaries", () => {
    expectInvalidRevision(
      createInitialRevision({
        configuration: {
          ...customConfiguration,
          periodStartDate: "2027-01-01",
          periodEndDate: "2026-12-31",
        },
      }),
      ["configuration", "periodEndDate"],
    );
  });
});

/* =========================================================
   Shared bounded planning requirements
   ========================================================= */

describe("Bounded planning revision requirements", () => {
  describe.each([
    dailyConfiguration,
    weeklyConfiguration,
    monthlyConfiguration,
    quarterlyConfiguration,
    annualConfiguration,
    multiYearConfiguration,
    customConfiguration,
  ])("$type", (configuration) => {
    it.each([
      "periodStartDate",
      "periodEndDate",
    ])(
      "requires %s",
      (field) => {
        expectInvalidRevision(
          createInitialRevision({
            configuration: {
              ...configuration,
              [field]: undefined,
            },
          }),
          ["configuration", field],
        );
      },
    );

    it.each([
      "periodStartDate",
      "periodEndDate",
    ])(
      "rejects an invalid calendar date in %s",
      (field) => {
        expectInvalidRevision(
          createInitialRevision({
            configuration: {
              ...configuration,
              [field]: "2026-02-30",
            },
          }),
          ["configuration", field],
        );
      },
    );

    it("rejects reversed period boundaries", () => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...configuration,
            periodStartDate: "2027-01-01",
            periodEndDate: "2026-01-01",
          },
        }),
        ["configuration", "periodEndDate"],
      );
    });
  });
});

/* =========================================================
   Planned date relationship integration
   ========================================================= */

describe("Planning revision planned date relationships", () => {
  describe.each(planningConfigurations)(
    "$type",
    (configuration) => {
      it("accepts omitted planned dates", () => {
        const revision = createInitialRevision({
          configuration,
        });

        expect(
          goalPlanningRevisionSchema.parse(revision),
        ).toEqual(revision);
      });

      it("accepts ordered planned dates", () => {
        const revision = createInitialRevision({
          configuration: {
            ...configuration,
            plannedStartDate: "2026-12-07",
            targetDate: "2027-01-01",
          },
        });

        expect(
          goalPlanningRevisionSchema.parse(revision),
        ).toEqual(revision);
      });

      it("accepts matching planned dates", () => {
        const revision = createInitialRevision({
          configuration: {
            ...configuration,
            plannedStartDate: "2026-12-07",
            targetDate: "2026-12-07",
          },
        });

        expect(
          goalPlanningRevisionSchema.parse(revision),
        ).toEqual(revision);
      });

      it("rejects a target preceding the planned start", () => {
        expectInvalidRevision(
          createInitialRevision({
            configuration: {
              ...configuration,
              plannedStartDate: "2026-12-08",
              targetDate: "2026-12-07",
            },
          }),
          ["configuration", "targetDate"],
        );
      });

      it.each([
        "plannedStartDate",
        "targetDate",
      ])(
        "rejects an invalid calendar date in %s",
        (field) => {
          expectInvalidRevision(
            createInitialRevision({
              configuration: {
                ...configuration,
                [field]: "2026-02-30",
              },
            }),
            ["configuration", field],
          );
        },
      );

      it.each([
        "plannedStartDate",
        "targetDate",
      ])(
        "rejects null in %s",
        (field) => {
          expectInvalidRevision(
            createInitialRevision({
              configuration: {
                ...configuration,
                [field]: null,
              },
            }),
            ["configuration", field],
          );
        },
      );
    },
  );
});

/* =========================================================
   Linear pacing integration
   ========================================================= */

describe("Planning revision linear pacing preferences", () => {
  describe.each(planningConfigurations)(
    "$type",
    (configuration) => {
      it.each([true, false])(
        "preserves the pacing preference %s",
        (linearPacingEnabled) => {
          const revision = createInitialRevision({
            configuration: {
              ...configuration,
              linearPacingEnabled,
            },
          });

          expect(
            goalPlanningRevisionSchema.parse(revision),
          ).toEqual(revision);
        },
      );

      it.each([
        { label: "missing", value: undefined },
        { label: "null", value: null },
        { label: "string", value: "true" },
        { label: "numeric true", value: 1 },
        { label: "numeric false", value: 0 },
      ])(
        "rejects a $label pacing preference",
        ({ value }) => {
          expectInvalidRevision(
            createInitialRevision({
              configuration: {
                ...configuration,
                linearPacingEnabled: value,
              },
            }),
            ["configuration", "linearPacingEnabled"],
          );
        },
      );
    },
  );
});

/* =========================================================
   Strict nested configuration boundaries
   ========================================================= */

describe("Planning revision nested configuration fields", () => {
  it.each([
    "revision",
    "previousRevision",
    "planningRevision",
    "measurementRevision",
    "configurationRevision",
    "structuralVersion",
    "historyVersion",
    "operationId",
    "createdAt",
    "updatedAt",
    "completionDateKey",
    "effectiveDateKey",
    "userId",
    "goalId",
  ])(
    "rejects the authoritative field %s inside planning",
    (field) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...monthlyConfiguration,
            [field]: true,
          },
        }),
        ["configuration"],
      );
    },
  );

  it.each(
    planningConfigurations.filter(
      (configuration) =>
        configuration.type !== "weekly",
    ),
  )(
    "rejects week start preferences in $type planning",
    (configuration) => {
      expectInvalidRevision(
        createInitialRevision({
          configuration: {
            ...configuration,
            weekStartsOn: "monday",
          },
        }),
        ["configuration"],
      );
    },
  );
});

/* =========================================================
   Multiple nested validation issues
   ========================================================= */

describe("Planning revision nested validation reporting", () => {
  it("reports multiple invalid planning relationships", () => {
    const result =
      goalPlanningRevisionSchema.safeParse(
        createInitialRevision({
          configuration: {
            ...weeklyConfiguration,

            weekStartsOn: "sunday",

            periodEndDate: "2026-12-14",

            plannedStartDate: "2027-01-01",
            targetDate: "2026-12-31",
          },
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      const paths = result.error.issues.map(
        (issue) => issue.path,
      );

      expect(paths).toContainEqual([
        "configuration",
        "periodStartDate",
      ]);

      expect(paths).toContainEqual([
        "configuration",
        "periodEndDate",
      ]);

      expect(paths).toContainEqual([
        "configuration",
        "targetDate",
      ]);
    }
  });

  it("reports invalid revision sequencing and planning relationships", () => {
    const result =
      goalPlanningRevisionSchema.safeParse(
        createSubsequentRevision({
          previousRevision: 2,

          configuration: {
            ...monthlyConfiguration,
            plannedStartDate: "2027-01-01",
            targetDate: "2026-12-31",
          },
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      const paths = result.error.issues.map(
        (issue) => issue.path,
      );

      expect(paths).toContainEqual([
        "previousRevision",
      ]);

      expect(paths).toContainEqual([
        "configuration",
        "targetDate",
      ]);
    }
  });
});

/* =========================================================
   Historical deadline changes
   ========================================================= */

describe("Historical planning deadline changes", () => {
  it.each([
    {
      label: "extended deadline",
      targetDate: "2027-03-31",
    },
    {
      label: "shortened deadline",
      targetDate: "2026-12-15",
    },
    {
      label: "unchanged deadline",
      targetDate: "2026-12-31",
    },
  ])(
    "accepts a subsequent revision with an $label",
    ({ targetDate }) => {
      const original =
        goalPlanningRevisionSchema.parse(
          createInitialRevision({
            configuration: {
              ...monthlyConfiguration,
              plannedStartDate: "2026-12-01",
              targetDate: "2026-12-31",
            },
          }),
        );

      const revised =
        goalPlanningRevisionSchema.parse(
          createSubsequentRevision({
            configuration: {
              ...monthlyConfiguration,
              plannedStartDate: "2026-12-01",
              targetDate,
            },
          }),
        );

      expect(original.configuration.targetDate).toBe(
        "2026-12-31",
      );

      expect(revised.configuration.targetDate).toBe(
        targetDate,
      );

      expect(original.revision).toBe(1);
      expect(revised.revision).toBe(2);
      expect(revised.previousRevision).toBe(1);
    },
  );

  it("accepts a revision that removes a deadline", () => {
    const original =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration: {
            ...openEndedConfiguration,
            targetDate: "2026-12-31",
          },
        }),
      );

    const revised =
      goalPlanningRevisionSchema.parse(
        createSubsequentRevision({
          configuration: openEndedConfiguration,
        }),
      );

    expect(original.configuration.targetDate).toBe(
      "2026-12-31",
    );

    expect(revised.configuration).not.toHaveProperty(
      "targetDate",
    );
  });

  it("accepts a revision that introduces a deadline", () => {
    const original =
      goalPlanningRevisionSchema.parse(
        createInitialRevision(),
      );

    const revised =
      goalPlanningRevisionSchema.parse(
        createSubsequentRevision({
          configuration: {
            ...openEndedConfiguration,
            targetDate: "2027-06-30",
          },
        }),
      );

    expect(original.configuration).not.toHaveProperty(
      "targetDate",
    );

    expect(revised.configuration.targetDate).toBe(
      "2027-06-30",
    );
  });

  it("accepts a revision that changes the planned start date", () => {
    const original =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration: {
            ...monthlyConfiguration,
            plannedStartDate: "2026-12-01",
          },
        }),
      );

    const revised =
      goalPlanningRevisionSchema.parse(
        createSubsequentRevision({
          configuration: {
            ...monthlyConfiguration,
            plannedStartDate: "2026-12-15",
          },
        }),
      );

    expect(
      original.configuration.plannedStartDate,
    ).toBe("2026-12-01");

    expect(
      revised.configuration.plannedStartDate,
    ).toBe("2026-12-15");
  });
});

/* =========================================================
   Planning type changes
   ========================================================= */

describe("Historical planning type changes", () => {
  describe.each(planningConfigurations)(
    "original $type planning",
    (originalConfiguration) => {
      it.each(planningConfigurations)(
        "accepts a subsequent $type configuration",
        (revisedConfiguration) => {
          const original =
            goalPlanningRevisionSchema.parse(
              createInitialRevision({
                configuration: originalConfiguration,
              }),
            );

          const revised =
            goalPlanningRevisionSchema.parse(
              createSubsequentRevision({
                configuration: revisedConfiguration,
              }),
            );

          expect(original.configuration).toEqual(
            originalConfiguration,
          );

          expect(revised.configuration).toEqual(
            revisedConfiguration,
          );

          expect(original.goalId).toBe(revised.goalId);

          expect(original.userId).toBe(revised.userId);

          expect(original.id).not.toBe(revised.id);

          expect(original.operationId).not.toBe(
            revised.operationId,
          );

          expect(revised.previousRevision).toBe(
            original.revision,
          );
        },
      );
    },
  );
});

/* =========================================================
   Historical regional preferences
   ========================================================= */

describe("Historical planning regional preferences", () => {
  it("preserves the original weekly boundaries when the week preference changes", () => {
    const original =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration: weeklyConfiguration,
        }),
      );

    const revised =
      goalPlanningRevisionSchema.parse(
        createSubsequentRevision({
          configuration: {
            ...weeklyConfiguration,
            weekStartsOn: "sunday",
            periodStartDate: "2026-12-06",
            periodEndDate: "2026-12-12",
          },
        }),
      );

    expect(original.configuration).toEqual(
      weeklyConfiguration,
    );

    expect(revised.configuration).toEqual({
      ...weeklyConfiguration,
      weekStartsOn: "sunday",
      periodStartDate: "2026-12-06",
      periodEndDate: "2026-12-12",
    });
  });

  it("rejects a changed week preference without matching boundaries", () => {
    expectInvalidRevision(
      createSubsequentRevision({
        configuration: {
          ...weeklyConfiguration,
          weekStartsOn: "sunday",
        },
      }),
      ["configuration", "periodStartDate"],
    );
  });

  it("does not require current regional preference metadata", () => {
    const revision = createInitialRevision({
      configuration: weeklyConfiguration,
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });
});

/* =========================================================
   Historical pacing preferences
   ========================================================= */

describe("Historical planning pacing preferences", () => {
  it.each([
    {
      originalPreference: false,
      revisedPreference: true,
    },
    {
      originalPreference: true,
      revisedPreference: false,
    },
  ])(
    "preserves pacing changes from $originalPreference to $revisedPreference",
    ({
      originalPreference,
      revisedPreference,
    }) => {
      const original =
        goalPlanningRevisionSchema.parse(
          createInitialRevision({
            configuration: {
              ...monthlyConfiguration,
              linearPacingEnabled: originalPreference,
            },
          }),
        );

      const revised =
        goalPlanningRevisionSchema.parse(
          createSubsequentRevision({
            configuration: {
              ...monthlyConfiguration,
              linearPacingEnabled: revisedPreference,
            },
          }),
        );

      expect(
        original.configuration.linearPacingEnabled,
      ).toBe(originalPreference);

      expect(
        revised.configuration.linearPacingEnabled,
      ).toBe(revisedPreference);
    },
  );
});

/* =========================================================
   Independent historical dates
   ========================================================= */

describe("Independent historical planning dates", () => {
  it("accepts a historical planning period", () => {
    const revision = createInitialRevision({
      configuration: {
        ...annualConfiguration,
        periodStartDate: "2020-01-01",
        periodEndDate: "2020-12-31",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts a future planning period", () => {
    const revision = createInitialRevision({
      configuration: {
        ...annualConfiguration,
        periodStartDate: "2030-01-01",
        periodEndDate: "2030-12-31",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it.each([
    "2026-11-01",
    "2026-12-15",
    "2027-01-01",
  ])(
    "accepts effective date %s independently of planning boundaries",
    (effectiveDateKey) => {
      const revision = createInitialRevision({
        effectiveDateKey,
        configuration: monthlyConfiguration,
      });

      expect(
        goalPlanningRevisionSchema.parse(revision),
      ).toEqual(revision);
    },
  );

  it("accepts a planned start before the planning period", () => {
    const revision = createInitialRevision({
      configuration: {
        ...monthlyConfiguration,
        plannedStartDate: "2026-11-15",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts a target after the planning period", () => {
    const revision = createInitialRevision({
      configuration: {
        ...monthlyConfiguration,
        targetDate: "2027-01-15",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts a target before the planning period", () => {
    const revision = createInitialRevision({
      configuration: {
        ...monthlyConfiguration,
        targetDate: "2026-11-30",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts a planned start after the planning period", () => {
    const revision = createInitialRevision({
      configuration: {
        ...monthlyConfiguration,
        plannedStartDate: "2027-01-01",
      },
    });

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);
  });
});

/* =========================================================
   Historical snapshot independence
   ========================================================= */

describe("Planning revision snapshot independence", () => {
  it("does not mutate frozen revision inputs", () => {
    const configuration = Object.freeze({
      ...monthlyConfiguration,
      targetDate: "2026-12-31",
    });

    const revision = Object.freeze(
      createInitialRevision({
        configuration,
      }),
    );

    expect(
      goalPlanningRevisionSchema.parse(revision),
    ).toEqual(revision);

    expect(revision.configuration).toBe(configuration);

    expect(configuration.targetDate).toBe(
      "2026-12-31",
    );
  });

  it("does not mutate invalid frozen inputs", () => {
    const configuration = Object.freeze({
      ...weeklyConfiguration,
      weekStartsOn: "sunday",
    });

    const revision = Object.freeze(
      createInitialRevision({
        configuration,
      }),
    );

    expectInvalidRevision(
      revision,
      ["configuration", "periodStartDate"],
    );

    expect(configuration.weekStartsOn).toBe("sunday");

    expect(configuration.periodStartDate).toBe(
      "2026-12-07",
    );
  });

  it("produces a separate revision object", () => {
    const input = createInitialRevision();

    const parsed =
      goalPlanningRevisionSchema.parse(input);

    expect(parsed).toEqual(input);
    expect(parsed).not.toBe(input);
  });

  it("produces a separate planning configuration object", () => {
    const configuration = {
      ...monthlyConfiguration,
    };

    const parsed =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration,
        }),
      );

    expect(parsed.configuration).toEqual(configuration);

    expect(parsed.configuration).not.toBe(configuration);
  });

  it("preserves a parsed snapshot when the original input changes", () => {
    const configuration = {
      ...monthlyConfiguration,
      targetDate: "2026-12-31",
    };

    const parsed =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration,
        }),
      );

    configuration.targetDate = "2027-03-31";

    expect(parsed.configuration.targetDate).toBe(
      "2026-12-31",
    );
  });

  it("does not mutate the original input when the parsed snapshot changes", () => {
    const configuration = {
      ...monthlyConfiguration,
      targetDate: "2026-12-31",
    };

    const parsed =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration,
        }),
      );

    parsed.configuration.targetDate = "2027-03-31";

    expect(configuration.targetDate).toBe(
      "2026-12-31",
    );
  });

  it("produces independent snapshots from a shared configuration", () => {
    const configuration = {
      ...monthlyConfiguration,
      targetDate: "2026-12-31",
    };

    const original =
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration,
        }),
      );

    const revised =
      goalPlanningRevisionSchema.parse(
        createSubsequentRevision({
          configuration,
        }),
      );

    revised.configuration.targetDate = "2027-03-31";

    expect(original.configuration.targetDate).toBe(
      "2026-12-31",
    );

    expect(configuration.targetDate).toBe(
      "2026-12-31",
    );

    expect(original.configuration).not.toBe(
      revised.configuration,
    );
  });
});

/* =========================================================
   Serialization compatibility
   ========================================================= */

describe("Planning revision serialization compatibility", () => {
  it.each(planningConfigurations)(
    "preserves $type planning through a JSON round trip",
    (configuration) => {
      const original =
        goalPlanningRevisionSchema.parse(
          createInitialRevision({
            configuration,
          }),
        );

      const restored: unknown = JSON.parse(
        JSON.stringify(original),
      );

      expect(
        goalPlanningRevisionSchema.parse(restored),
      ).toEqual(original);
    },
  );

  it("preserves optional revision metadata through serialization", () => {
    const original =
      goalPlanningRevisionSchema.parse(
        createSubsequentRevision({
          reasonId: "deadline-extension",
          configuration: {
            ...monthlyConfiguration,
            plannedStartDate: "2026-12-01",
            targetDate: "2027-01-31",
          },
        }),
      );

    const restored: unknown = JSON.parse(
      JSON.stringify(original),
    );

    expect(
      goalPlanningRevisionSchema.parse(restored),
    ).toEqual(original);
  });

  it("preserves the initial null predecessor through serialization", () => {
    const original =
      goalPlanningRevisionSchema.parse(
        createInitialRevision(),
      );

    const restored: unknown = JSON.parse(
      JSON.stringify(original),
    );

    const parsed =
      goalPlanningRevisionSchema.parse(restored);

    expect(parsed.previousRevision).toBeNull();

    expect(parsed).toEqual(original);
  });
});

/* =========================================================
   Effective date and creation timestamp independence
   ========================================================= */

describe("planning revision effective date independence", () => {
  const dateRelationships = [
    {
      label: "effective date precedes creation",
      effectiveDateKey: "2026-12-01",
      createdAt: "2026-12-07T10:00:00.000Z",
    },
    {
      label: "effective date matches creation date",
      effectiveDateKey: "2026-12-07",
      createdAt: "2026-12-07T10:00:00.000Z",
    },
    {
      label: "effective date follows creation",
      effectiveDateKey: "2026-12-15",
      createdAt: "2026-12-07T10:00:00.000Z",
    },
    {
      label: "effective date precedes creation across years",
      effectiveDateKey: "2025-12-31",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      label: "effective date follows creation across years",
      effectiveDateKey: "2027-01-01",
      createdAt: "2026-12-31T23:59:59.999Z",
    },
    {
      label: "positive timezone offset crosses UTC date boundary",
      effectiveDateKey: "2026-12-07",
      createdAt: "2026-12-07T00:30:00+14:00",
    },
    {
      label: "negative timezone offset crosses UTC date boundary",
      effectiveDateKey: "2026-12-07",
      createdAt: "2026-12-07T23:30:00-12:00",
    },
    {
      label: "effective leap day precedes creation",
      effectiveDateKey: "2028-02-29",
      createdAt: "2028-03-01T00:00:00.000Z",
    },
    {
      label: "effective leap day follows creation",
      effectiveDateKey: "2028-02-29",
      createdAt: "2028-02-28T23:59:59.999Z",
    },
  ] as const;

  describe("initial revisions", () => {
    it.each(dateRelationships)(
      "accepts $label",
      ({ effectiveDateKey, createdAt }) => {
        const input = createInitialRevision({
          effectiveDateKey,
          createdAt,
        });

        const result =
          goalPlanningRevisionSchema.parse(input);

        expect(result.effectiveDateKey).toBe(
          effectiveDateKey,
        );

        expect(result.createdAt).toBe(createdAt);
      },
    );
  });

  describe("subsequent revisions", () => {
    it.each(dateRelationships)(
      "accepts $label",
      ({ effectiveDateKey, createdAt }) => {
        const input = createSubsequentRevision({
          effectiveDateKey,
          createdAt,
        });

        const result =
          goalPlanningRevisionSchema.parse(input);

        expect(result.effectiveDateKey).toBe(
          effectiveDateKey,
        );

        expect(result.createdAt).toBe(createdAt);

        expect(result.revision).toBe(2);
        expect(result.previousRevision).toBe(1);
      },
    );
  });

  describe("independent field validation", () => {
    it("rejects an invalid effective date with a valid creation timestamp", () => {
      expectInvalidRevision(
        createInitialRevision({
          effectiveDateKey: "2026-02-29",
          createdAt: "2026-03-01T10:00:00.000Z",
        }),
        ["effectiveDateKey"],
      );
    });

    it("rejects an invalid creation timestamp with a valid effective date", () => {
      expectInvalidRevision(
        createInitialRevision({
          effectiveDateKey: "2026-12-07",
          createdAt: "2026-12-07T25:00:00.000Z",
        }),
        ["createdAt"],
      );
    });

    it("reports both fields when both date values are invalid", () => {
      const result = goalPlanningRevisionSchema.safeParse(
        createInitialRevision({
          effectiveDateKey: "2026-02-30",
          createdAt: "invalid-timestamp",
        }),
      );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths = result.error.issues.map(
          (issue) => issue.path,
        );

        expect(paths).toContainEqual([
          "effectiveDateKey",
        ]);

        expect(paths).toContainEqual(["createdAt"]);
      }
    });
  });
});

/* =========================================================
   Extreme multi-year planning boundaries
   ========================================================= */

describe("planning revision extreme multi-year periods", () => {
  const validPeriods = [
    {
      label: "entire supported calendar range",
      periodStartDate: "0001-01-01",
      periodEndDate: "9999-12-31",
    },
    {
      label: "earliest possible two-year period",
      periodStartDate: "0001-01-01",
      periodEndDate: "0002-12-31",
    },
    {
      label: "latest possible two-year period",
      periodStartDate: "9998-01-01",
      periodEndDate: "9999-12-31",
    },
    {
      label: "period crossing the first century",
      periodStartDate: "0099-01-01",
      periodEndDate: "0100-12-31",
    },
    {
      label: "period crossing a non-leap century",
      periodStartDate: "1899-01-01",
      periodEndDate: "1901-12-31",
    },
    {
      label: "period crossing a leap century",
      periodStartDate: "1999-01-01",
      periodEndDate: "2001-12-31",
    },
    {
      label: "period crossing a millennium",
      periodStartDate: "0999-01-01",
      periodEndDate: "1001-12-31",
    },
  ] as const;

  describe("valid extreme periods", () => {
    it.each(validPeriods)(
      "accepts $label in an initial revision",
      ({ periodStartDate, periodEndDate }) => {
        const configuration = {
          ...multiYearConfiguration,
          periodStartDate,
          periodEndDate,
        };

        const result = goalPlanningRevisionSchema.parse(
          createInitialRevision({
            configuration,
          }),
        );

        expect(result.configuration).toEqual(
          configuration,
        );
      },
    );

    it.each(validPeriods)(
      "accepts $label in a subsequent revision",
      ({ periodStartDate, periodEndDate }) => {
        const configuration = {
          ...multiYearConfiguration,
          periodStartDate,
          periodEndDate,
        };

        const result = goalPlanningRevisionSchema.parse(
          createSubsequentRevision({
            configuration,
          }),
        );

        expect(result.configuration).toEqual(
          configuration,
        );

        expect(result.revision).toBe(2);
        expect(result.previousRevision).toBe(1);
      },
    );
  });

  describe("invalid extreme periods", () => {
    it.each([
      {
        label: "year zero",
        periodStartDate: "0000-01-01",
        periodEndDate: "9999-12-31",
        expectedField: "periodStartDate",
      },
      {
        label: "year beyond the supported range",
        periodStartDate: "0001-01-01",
        periodEndDate: "10000-12-31",
        expectedField: "periodEndDate",
      },
      {
        label: "earliest single calendar year",
        periodStartDate: "0001-01-01",
        periodEndDate: "0001-12-31",
        expectedField: "periodEndDate",
      },
      {
        label: "latest single calendar year",
        periodStartDate: "9999-01-01",
        periodEndDate: "9999-12-31",
        expectedField: "periodEndDate",
      },
      {
        label: "reversed maximum calendar boundaries",
        periodStartDate: "9999-01-01",
        periodEndDate: "0001-12-31",
        expectedField: "periodEndDate",
      },
    ])(
      "rejects $label",
      ({
        periodStartDate,
        periodEndDate,
        expectedField,
      }) => {
        expectInvalidRevision(
          createInitialRevision({
            configuration: {
              ...multiYearConfiguration,
              periodStartDate,
              periodEndDate,
            },
          }),
          ["configuration", expectedField],
        );
      },
    );
  });

  describe("maximum duration with optional planning fields", () => {
    it("preserves planned dates across the entire supported calendar range", () => {
      const configuration = {
        ...multiYearConfiguration,
        periodStartDate: "0001-01-01",
        periodEndDate: "9999-12-31",
        plannedStartDate: "0001-01-01",
        targetDate: "9999-12-31",
      };

      const result = goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration,
        }),
      );

      expect(result.configuration).toEqual(
        configuration,
      );
    });

    it.each([true, false])(
      "preserves linear pacing preference %s for the maximum duration",
      (linearPacingEnabled) => {
        const configuration = {
          ...multiYearConfiguration,
          periodStartDate: "0001-01-01",
          periodEndDate: "9999-12-31",
          linearPacingEnabled,
        };

        const result = goalPlanningRevisionSchema.parse(
          createInitialRevision({
            configuration,
          }),
        );

        expect(result.configuration).toEqual(
          configuration,
        );
      },
    );

    it("preserves the maximum duration through JSON serialization", () => {
      const original = goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration: {
            ...multiYearConfiguration,
            periodStartDate: "0001-01-01",
            periodEndDate: "9999-12-31",
          },
        }),
      );

      const serialized = JSON.stringify(original);
      const restored = goalPlanningRevisionSchema.parse(
        JSON.parse(serialized),
      );

      expect(restored).toEqual(original);
      expect(restored).not.toBe(original);

      expect(restored.configuration).not.toBe(
        original.configuration,
      );
    });
  });
});

/* =========================================================
   Multi-revision historical snapshot preservation
   ========================================================= */

describe("multi-revision planning snapshot preservation", () => {
  function createRevisionSequence(
    configurations: readonly GoalPlanningConfig[],
  ) {
    return configurations.map((configuration, index) =>
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          id: `planning-revision-${index + 1}`,
          operationId: `operation-${index + 1}`,
          revision: index + 1,
          previousRevision: index === 0 ? null : index,
          configuration,
        }),
      ),
    );
  }

  it("preserves every planning type across eight consecutive revisions", () => {
    const revisions = createRevisionSequence(
      planningConfigurations,
    );

    expect(revisions).toHaveLength(8);

    revisions.forEach((revision, index) => {
      expect(revision.revision).toBe(index + 1);

      expect(revision.previousRevision).toBe(
        index === 0 ? null : index,
      );

      expect(revision.configuration).toEqual(
        planningConfigurations[index],
      );

      expect(revision.configuration).not.toBe(
        planningConfigurations[index],
      );
    });
  });

  it("preserves earlier deadlines through repeated deadline changes", () => {
    const configurations = [
      {
        ...openEndedConfiguration,
        targetDate: "2026-12-31",
      },
      {
        ...openEndedConfiguration,
        targetDate: "2027-01-31",
      },
      {
        ...openEndedConfiguration,
        targetDate: "2026-12-20",
      },
      {
        ...openEndedConfiguration,
      },
      {
        ...openEndedConfiguration,
        targetDate: "2027-03-31",
      },
    ] satisfies GoalPlanningConfig[];

    const revisions = createRevisionSequence(
      configurations,
    );

    expect(
      revisions.map(
        (revision) => revision.configuration.targetDate,
      ),
    ).toEqual([
      "2026-12-31",
      "2027-01-31",
      "2026-12-20",
      undefined,
      "2027-03-31",
    ]);
  });

  it("preserves regional week preferences across multiple changes", () => {
    const configurations = [
      {
        ...weeklyConfiguration,
        weekStartsOn: "monday",
        periodStartDate: "2026-12-07",
        periodEndDate: "2026-12-13",
      },
      {
        ...weeklyConfiguration,
        weekStartsOn: "sunday",
        periodStartDate: "2026-12-06",
        periodEndDate: "2026-12-12",
      },
      {
        ...weeklyConfiguration,
        weekStartsOn: "saturday",
        periodStartDate: "2026-12-05",
        periodEndDate: "2026-12-11",
      },
      {
        ...weeklyConfiguration,
        weekStartsOn: "monday",
        periodStartDate: "2026-12-14",
        periodEndDate: "2026-12-20",
      },
    ] satisfies GoalPlanningConfig[];

    const revisions = createRevisionSequence(
      configurations,
    );

    revisions.forEach((revision, index) => {
      expect(revision.configuration).toEqual(
        configurations[index],
      );
    });
  });

  it("preserves pacing preferences across repeated changes", () => {
    const preferences = [
      false,
      true,
      false,
      true,
      false,
    ];

    const configurations = preferences.map(
      (linearPacingEnabled) => ({
        ...openEndedConfiguration,
        linearPacingEnabled,
      }),
    );

    const revisions = createRevisionSequence(
      configurations,
    );

    expect(
      revisions.map(
        (revision) =>
          revision.configuration.linearPacingEnabled,
      ),
    ).toEqual(preferences);
  });

  it("creates independent snapshots from a repeatedly modified input object", () => {
    const configuration = {
      ...openEndedConfiguration,
      targetDate: "2026-12-31",
    };

    const revisions = [
      goalPlanningRevisionSchema.parse(
        createInitialRevision({
          configuration,
        }),
      ),
    ];

    const targetDates = [
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ];

    targetDates.forEach((targetDate, index) => {
      configuration.targetDate = targetDate;

      revisions.push(
        goalPlanningRevisionSchema.parse(
          createSubsequentRevision({
            id: `planning-revision-${index + 2}`,
            operationId: `operation-${index + 2}`,
            revision: index + 2,
            previousRevision: index + 1,
            configuration,
          }),
        ),
      );
    });

    configuration.targetDate = "2030-12-31";

    expect(
      revisions.map(
        (revision) => revision.configuration.targetDate,
      ),
    ).toEqual([
      "2026-12-31",
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
  });

  it("does not share configuration references between consecutive revisions", () => {
    const revisions = createRevisionSequence(
      Array.from(
        { length: 10 },
        () => openEndedConfiguration,
      ),
    );

    const configurations = revisions.map(
      (revision) => revision.configuration,
    );

    expect(new Set(configurations).size).toBe(10);

    expect(new Set(revisions).size).toBe(10);
  });

  it("does not modify earlier snapshots when a later parsed snapshot is mutated", () => {
    const revisions = createRevisionSequence([
      {
        ...openEndedConfiguration,
        targetDate: "2026-12-31",
      },
      {
        ...openEndedConfiguration,
        targetDate: "2027-01-31",
      },
      {
        ...openEndedConfiguration,
        targetDate: "2027-02-28",
      },
    ]);

    const earlierSnapshots = revisions
      .slice(0, 2)
      .map((revision) => JSON.stringify(revision));

    revisions[2].configuration.targetDate =
      "2030-12-31";

    revisions[2].configuration.linearPacingEnabled =
      true;

    expect(
      revisions
        .slice(0, 2)
        .map((revision) => JSON.stringify(revision)),
    ).toEqual(earlierSnapshots);

    expect(
      revisions[2].configuration.targetDate,
    ).toBe("2030-12-31");
  });

  it("preserves earlier snapshots when a subsequent revision fails validation", () => {
    const revisions = createRevisionSequence([
      dailyConfiguration,
      weeklyConfiguration,
      monthlyConfiguration,
    ]);

    const originalSnapshots = JSON.stringify(
      revisions,
    );

    const invalidRevision =
      goalPlanningRevisionSchema.safeParse(
        createSubsequentRevision({
          id: "planning-revision-4",
          operationId: "operation-4",
          revision: 4,
          previousRevision: 3,
          configuration: {
            ...weeklyConfiguration,
            periodEndDate: "2026-12-31",
          },
        }),
      );

    expect(invalidRevision.success).toBe(false);

    expect(JSON.stringify(revisions)).toBe(
      originalSnapshots,
    );
  });

  it("preserves a complete revision sequence through JSON serialization", () => {
    const revisions = createRevisionSequence(
      planningConfigurations,
    );

    const serialized = JSON.stringify(revisions);

    const restored =
      goalPlanningRevisionSchema
        .array()
        .parse(JSON.parse(serialized));

    expect(restored).toEqual(revisions);
    expect(restored).not.toBe(revisions);

    restored.forEach((revision, index) => {
      expect(revision).not.toBe(revisions[index]);

      expect(revision.configuration).not.toBe(
        revisions[index].configuration,
      );
    });
  });

  it("preserves one hundred independently parsed revision snapshots", () => {
    const configurations = Array.from(
      { length: 100 },
      (_, index) => ({
        ...openEndedConfiguration,
        linearPacingEnabled: index % 2 === 0,
      }),
    );

    const revisions = createRevisionSequence(
      configurations,
    );

    expect(revisions).toHaveLength(100);

    expect(
      new Set(
        revisions.map((revision) => revision.id),
      ).size,
    ).toBe(100);

    expect(
      new Set(
        revisions.map(
          (revision) => revision.operationId,
        ),
      ).size,
    ).toBe(100);

    expect(
      new Set(
        revisions.map(
          (revision) => revision.configuration,
        ),
      ).size,
    ).toBe(100);

    revisions.forEach((revision, index) => {
      expect(revision.revision).toBe(index + 1);

      expect(revision.previousRevision).toBe(
        index === 0 ? null : index,
      );

      expect(revision.configuration).toEqual(
        configurations[index],
      );
    });
  });
});