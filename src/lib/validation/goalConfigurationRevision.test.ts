import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GoalConfigurationRevision,
} from "@/types/goalRevision";

import type {
  GoalAssociations,
} from "@/types/goals";

import {
  goalConfigurationRevisionSchema,
} from "./goalConfigurationRevision";

/* =========================================================
   Fixtures
   ========================================================= */

const emptyAssociations = {
  visionIds: [],
  valueIds: [],
  aspirationIds: [],
  tags: [],
} satisfies GoalAssociations;

const populatedAssociations = {
  categoryId: "category-career",

  visionIds: [
    "vision-1",
    "vision-2",
  ],

  valueIds: [
    "value-1",
    "value-2",
  ],

  aspirationIds: [
    "aspiration-1",
    "aspiration-2",
  ],

  tags: [
    "Career",
    "Learning",
    "Personal Growth",
  ],
} satisfies GoalAssociations;

/* =========================================================
   Revision factories
   ========================================================= */

function createInitialRevision(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: "configuration-revision-1",

    userId: "user-1",
    goalId: "goal-1",

    revision: 1,
    previousRevision: null,

    operationId: "operation-1",

    effectiveDateKey: "2026-12-07",
    createdAt: "2026-12-07T10:00:00.000Z",

    type: "configuration",

    title: "Learn Albanian",

    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,

    associations: structuredClone(
      emptyAssociations,
    ),

    ...overrides,
  };
}

function createSubsequentRevision(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return createInitialRevision({
    id: "configuration-revision-2",

    revision: 2,
    previousRevision: 1,

    operationId: "operation-2",

    effectiveDateKey: "2026-12-08",
    createdAt: "2026-12-08T10:00:00.000Z",

    ...overrides,
  });
}

/* =========================================================
   Validation assertion helper
   ========================================================= */

function expectInvalidRevision(
  input: unknown,
  expectedPath?: readonly (string | number)[],
): void {
  const result =
    goalConfigurationRevisionSchema.safeParse(
      input,
    );

  expect(result.success).toBe(false);

  if (!result.success && expectedPath !== undefined) {
    expect(
      result.error.issues.map(
        (issue) => issue.path,
      ),
    ).toContainEqual(expectedPath);
  }
}

/* =========================================================
   Type alignment
   ========================================================= */

describe(
  "Goal configuration revision type contracts",
  () => {
    type ParsedRevision = z.infer<
      typeof goalConfigurationRevisionSchema
    >;

    it("produces the declared configuration revision type", () => {
      expectTypeOf<
        ParsedRevision
      >().toExtend<GoalConfigurationRevision>();
    });

    it("accepts the declared configuration revision type", () => {
      expectTypeOf<
        GoalConfigurationRevision
      >().toExtend<ParsedRevision>();
    });

    it("preserves the configuration discriminator", () => {
      expectTypeOf<
        ParsedRevision["type"]
      >().toEqualTypeOf<"configuration">();
    });

    it("preserves the nullable predecessor contract", () => {
      expectTypeOf<
        ParsedRevision["previousRevision"]
      >().toEqualTypeOf<number | null>();
    });

    it("preserves the title contract", () => {
      expectTypeOf<
        ParsedRevision["title"]
      >().toEqualTypeOf<string>();
    });

    it("preserves the measurement revision reference", () => {
      expectTypeOf<
        ParsedRevision["measurementRevision"]
      >().toEqualTypeOf<number>();
    });

    it("preserves the planning revision reference", () => {
      expectTypeOf<
        ParsedRevision["planningRevision"]
      >().toEqualTypeOf<number>();
    });

    it("preserves the structural version reference", () => {
      expectTypeOf<
        ParsedRevision["structuralVersion"]
      >().toEqualTypeOf<number>();
    });

    it("preserves the complete association contract", () => {
      expectTypeOf<
        ParsedRevision["associations"]
      >().toEqualTypeOf<GoalAssociations>();
    });

    it("preserves the optional reason identifier", () => {
      expectTypeOf<
        ParsedRevision["reasonId"]
      >().toEqualTypeOf<string | undefined>();
    });
  },
);

/* =========================================================
   Foundational revision validation
   ========================================================= */

describe(
  "Goal configuration revision foundational validation",
  () => {
    it("accepts an initial configuration revision", () => {
      const revision =
        createInitialRevision();

      expect(
        goalConfigurationRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("accepts a subsequent configuration revision", () => {
      const revision =
        createSubsequentRevision();

      expect(
        goalConfigurationRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("accepts an optional reason identifier", () => {
      const revision =
        createSubsequentRevision({
          reasonId: "reason-1",
        });

      expect(
        goalConfigurationRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("does not fabricate an omitted reason identifier", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      expect(result).not.toHaveProperty(
        "reasonId",
      );
    });

    it("accepts a revision with empty associations", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      expect(result.associations).toEqual(
        emptyAssociations,
      );
    });

    it("accepts a revision with populated associations", () => {
      const revision =
        createInitialRevision({
          associations: structuredClone(
            populatedAssociations,
          ),
        });

      expect(
        goalConfigurationRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("accepts populated associations in a subsequent revision", () => {
      const revision =
        createSubsequentRevision({
          associations: structuredClone(
            populatedAssociations,
          ),
        });

      expect(
        goalConfigurationRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("preserves independent revision references", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createSubsequentRevision({
            revision: 12,
            previousRevision: 11,

            measurementRevision: 4,
            planningRevision: 7,
            structuralVersion: 9,
          }),
        );

      expect(result.revision).toBe(12);
      expect(result.measurementRevision).toBe(4);
      expect(result.planningRevision).toBe(7);
      expect(result.structuralVersion).toBe(9);
    });

    it("accepts unchanged references in a subsequent revision", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createSubsequentRevision({
            title: "Improve my Albanian",
          }),
        );

      expect(result.revision).toBe(2);
      expect(result.measurementRevision).toBe(1);
      expect(result.planningRevision).toBe(1);
      expect(result.structuralVersion).toBe(1);
    });

    it.each([
      "measurement",
      "planning",
      "structure",
      "unknown",
    ])(
      "rejects the incorrect discriminator %s",
      (type) => {
        expectInvalidRevision(
          createInitialRevision({
            type,
          }),
          ["type"],
        );
      },
    );

    it("rejects a missing discriminator", () => {
      const revision =
        createInitialRevision();

      delete revision.type;

      expectInvalidRevision(
        revision,
        ["type"],
      );
    });

    it("rejects a missing association snapshot", () => {
      const revision =
        createInitialRevision();

      delete revision.associations;

      expectInvalidRevision(
        revision,
        ["associations"],
      );
    });

    it("rejects a partial association snapshot", () => {
      expectInvalidRevision(
        createInitialRevision({
          associations: {
            categoryId: "category-career",
          },
        }),
        ["associations", "visionIds"],
      );
    });

    it("rejects unexpected root properties", () => {
      expectInvalidRevision(
        createInitialRevision({
          unexpected: true,
        }),
        [],
      );
    });

    it("rejects unexpected nested association properties", () => {
      expectInvalidRevision(
        createInitialRevision({
          associations: {
            ...emptyAssociations,

            unexpected: true,
          },
        }),
        ["associations"],
      );
    });
  },
);

/* =========================================================
   Required revision identifiers
   ========================================================= */

describe(
  "Goal configuration revision identifiers",
  () => {
    const identifierFields = [
      "id",
      "userId",
      "goalId",
      "operationId",
    ] as const;

    const invalidIdentifiers = [
      { label: "empty", value: "" },
      { label: "whitespace", value: "   " },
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
      { label: "undefined", value: undefined },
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

        it.each([
          "a",
          "a".repeat(150),
        ])(
          "accepts a valid boundary identifier",
          (value) => {
            const result =
              goalConfigurationRevisionSchema.parse(
                createInitialRevision({
                  [field]: value,
                }),
              );

            expect(result[field]).toBe(value);
          },
        );
      },
    );
  },
);

/* =========================================================
   Optional reason identifier
   ========================================================= */

describe(
  "Goal configuration revision reason identifier",
  () => {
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
          createInitialRevision({
            reasonId: value,
          }),
          ["reasonId"],
        );
      },
    );

    it("accepts an omitted reason identifier", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      expect(result.reasonId).toBeUndefined();
    });

    it("accepts an explicitly undefined reason identifier", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            reasonId: undefined,
          }),
        );

      expect(result.reasonId).toBeUndefined();
    });

    it("accepts a maximum-length reason identifier", () => {
      const reasonId = "r".repeat(150);

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            reasonId,
          }),
        );

      expect(result.reasonId).toBe(reasonId);
    });
  },
);

/* =========================================================
   Revision number validation
   ========================================================= */

describe(
  "Goal configuration revision numbering",
  () => {
    const invalidVersions = [
      { label: "zero", value: 0 },
      { label: "negative", value: -1 },
      { label: "fractional", value: 1.5 },
      {
        label: "unsafe integer",
        value: Number.MAX_SAFE_INTEGER + 1,
      },
      {
        label: "positive infinity",
        value: Infinity,
      },
      {
        label: "negative infinity",
        value: -Infinity,
      },
      { label: "NaN", value: NaN },
      { label: "numeric string", value: "2" },
      { label: "boolean", value: true },
      { label: "undefined", value: undefined },
    ];

    it.each(invalidVersions)(
      "rejects $label revision numbers",
      ({ value }) => {
        expectInvalidRevision(
          createInitialRevision({
            revision: value,
          }),
          ["revision"],
        );
      },
    );

    it("rejects a null revision number", () => {
      expectInvalidRevision(
        createInitialRevision({
          revision: null,
        }),
        ["revision"],
      );
    });

    it.each(invalidVersions)(
      "rejects $label predecessor numbers",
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
      const revision =
        Number.MAX_SAFE_INTEGER;

      const result =
        goalConfigurationRevisionSchema.parse(
          createSubsequentRevision({
            revision,
            previousRevision: revision - 1,
          }),
        );

      expect(result.revision).toBe(revision);

      expect(result.previousRevision).toBe(
        revision - 1,
      );
    });
  },
);

/* =========================================================
   Local predecessor sequencing
   ========================================================= */

describe(
  "Goal configuration revision predecessor sequencing",
  () => {
    it("requires a null predecessor for the first revision", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      expect(result.revision).toBe(1);
      expect(result.previousRevision).toBeNull();
    });

    it.each([
      1,
      2,
      100,
      Number.MAX_SAFE_INTEGER,
    ])(
      "rejects predecessor %s on the first revision",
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
      2,
      3,
      100,
      10_000,
    ])(
      "accepts the immediate predecessor of revision %s",
      (revision) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createSubsequentRevision({
              revision,
              previousRevision: revision - 1,
            }),
          );

        expect(result.revision).toBe(revision);

        expect(result.previousRevision).toBe(
          revision - 1,
        );
      },
    );

    it.each([
      {
        label: "missing predecessor",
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
        label: "sequence gap",
        revision: 4,
        previousRevision: 2,
      },
      {
        label: "large sequence gap",
        revision: 10_000,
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
  },
);

/* =========================================================
   Effective calendar dates
   ========================================================= */

describe(
  "Goal configuration revision effective dates",
  () => {
    it.each([
      "0001-01-01",
      "1900-02-28",
      "2000-02-29",
      "2028-02-29",
      "2026-12-31",
      "9999-12-31",
    ])(
      "preserves valid calendar date %s",
      (effectiveDateKey) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              effectiveDateKey,
            }),
          );

        expect(result.effectiveDateKey).toBe(
          effectiveDateKey,
        );
      },
    );

    it.each([
      { label: "year zero", value: "0000-01-01" },
      { label: "invalid leap day", value: "1900-02-29" },
      { label: "February 30", value: "2026-02-30" },
      { label: "invalid month", value: "2026-13-01" },
      { label: "invalid day", value: "2026-12-32" },
      { label: "nonpadded date", value: "2026-2-1" },
      {
        label: "timestamp",
        value: "2026-12-07T10:00:00.000Z",
      },
      {
        label: "surrounding whitespace",
        value: " 2026-12-07 ",
      },
      { label: "empty", value: "" },
      { label: "null", value: null },
      { label: "number", value: 20261207 },
      { label: "undefined", value: undefined },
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
  },
);

/* =========================================================
   Creation timestamps
   ========================================================= */

describe(
  "Goal configuration revision creation timestamps",
  () => {
    it.each([
      "2026-12-07T10:00:00Z",
      "2026-12-07T10:00:00.000Z",
      "2026-12-07T10:00:00+01:00",
      "2026-12-07T10:00:00-06:00",
      "2026-12-07T10:00:00.123456789Z",
    ])(
      "preserves valid timestamp %s",
      (createdAt) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              createdAt,
            }),
          );

        expect(result.createdAt).toBe(createdAt);
      },
    );

    it.each([
      {
        label: "date only",
        value: "2026-12-07",
      },
      {
        label: "missing timezone",
        value: "2026-12-07T10:00:00",
      },
      {
        label: "invalid calendar date",
        value: "2026-02-30T10:00:00Z",
      },
      {
        label: "invalid hour",
        value: "2026-12-07T25:00:00Z",
      },
      {
        label: "invalid minute",
        value: "2026-12-07T10:60:00Z",
      },
      {
        label: "invalid second",
        value: "2026-12-07T10:00:99Z",
      },
      { label: "empty", value: "" },
      { label: "number", value: 123456789 },
      {
        label: "Date object",
        value: new Date(
          "2026-12-07T10:00:00Z",
        ),
      },
      { label: "null", value: null },
      { label: "undefined", value: undefined },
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
  },
);

/* =========================================================
   Strict document boundaries
   ========================================================= */

describe(
  "Goal configuration revision document boundaries",
  () => {
    it.each([
      { label: "null", value: null },
      { label: "undefined", value: undefined },
      { label: "empty object", value: {} },
      { label: "empty array", value: [] },
      {
        label: "populated array",
        value: [createInitialRevision()],
      },
      { label: "string", value: "revision" },
      { label: "number", value: 1 },
      { label: "boolean", value: true },
    ])(
      "rejects malformed root: $label",
      ({ value }) => {
        expectInvalidRevision(value);
      },
    );

    it.each([
      "updatedAt",
      "archivedAt",
      "version",
      "configurationRevision",
      "historyVersion",
      "configuration",
      "measurement",
      "planning",
      "transition",
      "milestoneAllocation",
      "measurementProjection",
      "status",
      "lifecycleDates",
      "description",
      "motivation",
      "successCriteria",
      "priority",
      "isFavorite",
      "isPinned",
      "order",
    ])(
      "rejects unsupported root field %s",
      (field) => {
        expectInvalidRevision(
          createInitialRevision({
            [field]: true,
          }),
          [],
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
      "title",
      "measurementRevision",
      "planningRevision",
      "structuralVersion",
      "associations",
    ])(
      "requires root field %s",
      (field) => {
        const revision =
          createInitialRevision();

        delete revision[field];

        expectInvalidRevision(
          revision,
          [field],
        );
      },
    );

    it("reports multiple invalid metadata fields", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            id: "",
            userId: "invalid/path",
            goalId: "__reserved__",
            operationId: "",
            effectiveDateKey: "2026-02-30",
            createdAt: "invalid",
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual(["id"]);
        expect(paths).toContainEqual(["userId"]);
        expect(paths).toContainEqual(["goalId"]);
        expect(paths).toContainEqual(["operationId"]);

        expect(paths).toContainEqual([
          "effectiveDateKey",
        ]);

        expect(paths).toContainEqual([
          "createdAt",
        ]);
      }
    });
  },
);

/* =========================================================
   Configuration reference validation
   ========================================================= */

describe(
  "Goal configuration revision reference validation",
  () => {
    const referenceFields = [
      "measurementRevision",
      "planningRevision",
      "structuralVersion",
    ] as const;

    const invalidReferences = [
      { label: "zero", value: 0 },
      { label: "negative integer", value: -1 },
      { label: "negative zero", value: -0 },
      { label: "positive fraction", value: 1.5 },
      { label: "negative fraction", value: -1.5 },
      {
        label: "unsafe integer",
        value: Number.MAX_SAFE_INTEGER + 1,
      },
      {
        label: "positive infinity",
        value: Infinity,
      },
      {
        label: "negative infinity",
        value: -Infinity,
      },
      { label: "NaN", value: NaN },
      { label: "numeric string", value: "1" },
      { label: "empty string", value: "" },
      { label: "true", value: true },
      { label: "false", value: false },
      { label: "null", value: null },
      { label: "undefined", value: undefined },
      { label: "empty object", value: {} },
      { label: "empty array", value: [] },
      { label: "populated array", value: [1] },
    ];

    describe.each(referenceFields)(
      "%s",
      (field) => {
        it.each(invalidReferences)(
          "rejects $label in an initial revision",
          ({ value }) => {
            expectInvalidRevision(
              createInitialRevision({
                [field]: value,
              }),
              [field],
            );
          },
        );

        it.each(invalidReferences)(
          "rejects $label in a subsequent revision",
          ({ value }) => {
            expectInvalidRevision(
              createSubsequentRevision({
                [field]: value,
              }),
              [field],
            );
          },
        );

        it.each([
          1,
          2,
          100,
          10_000,
          Number.MAX_SAFE_INTEGER - 1,
          Number.MAX_SAFE_INTEGER,
        ])(
          "preserves valid reference %s",
          (value) => {
            const result =
              goalConfigurationRevisionSchema.parse(
                createSubsequentRevision({
                  [field]: value,
                }),
              );

            expect(result[field]).toBe(value);
          },
        );
      },
    );
  },
);

/* =========================================================
   Independent revision counters
   ========================================================= */

describe(
  "Goal configuration revision independent counters",
  () => {
    const counterCases = [
      {
        label: "all counters at their initial values",
        revision: 1,
        measurementRevision: 1,
        planningRevision: 1,
        structuralVersion: 1,
      },
      {
        label: "configuration counter ahead",
        revision: 100,
        measurementRevision: 1,
        planningRevision: 1,
        structuralVersion: 1,
      },
      {
        label: "measurement counter ahead",
        revision: 2,
        measurementRevision: 100,
        planningRevision: 1,
        structuralVersion: 1,
      },
      {
        label: "planning counter ahead",
        revision: 2,
        measurementRevision: 1,
        planningRevision: 100,
        structuralVersion: 1,
      },
      {
        label: "structural counter ahead",
        revision: 2,
        measurementRevision: 1,
        planningRevision: 1,
        structuralVersion: 100,
      },
      {
        label: "all counters distinct",
        revision: 12,
        measurementRevision: 4,
        planningRevision: 7,
        structuralVersion: 9,
      },
      {
        label: "measurement and planning counters equal",
        revision: 10,
        measurementRevision: 5,
        planningRevision: 5,
        structuralVersion: 3,
      },
      {
        label: "measurement and structural counters equal",
        revision: 10,
        measurementRevision: 5,
        planningRevision: 3,
        structuralVersion: 5,
      },
      {
        label: "planning and structural counters equal",
        revision: 10,
        measurementRevision: 3,
        planningRevision: 5,
        structuralVersion: 5,
      },
      {
        label: "all counters equal",
        revision: 10,
        measurementRevision: 10,
        planningRevision: 10,
        structuralVersion: 10,
      },
      {
        label: "maximum configuration counter",
        revision: Number.MAX_SAFE_INTEGER,
        measurementRevision: 1,
        planningRevision: 1,
        structuralVersion: 1,
      },
      {
        label: "maximum measurement counter",
        revision: 2,
        measurementRevision: Number.MAX_SAFE_INTEGER,
        planningRevision: 1,
        structuralVersion: 1,
      },
      {
        label: "maximum planning counter",
        revision: 2,
        measurementRevision: 1,
        planningRevision: Number.MAX_SAFE_INTEGER,
        structuralVersion: 1,
      },
      {
        label: "maximum structural counter",
        revision: 2,
        measurementRevision: 1,
        planningRevision: 1,
        structuralVersion: Number.MAX_SAFE_INTEGER,
      },
      {
        label: "all counters at maximum safe values",
        revision: Number.MAX_SAFE_INTEGER,
        measurementRevision: Number.MAX_SAFE_INTEGER,
        planningRevision: Number.MAX_SAFE_INTEGER,
        structuralVersion: Number.MAX_SAFE_INTEGER,
      },
    ];

    it.each(counterCases)(
      "locally validates $label",
      ({
        revision,
        measurementRevision,
        planningRevision,
        structuralVersion,
      }) => {
        const previousRevision =
          revision === 1
            ? null
            : revision - 1;

        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              revision,
              previousRevision,
              measurementRevision,
              planningRevision,
              structuralVersion,
            }),
          );

        expect(result.revision).toBe(revision);

        expect(result.previousRevision).toBe(
          previousRevision,
        );

        expect(result.measurementRevision).toBe(
          measurementRevision,
        );

        expect(result.planningRevision).toBe(
          planningRevision,
        );

        expect(result.structuralVersion).toBe(
          structuralVersion,
        );
      },
    );
  },
);

/* =========================================================
   Independent reference combination matrix
   ========================================================= */

describe(
  "Goal configuration revision reference combinations",
  () => {
    const referenceValues = [
      1,
      2,
      100,
      Number.MAX_SAFE_INTEGER,
    ];

    const referenceCombinations =
      referenceValues.flatMap(
        (measurementRevision) =>
          referenceValues.flatMap(
            (planningRevision) =>
              referenceValues.map(
                (structuralVersion) => ({
                  measurementRevision,
                  planningRevision,
                  structuralVersion,
                }),
              ),
          ),
      );

    it.each(referenceCombinations)(
      "locally validates measurement $measurementRevision, planning $planningRevision, structure $structuralVersion",
      ({
        measurementRevision,
        planningRevision,
        structuralVersion,
      }) => {
        const revision =
          createSubsequentRevision({
            revision: 5,
            previousRevision: 4,
            measurementRevision,
            planningRevision,
            structuralVersion,
          });

        expect(
          goalConfigurationRevisionSchema.parse(
            revision,
          ),
        ).toEqual(revision);
      },
    );
  },
);

/* =========================================================
   Historical configuration reference changes
   ========================================================= */

describe(
  "Goal configuration revision historical reference changes",
  () => {
    const initialReferences = {
      measurementRevision: 3,
      planningRevision: 5,
      structuralVersion: 7,
    };

    const referenceChanges = [
      {
        label: "unchanged references",
        measurementRevision: 3,
        planningRevision: 5,
        structuralVersion: 7,
      },
      {
        label: "measurement-only advancement",
        measurementRevision: 4,
        planningRevision: 5,
        structuralVersion: 7,
      },
      {
        label: "planning-only advancement",
        measurementRevision: 3,
        planningRevision: 6,
        structuralVersion: 7,
      },
      {
        label: "structure-only advancement",
        measurementRevision: 3,
        planningRevision: 5,
        structuralVersion: 8,
      },
      {
        label: "measurement and planning advancement",
        measurementRevision: 4,
        planningRevision: 6,
        structuralVersion: 7,
      },
      {
        label: "measurement and structure advancement",
        measurementRevision: 4,
        planningRevision: 5,
        structuralVersion: 8,
      },
      {
        label: "planning and structure advancement",
        measurementRevision: 3,
        planningRevision: 6,
        structuralVersion: 8,
      },
      {
        label: "simultaneous reference advancement",
        measurementRevision: 4,
        planningRevision: 6,
        structuralVersion: 8,
      },
    ];

    it.each(referenceChanges)(
      "preserves historical references during $label",
      ({
        measurementRevision,
        planningRevision,
        structuralVersion,
      }) => {
        const previous =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              revision: 10,
              previousRevision: 9,
              ...initialReferences,
            }),
          );

        const previousSnapshot =
          structuredClone(previous);

        const subsequent =
          goalConfigurationRevisionSchema.parse(
            createSubsequentRevision({
              revision: 11,
              previousRevision: 10,
              measurementRevision,
              planningRevision,
              structuralVersion,
            }),
          );

        expect(previous).toEqual(
          previousSnapshot,
        );

        expect(previous.measurementRevision).toBe(3);
        expect(previous.planningRevision).toBe(5);
        expect(previous.structuralVersion).toBe(7);

        expect(subsequent.measurementRevision).toBe(
          measurementRevision,
        );

        expect(subsequent.planningRevision).toBe(
          planningRevision,
        );

        expect(subsequent.structuralVersion).toBe(
          structuralVersion,
        );

        expect(subsequent.previousRevision).toBe(
          previous.revision,
        );

        expect(subsequent.goalId).toBe(
          previous.goalId,
        );

        expect(subsequent.userId).toBe(
          previous.userId,
        );
      },
    );

    it("does not couple reference values to the local predecessor", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createSubsequentRevision({
            revision: 50,
            previousRevision: 49,
            measurementRevision: 2,
            planningRevision: 10,
            structuralVersion: 100,
          }),
        );

      expect(result.previousRevision).toBe(49);
      expect(result.measurementRevision).toBe(2);
      expect(result.planningRevision).toBe(10);
      expect(result.structuralVersion).toBe(100);
    });

    it("does not infer historical reference existence from local validation", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            measurementRevision: 100,
            planningRevision: 200,
            structuralVersion: 300,
          }),
        );

      expect(result.success).toBe(true);
    });
  },
);

/* =========================================================
   Multiple configuration reference failures
   ========================================================= */

describe(
  "Goal configuration revision reference error reporting",
  () => {
    it("reports all three invalid references independently", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            measurementRevision: 0,
            planningRevision: -1,
            structuralVersion: 1.5,
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual([
          "measurementRevision",
        ]);

        expect(paths).toContainEqual([
          "planningRevision",
        ]);

        expect(paths).toContainEqual([
          "structuralVersion",
        ]);
      }
    });

    it("reports invalid references alongside predecessor sequencing errors", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createSubsequentRevision({
            revision: 5,
            previousRevision: 2,

            measurementRevision: 0,
            planningRevision: -1,
            structuralVersion: 0,
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual([
          "previousRevision",
        ]);

        expect(paths).toContainEqual([
          "measurementRevision",
        ]);

        expect(paths).toContainEqual([
          "planningRevision",
        ]);

        expect(paths).toContainEqual([
          "structuralVersion",
        ]);
      }
    });

    it("reports invalid references alongside invalid metadata", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            id: "",
            effectiveDateKey: "2026-02-30",

            measurementRevision: 0,
            planningRevision: -1,
            structuralVersion: 0,
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual(["id"]);

        expect(paths).toContainEqual([
          "effectiveDateKey",
        ]);

        expect(paths).toContainEqual([
          "measurementRevision",
        ]);

        expect(paths).toContainEqual([
          "planningRevision",
        ]);

        expect(paths).toContainEqual([
          "structuralVersion",
        ]);
      }
    });

    it("does not report valid references as invalid", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            measurementRevision: 0,
            planningRevision: 10,
            structuralVersion: 20,
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual([
          "measurementRevision",
        ]);

        expect(paths).not.toContainEqual([
          "planningRevision",
        ]);

        expect(paths).not.toContainEqual([
          "structuralVersion",
        ]);
      }
    });
  },
);

/* =========================================================
   Historical title validation
   ========================================================= */

describe(
  "Goal configuration revision title validation",
  () => {
    const validTitles = [
      {
        label: "minimum length",
        input: "A",
        expected: "A",
      },
      {
        label: "maximum length",
        input: "a".repeat(200),
        expected: "a".repeat(200),
      },
      {
        label: "surrounding whitespace",
        input: "  Learn Albanian  ",
        expected: "Learn Albanian",
      },
      {
        label: "surrounding tabs and newlines",
        input: "\t\nLearn Albanian\n\t",
        expected: "Learn Albanian",
      },
      {
        label: "maximum length after trimming",
        input: `  ${"a".repeat(200)}  `,
        expected: "a".repeat(200),
      },
      {
        label: "internal whitespace",
        input: "Learn  Albanian",
        expected: "Learn  Albanian",
      },
      {
        label: "Albanian",
        input: "Mëso shqip",
        expected: "Mëso shqip",
      },
      {
        label: "Japanese",
        input: "日本語を勉強する",
        expected: "日本語を勉強する",
      },
      {
        label: "Arabic",
        input: "تعلم لغة جديدة",
        expected: "تعلم لغة جديدة",
      },
      {
        label: "emoji",
        input: "Build healthier habits 🌱",
        expected: "Build healthier habits 🌱",
      },
      {
        label: "decomposed Unicode",
        input: "Cafe\u0301",
        expected: "Cafe\u0301",
      },
      {
        label: "punctuation",
        input: "Read, learn & grow!",
        expected: "Read, learn & grow!",
      },
    ];

    it.each(validTitles)(
      "preserves or normalizes $label",
      ({ input, expected }) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              title: input,
            }),
          );

        expect(result.title).toBe(expected);
      },
    );

    const invalidTitles = [
      { label: "empty", value: "" },
      { label: "spaces only", value: "   " },
      { label: "tabs only", value: "\t\t" },
      { label: "newlines only", value: "\n\n" },
      {
        label: "mixed whitespace",
        value: " \t\n ",
      },
      {
        label: "Unicode whitespace",
        value: "\u00a0\u2003",
      },
      {
        label: "excessive length",
        value: "a".repeat(201),
      },
      {
        label: "excessive trimmed length",
        value: ` ${"a".repeat(201)} `,
      },
      { label: "number", value: 123 },
      { label: "boolean", value: true },
      { label: "null", value: null },
      { label: "undefined", value: undefined },
      { label: "object", value: {} },
      { label: "empty array", value: [] },
      {
        label: "populated array",
        value: ["Learn Albanian"],
      },
    ];

    it.each(invalidTitles)(
      "rejects $label in an initial revision",
      ({ value }) => {
        expectInvalidRevision(
          createInitialRevision({
            title: value,
          }),
          ["title"],
        );
      },
    );

    it.each(invalidTitles)(
      "rejects $label in a subsequent revision",
      ({ value }) => {
        expectInvalidRevision(
          createSubsequentRevision({
            title: value,
          }),
          ["title"],
        );
      },
    );
  },
);

/* =========================================================
   Association document boundaries
   ========================================================= */

describe(
  "Goal configuration revision association boundaries",
  () => {
    it.each([
      { label: "null", value: null },
      { label: "undefined", value: undefined },
      { label: "string", value: "associations" },
      { label: "number", value: 1 },
      { label: "boolean", value: true },
      { label: "empty array", value: [] },
      {
        label: "populated array",
        value: [emptyAssociations],
      },
    ])(
      "rejects malformed associations: $label",
      ({ value }) => {
        expectInvalidRevision(
          createInitialRevision({
            associations: value,
          }),
          ["associations"],
        );
      },
    );

    const requiredCollections = [
      "visionIds",
      "valueIds",
      "aspirationIds",
      "tags",
    ] as const;

    it.each(requiredCollections)(
      "requires association collection %s",
      (field) => {
        const associations: Record<string, unknown> =
          structuredClone(emptyAssociations);

        delete associations[field];

        expectInvalidRevision(
          createInitialRevision({
            associations,
          }),
          ["associations", field],
        );
      },
    );

    describe.each(requiredCollections)(
      "%s",
      (field) => {
        it.each([
          { label: "null", value: null },
          { label: "undefined", value: undefined },
          { label: "string", value: "item-1" },
          { label: "number", value: 1 },
          { label: "boolean", value: true },
          { label: "object", value: {} },
        ])(
          "rejects $label instead of an array",
          ({ value }) => {
            expectInvalidRevision(
              createInitialRevision({
                associations: {
                  ...emptyAssociations,
                  [field]: value,
                },
              }),
              ["associations", field],
            );
          },
        );
      },
    );

    it.each([
      "categoryIds",
      "habitIds",
      "journalIds",
      "scheduleIds",
      "relationshipIds",
      "wellnessIds",
      "goalIds",
      "milestoneIds",
      "actionIds",
      "unexpected",
    ])(
      "rejects unsupported association field %s",
      (field) => {
        expectInvalidRevision(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              [field]: [],
            },
          }),
          ["associations"],
        );
      },
    );
  },
);

/* =========================================================
   Historical category identifiers
   ========================================================= */

describe(
  "Goal configuration revision category identifiers",
  () => {
    it("accepts an omitted category", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      expect(
        result.associations,
      ).not.toHaveProperty("categoryId");
    });

    it("accepts an explicitly undefined category", () => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              categoryId: undefined,
            },
          }),
        );

      expect(
        result.associations.categoryId,
      ).toBeUndefined();
    });

    it.each([
      "a",
      "category-career",
      "a".repeat(150),
      "kategori-zhvillim",
    ])(
      "preserves valid category identifier %s",
      (categoryId) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              associations: {
                ...emptyAssociations,
                categoryId,
              },
            }),
          );

        expect(
          result.associations.categoryId,
        ).toBe(categoryId);
      },
    );

    it.each([
      { label: "empty", value: "" },
      { label: "whitespace", value: "   " },
      { label: "leading whitespace", value: " id" },
      { label: "trailing whitespace", value: "id " },
      { label: "path separator", value: "a/b" },
      { label: "current directory", value: "." },
      { label: "parent directory", value: ".." },
      { label: "reserved", value: "__category__" },
      {
        label: "control character",
        value: "id\u0000",
      },
      {
        label: "excessive length",
        value: "a".repeat(151),
      },
      { label: "number", value: 1 },
      { label: "boolean", value: true },
      { label: "null", value: null },
      { label: "object", value: {} },
      { label: "empty array", value: [] },
      {
        label: "multiple categories",
        value: ["category-1", "category-2"],
      },
    ])(
      "rejects $label",
      ({ value }) => {
        expectInvalidRevision(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              categoryId: value,
            },
          }),
          ["associations", "categoryId"],
        );
      },
    );
  },
);

/* =========================================================
   Vision, value, and aspiration identifiers
   ========================================================= */

describe(
  "Goal configuration revision association identifiers",
  () => {
    const identifierCollections = [
      "visionIds",
      "valueIds",
      "aspirationIds",
    ] as const;

    const invalidIdentifiers = [
      { label: "empty", value: "" },
      { label: "whitespace", value: "   " },
      { label: "leading whitespace", value: " id" },
      { label: "trailing whitespace", value: "id " },
      { label: "path separator", value: "a/b" },
      { label: "current directory", value: "." },
      { label: "parent directory", value: ".." },
      { label: "reserved", value: "__reserved__" },
      {
        label: "control character",
        value: "id\u0000",
      },
      {
        label: "excessive length",
        value: "a".repeat(151),
      },
      { label: "number", value: 1 },
      { label: "boolean", value: true },
      { label: "null", value: null },
      { label: "undefined", value: undefined },
      { label: "object", value: {} },
      { label: "nested array", value: ["id-1"] },
    ];

    describe.each(identifierCollections)(
      "%s",
      (field) => {
        it.each(invalidIdentifiers)(
          "rejects $label at the correct index",
          ({ value }) => {
            expectInvalidRevision(
              createInitialRevision({
                associations: {
                  ...emptyAssociations,
                  [field]: ["valid-id", value],
                },
              }),
              ["associations", field, 1],
            );
          },
        );

        it.each([
          {
            label: "minimum length",
            value: "a",
          },
          {
            label: "maximum length",
            value: "a".repeat(150),
          },
          {
            label: "Unicode identifier",
            value: "qëllim-1",
          },
        ])(
          "preserves $label",
          ({ value }) => {
            const result =
              goalConfigurationRevisionSchema.parse(
                createInitialRevision({
                  associations: {
                    ...emptyAssociations,
                    [field]: [value],
                  },
                }),
              );

            expect(
              result.associations[field],
            ).toEqual([value]);
          },
        );

        it("rejects adjacent duplicate identifiers", () => {
          expectInvalidRevision(
            createInitialRevision({
              associations: {
                ...emptyAssociations,
                [field]: ["id-1", "id-1"],
              },
            }),
            ["associations", field, 1],
          );
        });

        it("rejects nonadjacent duplicate identifiers", () => {
          expectInvalidRevision(
            createInitialRevision({
              associations: {
                ...emptyAssociations,
                [field]: [
                  "id-1",
                  "id-2",
                  "id-1",
                ],
              },
            }),
            ["associations", field, 2],
          );
        });

        it("preserves case-sensitive identifiers", () => {
          const identifiers = [
            "Entity-1",
            "entity-1",
          ];

          const result =
            goalConfigurationRevisionSchema.parse(
              createInitialRevision({
                associations: {
                  ...emptyAssociations,
                  [field]: identifiers,
                },
              }),
            );

          expect(
            result.associations[field],
          ).toEqual(identifiers);
        });

        it("does not normalize Unicode identifiers", () => {
          const identifiers = [
            "caf\u00e9",
            "cafe\u0301",
          ];

          const result =
            goalConfigurationRevisionSchema.parse(
              createInitialRevision({
                associations: {
                  ...emptyAssociations,
                  [field]: identifiers,
                },
              }),
            );

          expect(
            result.associations[field],
          ).toEqual(identifiers);
        });
      },
    );
  },
);

/* =========================================================
   Association collection limits
   ========================================================= */

describe(
  "Goal configuration revision association collection limits",
  () => {
    const identifierCollections = [
      "visionIds",
      "valueIds",
      "aspirationIds",
    ] as const;

    describe.each(identifierCollections)(
      "%s",
      (field) => {
        it.each([0, 1, 49, 50])(
          "accepts %s unique identifiers",
          (count) => {
            const identifiers = Array.from(
              { length: count },
              (_, index) => `${field}-${index}`,
            );

            const result =
              goalConfigurationRevisionSchema.parse(
                createInitialRevision({
                  associations: {
                    ...emptyAssociations,
                    [field]: identifiers,
                  },
                }),
              );

            expect(
              result.associations[field],
            ).toEqual(identifiers);
          },
        );

        it.each([51, 100])(
          "rejects %s identifiers",
          (count) => {
            const identifiers = Array.from(
              { length: count },
              (_, index) => `${field}-${index}`,
            );

            expectInvalidRevision(
              createInitialRevision({
                associations: {
                  ...emptyAssociations,
                  [field]: identifiers,
                },
              }),
              ["associations", field],
            );
          },
        );
      },
    );

    it("accepts all association collections at their individual limits", () => {
      const associations = {
        categoryId: "category-1",

        visionIds: Array.from(
          { length: 50 },
          (_, index) => `vision-${index}`,
        ),

        valueIds: Array.from(
          { length: 50 },
          (_, index) => `value-${index}`,
        ),

        aspirationIds: Array.from(
          { length: 50 },
          (_, index) => `aspiration-${index}`,
        ),

        tags: Array.from(
          { length: 20 },
          (_, index) => `Tag ${index}`,
        ),
      };

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(result.associations).toEqual(
        associations,
      );
    });

    it("does not impose a combined association identifier limit", () => {
      const associations = {
        ...emptyAssociations,

        visionIds: Array.from(
          { length: 30 },
          (_, index) => `vision-${index}`,
        ),

        valueIds: Array.from(
          { length: 30 },
          (_, index) => `value-${index}`,
        ),

        aspirationIds: Array.from(
          { length: 30 },
          (_, index) => `aspiration-${index}`,
        ),
      };

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(
        result.associations.visionIds.length +
          result.associations.valueIds.length +
          result.associations.aspirationIds.length,
      ).toBe(90);
    });
  },
);

/* =========================================================
   Historical tag validation
   ========================================================= */

describe(
  "Goal configuration revision tag validation",
  () => {
    it.each([
      {
        label: "minimum length",
        input: "A",
        expected: "A",
      },
      {
        label: "maximum length",
        input: "a".repeat(50),
        expected: "a".repeat(50),
      },
      {
        label: "surrounding whitespace",
        input: "  Learning  ",
        expected: "Learning",
      },
      {
        label: "maximum trimmed length",
        input: ` ${"a".repeat(50)} `,
        expected: "a".repeat(50),
      },
      {
        label: "internal whitespace",
        input: "Personal  Growth",
        expected: "Personal  Growth",
      },
      {
        label: "capitalization",
        input: "Professional Development",
        expected: "Professional Development",
      },
      {
        label: "Albanian",
        input: "Shëndet",
        expected: "Shëndet",
      },
      {
        label: "Japanese",
        input: "学習",
        expected: "学習",
      },
      {
        label: "emoji",
        input: "Growth 🌱",
        expected: "Growth 🌱",
      },
      {
        label: "decomposed Unicode",
        input: "Cafe\u0301",
        expected: "Cafe\u0301",
      },
    ])(
      "preserves or normalizes $label",
      ({ input, expected }) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              associations: {
                ...emptyAssociations,
                tags: [input],
              },
            }),
          );

        expect(
          result.associations.tags,
        ).toEqual([expected]);
      },
    );

    it.each([
      { label: "empty", value: "" },
      { label: "spaces", value: "   " },
      { label: "tabs", value: "\t\t" },
      { label: "newlines", value: "\n\n" },
      {
        label: "Unicode whitespace",
        value: "\u00a0\u2003",
      },
      {
        label: "excessive length",
        value: "a".repeat(51),
      },
      {
        label: "excessive trimmed length",
        value: ` ${"a".repeat(51)} `,
      },
      { label: "number", value: 1 },
      { label: "boolean", value: true },
      { label: "null", value: null },
      { label: "undefined", value: undefined },
      { label: "object", value: {} },
      { label: "nested array", value: ["Tag"] },
    ])(
      "rejects $label at the correct index",
      ({ value }) => {
        expectInvalidRevision(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              tags: ["Valid tag", value],
            },
          }),
          ["associations", "tags", 1],
        );
      },
    );

    it.each([
      {
        label: "identical tags",
        tags: ["Learning", "Learning"],
      },
      {
        label: "case-insensitive duplicates",
        tags: ["Learning", "learning"],
      },
      {
        label: "uppercase duplicates",
        tags: ["Learning", "LEARNING"],
      },
      {
        label: "whitespace-normalized duplicates",
        tags: ["Learning", " Learning "],
      },
      {
        label: "Unicode canonical duplicates",
        tags: ["Caf\u00e9", "Cafe\u0301"],
      },
      {
        label: "Unicode and case duplicates",
        tags: ["CAF\u00c9", "cafe\u0301"],
      },
      {
        label: "Albanian case duplicates",
        tags: ["SHËNDET", "shëndet"],
      },
    ])(
      "rejects $label",
      ({ tags }) => {
        expectInvalidRevision(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              tags,
            },
          }),
          ["associations", "tags", 1],
        );
      },
    );

    it("rejects nonadjacent duplicate tags", () => {
      expectInvalidRevision(
        createInitialRevision({
          associations: {
            ...emptyAssociations,

            tags: [
              "Learning",
              "Career",
              "learning",
            ],
          },
        }),
        ["associations", "tags", 2],
      );
    });

    it("preserves distinct accented and unaccented tags", () => {
      const tags = ["Cafe", "Café"];

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              tags,
            },
          }),
        );

      expect(result.associations.tags).toEqual(
        tags,
      );
    });

    it("preserves distinct internal whitespace", () => {
      const tags = [
        "Personal Growth",
        "Personal  Growth",
      ];

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              tags,
            },
          }),
        );

      expect(result.associations.tags).toEqual(
        tags,
      );
    });

    it.each([0, 1, 19, 20])(
      "accepts %s unique tags",
      (count) => {
        const tags = Array.from(
          { length: count },
          (_, index) => `Tag ${index}`,
        );

        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              associations: {
                ...emptyAssociations,
                tags,
              },
            }),
          );

        expect(result.associations.tags).toEqual(
          tags,
        );
      },
    );

    it.each([21, 50])(
      "rejects %s tags",
      (count) => {
        const tags = Array.from(
          { length: count },
          (_, index) => `Tag ${index}`,
        );

        expectInvalidRevision(
          createInitialRevision({
            associations: {
              ...emptyAssociations,
              tags,
            },
          }),
          ["associations", "tags"],
        );
      },
    );
  },
);

/* =========================================================
   Association independence and ordering
   ========================================================= */

describe(
  "Goal configuration revision association independence",
  () => {
    it("allows identical identifiers in different association collections", () => {
      const associations = {
        categoryId: "shared-id",

        visionIds: ["shared-id"],
        valueIds: ["shared-id"],
        aspirationIds: ["shared-id"],
        tags: ["shared-id"],
      };

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(result.associations).toEqual(
        associations,
      );
    });

    it.each([
      "visionIds",
      "valueIds",
      "aspirationIds",
      "tags",
    ] as const)(
      "preserves ordering within %s",
      (field) => {
        const values = [
          "item-3",
          "item-1",
          "item-2",
        ];

        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              associations: {
                ...emptyAssociations,
                [field]: values,
              },
            }),
          );

        expect(
          result.associations[field],
        ).toEqual(values);
      },
    );

    it("does not populate unrelated association collections", () => {
      const associations = {
        ...emptyAssociations,
        visionIds: ["vision-1"],
      };

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(result.associations).toEqual(
        associations,
      );
    });

    it("does not fabricate a category for populated associations", () => {
      const associations = {
        visionIds: ["vision-1"],
        valueIds: ["value-1"],
        aspirationIds: ["aspiration-1"],
        tags: ["Learning"],
      };

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(result.associations).toEqual(
        associations,
      );

      expect(
        result.associations,
      ).not.toHaveProperty("categoryId");
    });
  },
);

/* =========================================================
   Multiple title and association failures
   ========================================================= */

describe(
  "Goal configuration revision association error reporting",
  () => {
    it("reports invalid title and association fields independently", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            title: "   ",

            associations: {
              categoryId: "invalid/path",

              visionIds: ["vision-1", "vision-1"],
              valueIds: ["invalid/path"],
              aspirationIds: ["__reserved__"],
              tags: ["Career", "career"],
            },
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual(["title"]);

        expect(paths).toContainEqual([
          "associations",
          "categoryId",
        ]);

        expect(paths).toContainEqual([
          "associations",
          "visionIds",
          1,
        ]);

        expect(paths).toContainEqual([
          "associations",
          "valueIds",
          0,
        ]);

        expect(paths).toContainEqual([
          "associations",
          "aspirationIds",
          0,
        ]);

        expect(paths).toContainEqual([
          "associations",
          "tags",
          1,
        ]);
      }
    });

    it("reports duplicate identifiers in every collection", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            associations: {
              ...emptyAssociations,

              visionIds: ["vision-1", "vision-1"],
              valueIds: ["value-1", "value-1"],

              aspirationIds: [
                "aspiration-1",
                "aspiration-1",
              ],
            },
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        for (const field of [
          "visionIds",
          "valueIds",
          "aspirationIds",
        ]) {
          expect(paths).toContainEqual([
            "associations",
            field,
            1,
          ]);
        }
      }
    });

    it("reports title and association errors alongside invalid revision references", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            title: "",
            measurementRevision: 0,
            planningRevision: -1,
            structuralVersion: 0,

            associations: {
              ...emptyAssociations,
              tags: ["Learning", "learning"],
            },
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual(["title"]);

        expect(paths).toContainEqual([
          "measurementRevision",
        ]);

        expect(paths).toContainEqual([
          "planningRevision",
        ]);

        expect(paths).toContainEqual([
          "structuralVersion",
        ]);

        expect(paths).toContainEqual([
          "associations",
          "tags",
          1,
        ]);
      }
    });

    it("does not report unrelated valid association fields as invalid", () => {
      const result =
        goalConfigurationRevisionSchema.safeParse(
          createInitialRevision({
            associations: {
              ...populatedAssociations,
              visionIds: ["invalid/path"],
            },
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        const paths =
          result.error.issues.map(
            (issue) => issue.path,
          );

        expect(paths).toContainEqual([
          "associations",
          "visionIds",
          0,
        ]);

        for (const field of [
          "categoryId",
          "valueIds",
          "aspirationIds",
          "tags",
        ]) {
          expect(
            paths.some(
              (path) =>
                path[0] === "associations" &&
                path[1] === field,
            ),
          ).toBe(false);
        }
      }
    });
  },
);

/* =========================================================
   Historical title changes
   ========================================================= */

describe(
  "Goal configuration revision historical title changes",
  () => {
    it.each([
      {
        label: "ordinary title change",
        previousTitle: "Learn Albanian",
        subsequentTitle: "Become fluent in Albanian",
      },
      {
        label: "shortened title",
        previousTitle: "Improve my Albanian vocabulary",
        subsequentTitle: "Learn Albanian",
      },
      {
        label: "capitalization change",
        previousTitle: "learn albanian",
        subsequentTitle: "Learn Albanian",
      },
      {
        label: "multilingual title change",
        previousTitle: "Learn Albanian",
        subsequentTitle: "Mëso shqip",
      },
      {
        label: "emoji addition",
        previousTitle: "Personal growth",
        subsequentTitle: "Personal growth 🌱",
      },
      {
        label: "unchanged title",
        previousTitle: "Learn Albanian",
        subsequentTitle: "Learn Albanian",
      },
    ])(
      "preserves the historical title during $label",
      ({
        previousTitle,
        subsequentTitle,
      }) => {
        const previous =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              title: previousTitle,
            }),
          );

        const previousSnapshot =
          structuredClone(previous);

        const subsequent =
          goalConfigurationRevisionSchema.parse(
            createSubsequentRevision({
              title: subsequentTitle,
            }),
          );

        expect(previous).toEqual(
          previousSnapshot,
        );

        expect(previous.title).toBe(
          previousTitle,
        );

        expect(subsequent.title).toBe(
          subsequentTitle,
        );

        expect(subsequent.previousRevision).toBe(
          previous.revision,
        );
      },
    );
  },
);

/* =========================================================
   Historical association changes
   ========================================================= */

describe(
  "Goal configuration revision historical association changes",
  () => {
    const associationChanges: {
      label: string;
      previous: GoalAssociations;
      subsequent: GoalAssociations;
    }[] = [
      {
        label: "category addition",
        previous: emptyAssociations,
        subsequent: {
          ...emptyAssociations,
          categoryId: "category-career",
        },
      },
      {
        label: "category replacement",
        previous: {
          ...emptyAssociations,
          categoryId: "category-career",
        },
        subsequent: {
          ...emptyAssociations,
          categoryId: "category-learning",
        },
      },
      {
        label: "category removal",
        previous: {
          ...emptyAssociations,
          categoryId: "category-career",
        },
        subsequent: emptyAssociations,
      },
      {
        label: "vision addition",
        previous: emptyAssociations,
        subsequent: {
          ...emptyAssociations,
          visionIds: ["vision-1"],
        },
      },
      {
        label: "vision removal",
        previous: {
          ...emptyAssociations,
          visionIds: ["vision-1", "vision-2"],
        },
        subsequent: {
          ...emptyAssociations,
          visionIds: ["vision-2"],
        },
      },
      {
        label: "value replacement",
        previous: {
          ...emptyAssociations,
          valueIds: ["value-1"],
        },
        subsequent: {
          ...emptyAssociations,
          valueIds: ["value-2"],
        },
      },
      {
        label: "aspiration addition",
        previous: emptyAssociations,
        subsequent: {
          ...emptyAssociations,
          aspirationIds: ["aspiration-1"],
        },
      },
      {
        label: "aspiration removal",
        previous: {
          ...emptyAssociations,
          aspirationIds: ["aspiration-1"],
        },
        subsequent: emptyAssociations,
      },
      {
        label: "tag addition",
        previous: {
          ...emptyAssociations,
          tags: ["Learning"],
        },
        subsequent: {
          ...emptyAssociations,
          tags: ["Learning", "Career"],
        },
      },
      {
        label: "tag removal",
        previous: {
          ...emptyAssociations,
          tags: ["Learning", "Career"],
        },
        subsequent: {
          ...emptyAssociations,
          tags: ["Career"],
        },
      },
      {
        label: "tag capitalization change",
        previous: {
          ...emptyAssociations,
          tags: ["learning"],
        },
        subsequent: {
          ...emptyAssociations,
          tags: ["Learning"],
        },
      },
      {
        label: "association reordering",
        previous: {
          ...emptyAssociations,
          visionIds: ["vision-1", "vision-2"],
          tags: ["Learning", "Career"],
        },
        subsequent: {
          ...emptyAssociations,
          visionIds: ["vision-2", "vision-1"],
          tags: ["Career", "Learning"],
        },
      },
      {
        label: "all associations added",
        previous: emptyAssociations,
        subsequent: populatedAssociations,
      },
      {
        label: "all associations removed",
        previous: populatedAssociations,
        subsequent: emptyAssociations,
      },
      {
        label: "unchanged associations",
        previous: populatedAssociations,
        subsequent: populatedAssociations,
      },
    ];

    it.each(associationChanges)(
      "preserves historical associations during $label",
      ({
        previous,
        subsequent,
      }) => {
        const previousRevision =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              associations:
                structuredClone(previous),
            }),
          );

        const previousSnapshot =
          structuredClone(previousRevision);

        const subsequentRevision =
          goalConfigurationRevisionSchema.parse(
            createSubsequentRevision({
              associations:
                structuredClone(subsequent),
            }),
          );

        expect(previousRevision).toEqual(
          previousSnapshot,
        );

        expect(
          previousRevision.associations,
        ).toEqual(previous);

        expect(
          subsequentRevision.associations,
        ).toEqual(subsequent);

        expect(
          subsequentRevision.previousRevision,
        ).toBe(previousRevision.revision);
      },
    );
  },
);

/* =========================================================
   Input immutability
   ========================================================= */

describe(
  "Goal configuration revision input immutability",
  () => {
    it("does not mutate a valid input document", () => {
      const input =
        createInitialRevision({
          associations:
            structuredClone(
              populatedAssociations,
            ),
        });

      const original =
        structuredClone(input);

      goalConfigurationRevisionSchema.parse(
        input,
      );

      expect(input).toEqual(original);
    });

    it("does not mutate input during title normalization", () => {
      const input =
        createInitialRevision({
          title: "  Learn Albanian  ",
        });

      const original =
        structuredClone(input);

      const result =
        goalConfigurationRevisionSchema.parse(
          input,
        );

      expect(input).toEqual(original);

      expect(result.title).toBe(
        "Learn Albanian",
      );

      expect(input.title).toBe(
        "  Learn Albanian  ",
      );
    });

    it("does not mutate input during tag normalization", () => {
      const input =
        createInitialRevision({
          associations: {
            ...emptyAssociations,
            tags: [
              "  Learning  ",
              " Career ",
            ],
          },
        });

      const original =
        structuredClone(input);

      const result =
        goalConfigurationRevisionSchema.parse(
          input,
        );

      expect(input).toEqual(original);

      expect(result.associations.tags).toEqual([
        "Learning",
        "Career",
      ]);
    });

    it("does not mutate an invalid input document", () => {
      const input =
        createInitialRevision({
          title: "   ",

          associations: {
            ...emptyAssociations,
            tags: ["Learning", "learning"],
          },
        });

      const original =
        structuredClone(input);

      const result =
        goalConfigurationRevisionSchema.safeParse(
          input,
        );

      expect(result.success).toBe(false);
      expect(input).toEqual(original);
    });

    it("accepts a frozen valid input document", () => {
      const associations = {
        ...structuredClone(
          populatedAssociations,
        ),
      };

      Object.freeze(associations.visionIds);
      Object.freeze(associations.valueIds);
      Object.freeze(associations.aspirationIds);
      Object.freeze(associations.tags);
      Object.freeze(associations);

      const input = Object.freeze(
        createInitialRevision({
          associations,
        }),
      );

      expect(
        goalConfigurationRevisionSchema.parse(
          input,
        ),
      ).toEqual(input);
    });

    it("rejects a frozen invalid input without mutation", () => {
      const tags = Object.freeze([
        "Learning",
        "learning",
      ]);

      const associations = Object.freeze({
        ...emptyAssociations,
        tags,
      });

      const input = Object.freeze(
        createInitialRevision({
          associations,
        }),
      );

      expectInvalidRevision(
        input,
        ["associations", "tags", 1],
      );

      expect(tags).toEqual([
        "Learning",
        "learning",
      ]);
    });
  },
);

/* =========================================================
   Parsed snapshot isolation
   ========================================================= */

describe(
  "Goal configuration revision snapshot isolation",
  () => {
    it("creates a distinct parsed root object", () => {
      const input =
        createInitialRevision();

      const result =
        goalConfigurationRevisionSchema.parse(
          input,
        );

      expect(result).not.toBe(input);
    });

    it("creates a distinct association object", () => {
      const associations =
        structuredClone(
          populatedAssociations,
        );

      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(
        result.associations,
      ).not.toBe(associations);
    });

    it.each([
      "visionIds",
      "valueIds",
      "aspirationIds",
      "tags",
    ] as const)(
      "creates a distinct parsed %s array",
      (field) => {
        const associations =
          structuredClone(
            populatedAssociations,
          );

        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              associations,
            }),
          );

        expect(
          result.associations[field],
        ).not.toBe(associations[field]);
      },
    );

    it("isolates parsed snapshots from later input mutation", () => {
      const associations =
        structuredClone(
          populatedAssociations,
        );

      const input =
        createInitialRevision({
          associations,
        });

      const result =
        goalConfigurationRevisionSchema.parse(
          input,
        );

      const snapshot =
        structuredClone(result);

      input.title = "Changed title";

      associations.categoryId =
        "category-changed";

      associations.visionIds.push(
        "vision-new",
      );

      associations.valueIds.push(
        "value-new",
      );

      associations.aspirationIds.push(
        "aspiration-new",
      );

      associations.tags.push(
        "New tag",
      );

      expect(result).toEqual(snapshot);
    });

    it("isolates the original input from parsed output mutation", () => {
      const associations =
        structuredClone(
          populatedAssociations,
        );

      const input =
        createInitialRevision({
          associations,
        });

      const original =
        structuredClone(input);

      const result =
        goalConfigurationRevisionSchema.parse(
          input,
        );

      result.title = "Changed title";

      result.associations.categoryId =
        "category-changed";

      result.associations.visionIds.push(
        "vision-new",
      );

      result.associations.valueIds.push(
        "value-new",
      );

      result.associations.aspirationIds.push(
        "aspiration-new",
      );

      result.associations.tags.push(
        "New tag",
      );

      expect(input).toEqual(original);
    });

    it("isolates revisions parsed from a shared association object", () => {
      const associations =
        structuredClone(
          populatedAssociations,
        );

      const previous =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      const previousSnapshot =
        structuredClone(previous);

      associations.tags.push(
        "New tag",
      );

      associations.visionIds.push(
        "vision-new",
      );

      const subsequent =
        goalConfigurationRevisionSchema.parse(
          createSubsequentRevision({
            associations,
          }),
        );

      expect(previous).toEqual(
        previousSnapshot,
      );

      expect(
        subsequent.associations.tags,
      ).toContain("New tag");

      expect(
        subsequent.associations.visionIds,
      ).toContain("vision-new");
    });

    it("isolates previous revisions from subsequent parsed mutation", () => {
      const associations =
        structuredClone(
          populatedAssociations,
        );

      const previous =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      const subsequent =
        goalConfigurationRevisionSchema.parse(
          createSubsequentRevision({
            associations,
          }),
        );

      const previousSnapshot =
        structuredClone(previous);

      subsequent.title =
        "Changed subsequent title";

      subsequent.associations.tags.push(
        "New tag",
      );

      subsequent.associations.visionIds.push(
        "vision-new",
      );

      subsequent.associations.valueIds.push(
        "value-new",
      );

      subsequent.associations.aspirationIds.push(
        "aspiration-new",
      );

      expect(previous).toEqual(
        previousSnapshot,
      );
    });

    it("preserves previous snapshots after a subsequent validation failure", () => {
      const previous =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations:
              structuredClone(
                populatedAssociations,
              ),
          }),
        );

      const previousSnapshot =
        structuredClone(previous);

      expectInvalidRevision(
        createSubsequentRevision({
          associations: {
            ...previous.associations,
            tags: ["Career", "career"],
          },
        }),
        ["associations", "tags", 1],
      );

      expect(previous).toEqual(
        previousSnapshot,
      );
    });
  },
);

/* =========================================================
   Effective date and timestamp independence
   ========================================================= */

describe(
  "Goal configuration revision date independence",
  () => {
    const dateCases = [
      {
        label: "matching calendar date",
        effectiveDateKey: "2026-12-07",
        createdAt: "2026-12-07T10:00:00Z",
      },
      {
        label: "backdated effective date",
        effectiveDateKey: "2026-11-01",
        createdAt: "2026-12-07T10:00:00Z",
      },
      {
        label: "future effective date",
        effectiveDateKey: "2027-01-01",
        createdAt: "2026-12-07T10:00:00Z",
      },
      {
        label: "positive timezone offset",
        effectiveDateKey: "2027-01-01",
        createdAt: "2027-01-01T00:30:00+14:00",
      },
      {
        label: "negative timezone offset",
        effectiveDateKey: "2026-12-31",
        createdAt: "2026-12-31T23:30:00-12:00",
      },
      {
        label: "leap day",
        effectiveDateKey: "2028-02-29",
        createdAt: "2028-03-01T00:30:00Z",
      },
      {
        label: "minimum effective date",
        effectiveDateKey: "0001-01-01",
        createdAt: "2026-12-07T10:00:00Z",
      },
      {
        label: "maximum effective date",
        effectiveDateKey: "9999-12-31",
        createdAt: "2026-12-07T10:00:00Z",
      },
      {
        label: "high precision timestamp",
        effectiveDateKey: "2026-12-07",
        createdAt: "2026-12-07T10:00:00.123456789Z",
      },
    ];

    it.each(dateCases)(
      "preserves initial revision dates for $label",
      ({
        effectiveDateKey,
        createdAt,
      }) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              effectiveDateKey,
              createdAt,
            }),
          );

        expect(result.effectiveDateKey).toBe(
          effectiveDateKey,
        );

        expect(result.createdAt).toBe(
          createdAt,
        );
      },
    );

    it.each(dateCases)(
      "preserves subsequent revision dates for $label",
      ({
        effectiveDateKey,
        createdAt,
      }) => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createSubsequentRevision({
              effectiveDateKey,
              createdAt,
            }),
          );

        expect(result.effectiveDateKey).toBe(
          effectiveDateKey,
        );

        expect(result.createdAt).toBe(
          createdAt,
        );
      },
    );

    it("does not derive an effective date from a valid timestamp", () => {
      expectInvalidRevision(
        createInitialRevision({
          effectiveDateKey: undefined,
          createdAt: "2026-12-07T10:00:00Z",
        }),
        ["effectiveDateKey"],
      );
    });

    it("does not derive a timestamp from a valid effective date", () => {
      expectInvalidRevision(
        createInitialRevision({
          effectiveDateKey: "2026-12-07",
          createdAt: undefined,
        }),
        ["createdAt"],
      );
    });
  },
);

/* =========================================================
   JSON serialization and round-trip validation
   ========================================================= */

describe(
  "Goal configuration revision serialization",
  () => {
    const serializationCases = [
      {
        label: "initial revision",
        input: createInitialRevision(),
      },
      {
        label: "subsequent revision",
        input: createSubsequentRevision(),
      },
      {
        label: "populated associations",
        input: createInitialRevision({
          associations:
            structuredClone(
              populatedAssociations,
            ),
        }),
      },
      {
        label: "optional reason identifier",
        input: createSubsequentRevision({
          reasonId: "reason-1",
        }),
      },
      {
        label: "Unicode title and tags",
        input: createInitialRevision({
          title: "Mëso shqip 🌱",

          associations: {
            ...emptyAssociations,
            tags: ["Shëndet", "学習"],
          },
        }),
      },
      {
        label: "maximum safe references",
        input: createSubsequentRevision({
          measurementRevision:
            Number.MAX_SAFE_INTEGER,

          planningRevision:
            Number.MAX_SAFE_INTEGER,

          structuralVersion:
            Number.MAX_SAFE_INTEGER,
        }),
      },
      {
        label: "independent date and timestamp",
        input: createSubsequentRevision({
          effectiveDateKey: "2027-01-01",
          createdAt:
            "2027-01-01T00:30:00+14:00",
        }),
      },
      {
        label: "normalized title and tags",
        input: createInitialRevision({
          title: "  Learn Albanian  ",

          associations: {
            ...emptyAssociations,
            tags: [" Learning "],
          },
        }),
      },
    ];

    it.each(serializationCases)(
      "preserves $label through JSON serialization",
      ({ input }) => {
        const parsed =
          goalConfigurationRevisionSchema.parse(
            input,
          );

        const serialized =
          JSON.stringify(parsed);

        const restored =
          goalConfigurationRevisionSchema.parse(
            JSON.parse(serialized),
          );

        expect(restored).toEqual(parsed);

        expect(
          JSON.stringify(restored),
        ).toBe(serialized);
      },
    );

    it("preserves the null initial predecessor", () => {
      const parsed =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      const restored =
        goalConfigurationRevisionSchema.parse(
          JSON.parse(
            JSON.stringify(parsed),
          ),
        );

      expect(restored.previousRevision).toBeNull();
    });

    it("preserves omitted optional fields", () => {
      const parsed =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision(),
        );

      const restored =
        goalConfigurationRevisionSchema.parse(
          JSON.parse(
            JSON.stringify(parsed),
          ),
        );

      expect(restored).not.toHaveProperty(
        "reasonId",
      );

      expect(
        restored.associations,
      ).not.toHaveProperty("categoryId");
    });

    it("safely omits explicitly undefined optional fields", () => {
      const parsed =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            reasonId: undefined,

            associations: {
              ...emptyAssociations,
              categoryId: undefined,
            },
          }),
        );

      const restored =
        goalConfigurationRevisionSchema.parse(
          JSON.parse(
            JSON.stringify(parsed),
          ),
        );

      expect(restored.reasonId).toBeUndefined();

      expect(
        restored.associations.categoryId,
      ).toBeUndefined();

      expect(restored).not.toHaveProperty(
        "reasonId",
      );

      expect(
        restored.associations,
      ).not.toHaveProperty("categoryId");
    });
  },
);

/* =========================================================
   Extended configuration revision histories
   ========================================================= */

describe(
  "Goal configuration revision extended histories",
  () => {
    function createRevisionSequence(
      changes: readonly Record<string, unknown>[],
    ): GoalConfigurationRevision[] {
      return changes.map(
        (change, index) => {
          const revision = index + 1;

          return goalConfigurationRevisionSchema.parse(
            createInitialRevision({
              ...change,

              id:
                `configuration-revision-${revision}`,

              operationId:
                `operation-${revision}`,

              revision,

              previousRevision:
                revision === 1
                  ? null
                  : revision - 1,
            }),
          );
        },
      );
    }

    it("preserves a sequence of historical title changes", () => {
      const titles = [
        "Learn Albanian",
        "Study Albanian daily",
        "Improve my vocabulary",
        "Practice conversation",
        "Become fluent in Albanian",
      ];

      const revisions =
        createRevisionSequence(
          titles.map((title) => ({
            title,
          })),
        );

      expect(
        revisions.map(
          (revision) => revision.title,
        ),
      ).toEqual(titles);

      expect(
        revisions.map(
          (revision) => revision.revision,
        ),
      ).toEqual([1, 2, 3, 4, 5]);

      expect(
        revisions.map(
          (revision) =>
            revision.previousRevision,
        ),
      ).toEqual([null, 1, 2, 3, 4]);
    });

    it("preserves independently advancing references", () => {
      const changes = [
        {
          measurementRevision: 1,
          planningRevision: 1,
          structuralVersion: 1,
        },
        {
          measurementRevision: 1,
          planningRevision: 2,
          structuralVersion: 1,
        },
        {
          measurementRevision: 2,
          planningRevision: 2,
          structuralVersion: 1,
        },
        {
          measurementRevision: 2,
          planningRevision: 2,
          structuralVersion: 2,
        },
        {
          measurementRevision: 2,
          planningRevision: 2,
          structuralVersion: 2,
        },
        {
          measurementRevision: 3,
          planningRevision: 3,
          structuralVersion: 3,
        },
      ];

      const revisions =
        createRevisionSequence(changes);

      expect(
        revisions.map(
          ({
            measurementRevision,
            planningRevision,
            structuralVersion,
          }) => ({
            measurementRevision,
            planningRevision,
            structuralVersion,
          }),
        ),
      ).toEqual(changes);
    });

    it("preserves category addition, replacement, and removal", () => {
      const associations: GoalAssociations[] = [
        structuredClone(emptyAssociations),
        {
          ...emptyAssociations,
          categoryId: "category-career",
        },
        {
          ...emptyAssociations,
          categoryId: "category-learning",
        },
        structuredClone(emptyAssociations),
      ];

      const revisions =
        createRevisionSequence(
          associations.map(
            (associationSnapshot) => ({
              associations:
                associationSnapshot,
            }),
          ),
        );

      expect(
        revisions.map(
          (revision) =>
            revision.associations.categoryId,
        ),
      ).toEqual([
        undefined,
        "category-career",
        "category-learning",
        undefined,
      ]);
    });

    it("preserves association additions and removals across revisions", () => {
      const associations = [
        structuredClone(emptyAssociations),
        structuredClone(populatedAssociations),
        {
          ...structuredClone(
            populatedAssociations,
          ),
          tags: ["Learning"],
        },
        structuredClone(emptyAssociations),
      ];

      const revisions =
        createRevisionSequence(
          associations.map(
            (associationSnapshot) => ({
              associations:
                associationSnapshot,
            }),
          ),
        );

      expect(
        revisions.map(
          (revision) =>
            revision.associations,
        ),
      ).toEqual(associations);
    });

    it("creates independent objects throughout a revision sequence", () => {
      const associations =
        structuredClone(
          populatedAssociations,
        );

      const revisions =
        createRevisionSequence(
          Array.from(
            { length: 10 },
            () => ({
              associations,
            }),
          ),
        );

      expect(
        new Set(revisions).size,
      ).toBe(10);

      expect(
        new Set(
          revisions.map(
            (revision) =>
              revision.associations,
          ),
        ).size,
      ).toBe(10);

      for (const field of [
        "visionIds",
        "valueIds",
        "aspirationIds",
        "tags",
      ] as const) {
        expect(
          new Set(
            revisions.map(
              (revision) =>
                revision.associations[field],
            ),
          ).size,
        ).toBe(10);
      }
    });

    it("preserves a complete revision sequence through JSON serialization", () => {
      const revisions =
        createRevisionSequence([
          {
            title: "Learn Albanian",
          },
          {
            title: "Improve my Albanian",
            planningRevision: 2,
          },
          {
            title: "Practice Albanian daily",
            planningRevision: 2,
            measurementRevision: 2,

            associations:
              structuredClone(
                populatedAssociations,
              ),
          },
        ]);

      const restored =
        z.array(
          goalConfigurationRevisionSchema,
        ).parse(
          JSON.parse(
            JSON.stringify(revisions),
          ),
        );

      expect(restored).toEqual(revisions);
    });

    it("preserves 100 independently parsed historical snapshots", () => {
      const changes = Array.from(
        { length: 100 },
        (_, index) => ({
          title: `Historical title ${index + 1}`,

          measurementRevision:
            Math.floor(index / 10) + 1,

          planningRevision:
            Math.floor(index / 5) + 1,

          structuralVersion:
            Math.floor(index / 20) + 1,

          associations: {
            ...emptyAssociations,

            tags: [
              `Historical tag ${index + 1}`,
            ],
          },
        }),
      );

      const revisions =
        createRevisionSequence(changes);

      expect(revisions).toHaveLength(100);

      for (
        let index = 0;
        index < revisions.length;
        index += 1
      ) {
        const revision = revisions[index];

        expect(revision.revision).toBe(
          index + 1,
        );

        expect(revision.previousRevision).toBe(
          index === 0 ? null : index,
        );

        expect(revision).toMatchObject(
          changes[index],
        );
      }

      expect(
        new Set(
          revisions.map(
            (revision) => revision.id,
          ),
        ).size,
      ).toBe(100);

      expect(
        new Set(
          revisions.map(
            (revision) =>
              revision.operationId,
          ),
        ).size,
      ).toBe(100);

      expect(
        new Set(
          revisions.map(
            (revision) =>
              revision.associations.tags,
          ),
        ).size,
      ).toBe(100);
    });
  },
);

/* =========================================================
   Repeated parsing determinism
   ========================================================= */

describe("configuration revision parsing determinism", () => {
  it.each([1, 10, 50, 100])(
    "produces equivalent initial revisions across %i parses",
    (iterations) => {
      const input = createInitialRevision({
        associations: structuredClone(
          populatedAssociations,
        ),
      });

      const expected =
        goalConfigurationRevisionSchema.parse(input);

      for (let index = 0; index < iterations; index++) {
        const actual =
          goalConfigurationRevisionSchema.parse(input);

        expect(actual).toEqual(expected);
      }
    },
  );

  it.each([1, 10, 50, 100])(
    "produces equivalent subsequent revisions across %i parses",
    (iterations) => {
      const input = createSubsequentRevision({
        title: "Improve conversational Albanian",

        measurementRevision: 7,
        planningRevision: 4,
        structuralVersion: 12,

        associations: structuredClone(
          populatedAssociations,
        ),
      });

      const expected =
        goalConfigurationRevisionSchema.parse(input);

      for (let index = 0; index < iterations; index++) {
        const actual =
          goalConfigurationRevisionSchema.parse(input);

        expect(actual).toEqual(expected);
      }
    },
  );

  it("preserves the original input across repeated parsing", () => {
    const input = createInitialRevision({
      associations: structuredClone(
        populatedAssociations,
      ),
    });

    const original = structuredClone(input);

    for (let index = 0; index < 100; index++) {
      goalConfigurationRevisionSchema.parse(input);
    }

    expect(input).toEqual(original);
  });

  it("creates an independent root object on every parse", () => {
    const input = createInitialRevision();

    const results = Array.from(
      { length: 25 },
      () =>
        goalConfigurationRevisionSchema.parse(input),
    );

    expect(new Set(results).size).toBe(
      results.length,
    );
  });

  it("creates independent association objects on every parse", () => {
    const input = createInitialRevision({
      associations: structuredClone(
        populatedAssociations,
      ),
    });

    const results = Array.from(
      { length: 25 },
      () =>
        goalConfigurationRevisionSchema.parse(input),
    );

    const associations = results.map(
      (result) => result.associations,
    );

    expect(new Set(associations).size).toBe(
      results.length,
    );
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ] as const)(
    "creates independent %s arrays on every parse",
    (field) => {
      const input = createInitialRevision({
        associations: structuredClone(
          populatedAssociations,
        ),
      });

      const results = Array.from(
        { length: 25 },
        () =>
          goalConfigurationRevisionSchema.parse(input),
      );

      const collections = results.map(
        (result) => result.associations[field],
      );

      expect(new Set(collections).size).toBe(
        results.length,
      );
    },
  );

  it("preserves independent empty association collections", () => {
    const input = createInitialRevision();

    const results = Array.from(
      { length: 25 },
      () =>
        goalConfigurationRevisionSchema.parse(input),
    );

    expect(
      new Set(
        results.map(
          (result) => result.associations.visionIds,
        ),
      ).size,
    ).toBe(results.length);

    expect(
      new Set(
        results.map(
          (result) => result.associations.valueIds,
        ),
      ).size,
    ).toBe(results.length);

    expect(
      new Set(
        results.map(
          (result) =>
            result.associations.aspirationIds,
        ),
      ).size,
    ).toBe(results.length);

    expect(
      new Set(
        results.map(
          (result) => result.associations.tags,
        ),
      ).size,
    ).toBe(results.length);
  });

  it("does not allow mutations of parsed results to affect later parses", () => {
    const input = createInitialRevision({
      associations: structuredClone(
        populatedAssociations,
      ),
    });

    const expected =
      goalConfigurationRevisionSchema.parse(input);

    for (let index = 0; index < 25; index++) {
      const result =
        goalConfigurationRevisionSchema.parse(input);

      result.title = `Modified title ${index}`;

      result.measurementRevision = index + 100;
      result.planningRevision = index + 200;
      result.structuralVersion = index + 300;

      result.associations.categoryId =
        `modified-category-${index}`;

      result.associations.visionIds.push(
        `modified-vision-${index}`,
      );

      result.associations.valueIds.push(
        `modified-value-${index}`,
      );

      result.associations.aspirationIds.push(
        `modified-aspiration-${index}`,
      );

      result.associations.tags.push(
        `Modified tag ${index}`,
      );
    }

    const actual =
      goalConfigurationRevisionSchema.parse(input);

    expect(actual).toEqual(expected);
  });

  it("produces consistent validation issues for repeated invalid input", () => {
    const input = createSubsequentRevision({
      title: "",
      measurementRevision: 0,
      planningRevision: -1,
      structuralVersion: 1.5,
    });

    const expected =
      goalConfigurationRevisionSchema.safeParse(input);

    expect(expected.success).toBe(false);

    if (expected.success) {
      throw new Error(
        "Expected invalid configuration revision.",
      );
    }

    for (let index = 0; index < 25; index++) {
      const actual =
        goalConfigurationRevisionSchema.safeParse(
          input,
        );

      expect(actual.success).toBe(false);

      if (actual.success) {
        throw new Error(
          "Expected repeated validation failure.",
        );
      }

      expect(actual.error.issues).toEqual(
        expected.error.issues,
      );
    }
  });

  it("produces consistent duplicate association errors across repeated parsing", () => {
    const input = createInitialRevision({
      associations: {
        visionIds: ["vision-1", "vision-1"],
        valueIds: ["value-1", "value-1"],
        aspirationIds: [
          "aspiration-1",
          "aspiration-1",
        ],
        tags: ["Career", "career"],
      },
    });

    const expected =
      goalConfigurationRevisionSchema.safeParse(input);

    expect(expected.success).toBe(false);

    if (expected.success) {
      throw new Error(
        "Expected duplicate association errors.",
      );
    }

    const paths = expected.error.issues.map(
      (issue) => issue.path,
    );

    expect(paths).toContainEqual([
      "associations",
      "visionIds",
      1,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "valueIds",
      1,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "aspirationIds",
      1,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "tags",
      1,
    ]);

    for (let index = 0; index < 25; index++) {
      const actual =
        goalConfigurationRevisionSchema.safeParse(
          input,
        );

      expect(actual.success).toBe(false);

      if (actual.success) {
        throw new Error(
          "Expected repeated duplicate validation failure.",
        );
      }

      expect(actual.error.issues).toEqual(
        expected.error.issues,
      );
    }
  });

  it("preserves normalization behavior across repeated parsing", () => {
    const input = createInitialRevision({
      title: "  Learn Albanian  ",

      associations: {
        visionIds: [],
        valueIds: [],
        aspirationIds: [],
        tags: [
          "  Career  ",
          "  Personal Growth  ",
        ],
      },
    });

    const original = structuredClone(input);

    for (let index = 0; index < 25; index++) {
      const result =
        goalConfigurationRevisionSchema.parse(input);

      expect(result.title).toBe("Learn Albanian");

      expect(result.associations.tags).toEqual([
        "Career",
        "Personal Growth",
      ]);
    }

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Maximum-size combined configuration snapshots
   ========================================================= */

describe("maximum-size configuration revision snapshots", () => {
  function createMaximumLengthIdentifiers(
    prefix: string,
  ): string[] {
    return Array.from(
      { length: 50 },
      (_, index) =>
        `${prefix}-${index}-`.padEnd(150, "x"),
    );
  }

  function createMaximumLengthTags(): string[] {
    return Array.from(
      { length: 20 },
      (_, index) =>
        `Tag-${index}-`.padEnd(50, "x"),
    );
  }

  function createMaximumAssociations(): GoalAssociations {
    return {
      categoryId: "c".repeat(150),

      visionIds:
        createMaximumLengthIdentifiers("vision"),

      valueIds:
        createMaximumLengthIdentifiers("value"),

      aspirationIds:
        createMaximumLengthIdentifiers("aspiration"),

      tags: createMaximumLengthTags(),
    };
  }

  function createMaximumInitialRevision():
    Record<string, unknown> {
    return createInitialRevision({
      id: "i".repeat(150),
      userId: "u".repeat(150),
      goalId: "g".repeat(150),
      operationId: "o".repeat(150),
      reasonId: "r".repeat(150),

      title: "T".repeat(200),

      measurementRevision:
        Number.MAX_SAFE_INTEGER,

      planningRevision:
        Number.MAX_SAFE_INTEGER,

      structuralVersion:
        Number.MAX_SAFE_INTEGER,

      associations: createMaximumAssociations(),
    });
  }

  function createMaximumSubsequentRevision():
    Record<string, unknown> {
    return createMaximumInitialRevisionWithOverrides({
      revision: Number.MAX_SAFE_INTEGER,

      previousRevision:
        Number.MAX_SAFE_INTEGER - 1,
    });
  }

  function createMaximumInitialRevisionWithOverrides(
    overrides: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      ...createMaximumInitialRevision(),
      ...overrides,
    };
  }

  it("accepts an initial revision with all supported field boundaries", () => {
    const input = createMaximumInitialRevision();

    const result =
      goalConfigurationRevisionSchema.parse(input);

    expect(result).toEqual(input);

    expect(result.title).toHaveLength(200);

    expect(result.id).toHaveLength(150);
    expect(result.userId).toHaveLength(150);
    expect(result.goalId).toHaveLength(150);
    expect(result.operationId).toHaveLength(150);
    expect(result.reasonId).toHaveLength(150);

    expect(result.revision).toBe(1);
    expect(result.previousRevision).toBeNull();
  });

  it("accepts a subsequent revision with all supported field boundaries", () => {
    const input =
      createMaximumSubsequentRevision();

    const result =
      goalConfigurationRevisionSchema.parse(input);

    expect(result).toEqual(input);

    expect(result.revision).toBe(
      Number.MAX_SAFE_INTEGER,
    );

    expect(result.previousRevision).toBe(
      Number.MAX_SAFE_INTEGER - 1,
    );
  });

  it("preserves maximum independent revision references", () => {
    const result =
      goalConfigurationRevisionSchema.parse(
        createMaximumInitialRevision(),
      );

    expect(result.measurementRevision).toBe(
      Number.MAX_SAFE_INTEGER,
    );

    expect(result.planningRevision).toBe(
      Number.MAX_SAFE_INTEGER,
    );

    expect(result.structuralVersion).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
  ] as const)(
    "preserves all 50 maximum-length %s identifiers",
    (field) => {
      const result =
        goalConfigurationRevisionSchema.parse(
          createMaximumInitialRevision(),
        );

      const identifiers =
        result.associations[field];

      expect(identifiers).toHaveLength(50);

      expect(new Set(identifiers).size).toBe(50);

      for (const identifier of identifiers) {
        expect(identifier).toHaveLength(150);
      }
    },
  );

  it("preserves all 20 maximum-length tags", () => {
    const result =
      goalConfigurationRevisionSchema.parse(
        createMaximumInitialRevision(),
      );

    expect(result.associations.tags).toHaveLength(
      20,
    );

    expect(
      new Set(result.associations.tags).size,
    ).toBe(20);

    for (const tag of result.associations.tags) {
      expect(tag).toHaveLength(50);
    }
  });

  it("preserves a maximum-length category identifier", () => {
    const result =
      goalConfigurationRevisionSchema.parse(
        createMaximumInitialRevision(),
      );

    expect(
      result.associations.categoryId,
    ).toHaveLength(150);
  });

  it("preserves maximum-sized association ordering", () => {
    const associations =
      createMaximumAssociations();

    associations.visionIds.reverse();
    associations.valueIds.reverse();
    associations.aspirationIds.reverse();
    associations.tags.reverse();

    const result =
      goalConfigurationRevisionSchema.parse(
        createMaximumInitialRevisionWithOverrides({
          associations,
        }),
      );

    expect(result.associations).toEqual(
      associations,
    );
  });

  it("supports maximum-sized Unicode snapshots", () => {
    function createUnicodeIdentifiers(
      prefix: string,
    ): string[] {
      return Array.from(
        { length: 50 },
        (_, index) =>
          `${prefix}-${index}-`.padEnd(150, "界"),
      );
    }

    const associations: GoalAssociations = {
      categoryId: "界".repeat(150),

      visionIds:
        createUnicodeIdentifiers("vision"),

      valueIds:
        createUnicodeIdentifiers("value"),

      aspirationIds:
        createUnicodeIdentifiers("aspiration"),

      tags: Array.from(
        { length: 20 },
        (_, index) =>
          `Tag-${index}-`.padEnd(50, "界"),
      ),
    };

    const input =
      createMaximumInitialRevisionWithOverrides({
        title: "界".repeat(200),
        associations,
      });

    const result =
      goalConfigurationRevisionSchema.parse(input);

    expect(result).toEqual(input);
  });

  it("supports maximum-sized snapshots containing supplementary Unicode characters", () => {
    const associations =
      createMaximumAssociations();

    associations.categoryId = "🌴".repeat(75);

    associations.tags = Array.from(
      { length: 20 },
      (_, index) =>
        `${index.toString().padStart(2, "0")}${"🌴".repeat(24)}`,
    );

    const input =
      createMaximumInitialRevisionWithOverrides({
        title: "🌴".repeat(100),
        associations,
      });

    const result =
      goalConfigurationRevisionSchema.parse(input);

    expect(result).toEqual(input);

    expect(result.title).toHaveLength(200);

    expect(
      result.associations.categoryId,
    ).toHaveLength(150);

    for (const tag of result.associations.tags) {
      expect(tag).toHaveLength(50);
    }
  });

  it("preserves a maximum-sized snapshot through JSON serialization", () => {
    const original =
      goalConfigurationRevisionSchema.parse(
        createMaximumSubsequentRevision(),
      );

    const serialized = JSON.stringify(original);

    const restored =
      goalConfigurationRevisionSchema.parse(
        JSON.parse(serialized),
      );

    expect(restored).toEqual(original);

    expect(restored).not.toBe(original);

    expect(restored.associations).not.toBe(
      original.associations,
    );
  });

  it("does not mutate a maximum-sized input document", () => {
    const input =
      createMaximumSubsequentRevision();

    const original = structuredClone(input);

    goalConfigurationRevisionSchema.parse(input);

    expect(input).toEqual(original);
  });

  it("isolates independently parsed maximum-sized snapshots", () => {
    const input =
      createMaximumSubsequentRevision();

    const first =
      goalConfigurationRevisionSchema.parse(input);

    const second =
      goalConfigurationRevisionSchema.parse(input);

    const expected = structuredClone(second);

    first.title = "Modified title";

    first.associations.categoryId =
      "modified-category";

    first.associations.visionIds[0] =
      "modified-vision";

    first.associations.valueIds[0] =
      "modified-value";

    first.associations.aspirationIds[0] =
      "modified-aspiration";

    first.associations.tags[0] =
      "Modified tag";

    expect(second).toEqual(expected);

    expect(
      goalConfigurationRevisionSchema.parse(input),
    ).toEqual(expected);
  });

  it("rejects an oversized title within an otherwise maximum-sized snapshot", () => {
    expectInvalidRevision(
      createMaximumInitialRevisionWithOverrides({
        title: "T".repeat(201),
      }),
      ["title"],
    );
  });

  it("rejects an oversized category identifier within a maximum-sized snapshot", () => {
    const associations =
      createMaximumAssociations();

    associations.categoryId = "c".repeat(151);

    expectInvalidRevision(
      createMaximumInitialRevisionWithOverrides({
        associations,
      }),
      ["associations", "categoryId"],
    );
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
  ] as const)(
    "rejects an additional identifier in maximum-sized %s",
    (field) => {
      const associations =
        createMaximumAssociations();

      associations[field].push(
        "additional-identifier",
      );

      expectInvalidRevision(
        createMaximumInitialRevisionWithOverrides({
          associations,
        }),
        ["associations", field],
      );
    },
  );

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
  ] as const)(
    "rejects an oversized identifier in maximum-sized %s",
    (field) => {
      const associations =
        createMaximumAssociations();

      associations[field][49] =
        "x".repeat(151);

      expectInvalidRevision(
        createMaximumInitialRevisionWithOverrides({
          associations,
        }),
        ["associations", field, 49],
      );
    },
  );

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
  ] as const)(
    "rejects a duplicate identifier in maximum-sized %s",
    (field) => {
      const associations =
        createMaximumAssociations();

      associations[field][49] =
        associations[field][0]!;

      expectInvalidRevision(
        createMaximumInitialRevisionWithOverrides({
          associations,
        }),
        ["associations", field, 49],
      );
    },
  );

  it("rejects an additional tag in a maximum-sized snapshot", () => {
    const associations =
      createMaximumAssociations();

    associations.tags.push("Additional tag");

    expectInvalidRevision(
      createMaximumInitialRevisionWithOverrides({
        associations,
      }),
      ["associations", "tags"],
    );
  });

  it("rejects an oversized tag in a maximum-sized snapshot", () => {
    const associations =
      createMaximumAssociations();

    associations.tags[19] = "T".repeat(51);

    expectInvalidRevision(
      createMaximumInitialRevisionWithOverrides({
        associations,
      }),
      ["associations", "tags", 19],
    );
  });

  it("rejects a duplicate tag in a maximum-sized snapshot", () => {
    const associations =
      createMaximumAssociations();

    associations.tags[19] =
      associations.tags[0]!.toUpperCase();

    expectInvalidRevision(
      createMaximumInitialRevisionWithOverrides({
        associations,
      }),
      ["associations", "tags", 19],
    );
  });

  it.each([
    "measurementRevision",
    "planningRevision",
    "structuralVersion",
  ] as const)(
    "rejects an unsafe %s within a maximum-sized snapshot",
    (field) => {
      expectInvalidRevision(
        createMaximumInitialRevisionWithOverrides({
          [field]: Number.MAX_SAFE_INTEGER + 1,
        }),
        [field],
      );
    },
  );

  it("reports multiple boundary violations within the same snapshot", () => {
    const associations =
      createMaximumAssociations();

    associations.visionIds.push(
      "additional-vision",
    );

    associations.valueIds[49] =
      "x".repeat(151);

    associations.aspirationIds[49] =
      associations.aspirationIds[0]!;

    associations.tags.push("Additional tag");

    const result =
      goalConfigurationRevisionSchema.safeParse(
        createMaximumInitialRevisionWithOverrides({
          title: "T".repeat(201),
          associations,
        }),
      );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected maximum snapshot boundary violations.",
      );
    }

    const paths = result.error.issues.map(
      (issue) => issue.path,
    );

    expect(paths).toContainEqual(["title"]);

    expect(paths).toContainEqual([
      "associations",
      "visionIds",
    ]);

    expect(paths).toContainEqual([
      "associations",
      "valueIds",
      49,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "aspirationIds",
      49,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "tags",
    ]);
  });
});

/* =========================================================
   Sparse and incomplete association arrays
   ========================================================= */

describe("configuration revision sparse association arrays", () => {
  const associationFields = [
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ] as const;

  type AssociationField =
    (typeof associationFields)[number];

  function createRevisionWithCollection(
    field: AssociationField,
    collection: unknown[],
    subsequent = false,
  ): Record<string, unknown> {
    const associations = {
      ...structuredClone(emptyAssociations),
      [field]: collection,
    };

    const overrides = { associations };

    return subsequent
      ? createSubsequentRevision(overrides)
      : createInitialRevision(overrides);
  }

  function createSparseCollection(
    missingIndex: number,
  ): string[] {
    const collection = [
      "entry-1",
      "entry-2",
      "entry-3",
    ];

    delete collection[missingIndex];

    return collection;
  }

  describe.each(associationFields)(
    "%s sparse array validation",
    (field) => {
      it("accepts a genuinely empty collection", () => {
        const result =
          goalConfigurationRevisionSchema.parse(
            createRevisionWithCollection(
              field,
              [],
            ),
          );

        expect(
          result.associations[field],
        ).toEqual([]);
      });

      it("accepts a fully populated collection", () => {
        const collection = [
          "entry-1",
          "entry-2",
          "entry-3",
        ];

        const result =
          goalConfigurationRevisionSchema.parse(
            createRevisionWithCollection(
              field,
              collection,
            ),
          );

        expect(
          result.associations[field],
        ).toEqual(collection);
      });

      it.each([0, 1, 2])(
        "rejects a missing element at index %i",
        (missingIndex) => {
          const collection =
            createSparseCollection(missingIndex);

          expect(collection).toHaveLength(3);

          expect(
            Object.hasOwn(
              collection,
              missingIndex,
            ),
          ).toBe(false);

          expectInvalidRevision(
            createRevisionWithCollection(
              field,
              collection,
            ),
            [
              "associations",
              field,
              missingIndex,
            ],
          );
        },
      );

      it.each([0, 1, 2])(
        "rejects a missing element at index %i in a subsequent revision",
        (missingIndex) => {
          const collection =
            createSparseCollection(missingIndex);

          expectInvalidRevision(
            createRevisionWithCollection(
              field,
              collection,
              true,
            ),
            [
              "associations",
              field,
              missingIndex,
            ],
          );
        },
      );

      it.each([1, 3, 10])(
        "rejects an entirely sparse array of length %i",
        (length) => {
          const collection =
            new Array<string>(length);

          expect(collection).toHaveLength(
            length,
          );

          expect(
            Object.keys(collection),
          ).toHaveLength(0);

          expectInvalidRevision(
            createRevisionWithCollection(
              field,
              collection,
            ),
            ["associations", field, 0],
          );
        },
      );

      it.each([0, 1, 2])(
        "rejects explicit undefined at index %i",
        (index) => {
          const collection: unknown[] = [
            "entry-1",
            "entry-2",
            "entry-3",
          ];

          collection[index] = undefined;

          expect(
            Object.hasOwn(collection, index),
          ).toBe(true);

          expectInvalidRevision(
            createRevisionWithCollection(
              field,
              collection,
            ),
            ["associations", field, index],
          );
        },
      );

      it.each([0, 1, 2])(
        "rejects explicit null at index %i",
        (index) => {
          const collection: unknown[] = [
            "entry-1",
            "entry-2",
            "entry-3",
          ];

          collection[index] = null;

          expectInvalidRevision(
            createRevisionWithCollection(
              field,
              collection,
            ),
            ["associations", field, index],
          );
        },
      );

      it("rejects multiple missing elements", () => {
        const collection = [
          "entry-1",
          "entry-2",
          "entry-3",
          "entry-4",
          "entry-5",
        ];

        delete collection[1];
        delete collection[3];

        const result =
          goalConfigurationRevisionSchema.safeParse(
            createRevisionWithCollection(
              field,
              collection,
            ),
          );

        expect(result.success).toBe(false);

        if (result.success) {
          throw new Error(
            "Expected sparse collection rejection.",
          );
        }

        const paths = result.error.issues.map(
          (issue) => issue.path,
        );

        expect(paths).toContainEqual([
          "associations",
          field,
          1,
        ]);

        expect(paths).toContainEqual([
          "associations",
          field,
          3,
        ]);
      });

      it("rejects a sparse collection at its maximum supported length", () => {
        const maximumLength =
          field === "tags" ? 20 : 50;

        const collection = Array.from(
          { length: maximumLength },
          (_, index) => `entry-${index}`,
        );

        const missingIndex =
          maximumLength - 1;

        delete collection[missingIndex];

        expect(collection).toHaveLength(
          maximumLength,
        );

        expectInvalidRevision(
          createRevisionWithCollection(
            field,
            collection,
          ),
          [
            "associations",
            field,
            missingIndex,
          ],
        );
      });

      it("rejects sparse collections after JSON serialization", () => {
        const collection =
          createSparseCollection(1);

        const input =
          createRevisionWithCollection(
            field,
            collection,
          );

        const restored = JSON.parse(
          JSON.stringify(input),
        );

        expect(
          restored.associations[field][1],
        ).toBeNull();

        expectInvalidRevision(
          restored,
          ["associations", field, 1],
        );
      });

      it("does not modify sparse input during failed validation", () => {
        const collection =
          createSparseCollection(1);

        const original =
          structuredClone(collection);

        expectInvalidRevision(
          createRevisionWithCollection(
            field,
            collection,
          ),
          ["associations", field, 1],
        );

        expect(collection).toStrictEqual(
          original,
        );

        expect(
          Object.hasOwn(collection, 1),
        ).toBe(false);

        expect(collection).toHaveLength(3);
      });

      it("accepts the collection after its missing element is restored", () => {
        const collection =
          createSparseCollection(1);

        expectInvalidRevision(
          createRevisionWithCollection(
            field,
            collection,
          ),
          ["associations", field, 1],
        );

        collection[1] = "entry-2";

        const result =
          goalConfigurationRevisionSchema.parse(
            createRevisionWithCollection(
              field,
              collection,
            ),
          );

        expect(
          result.associations[field],
        ).toEqual([
          "entry-1",
          "entry-2",
          "entry-3",
        ]);
      });
    },
  );

  it("rejects sparse arrays across all association collections", () => {
    const input = createInitialRevision({
      associations: {
        visionIds:
          createSparseCollection(0),

        valueIds:
          createSparseCollection(1),

        aspirationIds:
          createSparseCollection(2),

        tags:
          new Array<string>(1),
      },
    });

    const result =
      goalConfigurationRevisionSchema.safeParse(
        input,
      );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected sparse association rejection.",
      );
    }

    const paths = result.error.issues.map(
      (issue) => issue.path,
    );

    expect(paths).toContainEqual([
      "associations",
      "visionIds",
      0,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "valueIds",
      1,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "aspirationIds",
      2,
    ]);

    expect(paths).toContainEqual([
      "associations",
      "tags",
      0,
    ]);
  });

  it("does not contaminate valid snapshots when sparse collections are rejected", () => {
    const validInput = createInitialRevision({
      associations: structuredClone(
        populatedAssociations,
      ),
    });

    const first =
      goalConfigurationRevisionSchema.parse(
        validInput,
      );

    const expected = structuredClone(first);

    for (const field of associationFields) {
      expectInvalidRevision(
        createRevisionWithCollection(
          field,
          createSparseCollection(1),
        ),
        ["associations", field, 1],
      );
    }

    const second =
      goalConfigurationRevisionSchema.parse(
        validInput,
      );

    expect(first).toEqual(expected);
    expect(second).toEqual(expected);
    expect(second).not.toBe(first);
  });
});

/* =========================================================
   Configuration revision validation failure isolation
   ========================================================= */

describe("configuration revision validation failure isolation", () => {
  const invalidCases: {
    name: string;
    overrides: Record<string, unknown>;
    path: (string | number)[];
  }[] = [
    {
      name: "invalid title",
      overrides: {
        title: "",
      },
      path: ["title"],
    },
    {
      name: "invalid revision sequence",
      overrides: {
        revision: 3,
        previousRevision: 1,
      },
      path: ["previousRevision"],
    },
    {
      name: "invalid measurement reference",
      overrides: {
        measurementRevision: 0,
      },
      path: ["measurementRevision"],
    },
    {
      name: "invalid planning reference",
      overrides: {
        planningRevision: -1,
      },
      path: ["planningRevision"],
    },
    {
      name: "invalid structural reference",
      overrides: {
        structuralVersion: 1.5,
      },
      path: ["structuralVersion"],
    },
    {
      name: "invalid effective date",
      overrides: {
        effectiveDateKey: "2026-02-30",
      },
      path: ["effectiveDateKey"],
    },
    {
      name: "invalid creation timestamp",
      overrides: {
        createdAt: "invalid-timestamp",
      },
      path: ["createdAt"],
    },
    {
      name: "duplicate vision identifiers",
      overrides: {
        associations: {
          ...structuredClone(emptyAssociations),
          visionIds: ["vision-1", "vision-1"],
        },
      },
      path: ["associations", "visionIds", 1],
    },
    {
      name: "duplicate value identifiers",
      overrides: {
        associations: {
          ...structuredClone(emptyAssociations),
          valueIds: ["value-1", "value-1"],
        },
      },
      path: ["associations", "valueIds", 1],
    },
    {
      name: "duplicate aspiration identifiers",
      overrides: {
        associations: {
          ...structuredClone(emptyAssociations),
          aspirationIds: [
            "aspiration-1",
            "aspiration-1",
          ],
        },
      },
      path: [
        "associations",
        "aspirationIds",
        1,
      ],
    },
    {
      name: "duplicate tags",
      overrides: {
        associations: {
          ...structuredClone(emptyAssociations),
          tags: ["Career", "career"],
        },
      },
      path: ["associations", "tags", 1],
    },
    {
      name: "invalid category identifier",
      overrides: {
        associations: {
          ...structuredClone(emptyAssociations),
          categoryId: "invalid/category",
        },
      },
      path: ["associations", "categoryId"],
    },
  ];

  function createValidIsolationInput():
    Record<string, unknown> {
    return createSubsequentRevision({
      title: "Improve conversational Albanian",

      measurementRevision: 7,
      planningRevision: 4,
      structuralVersion: 12,

      associations: structuredClone(
        populatedAssociations,
      ),
    });
  }

  describe.each(invalidCases)(
    "$name",
    ({ overrides, path }) => {
      it("does not affect subsequent successful parsing", () => {
        const validInput =
          createValidIsolationInput();

        const expected =
          goalConfigurationRevisionSchema.parse(
            validInput,
          );

        const invalidInput =
          createSubsequentRevision(
            structuredClone(overrides),
          );

        expectInvalidRevision(
          invalidInput,
          path,
        );

        const actual =
          goalConfigurationRevisionSchema.parse(
            validInput,
          );

        expect(actual).toEqual(expected);

        expect(actual).not.toBe(expected);

        expect(actual.associations).not.toBe(
          expected.associations,
        );
      });

      it("does not mutate previously parsed snapshots", () => {
        const validInput =
          createValidIsolationInput();

        const previous =
          goalConfigurationRevisionSchema.parse(
            validInput,
          );

        const original =
          structuredClone(previous);

        expectInvalidRevision(
          createSubsequentRevision(
            structuredClone(overrides),
          ),
          path,
        );

        expect(previous).toEqual(original);
      });

      it("does not mutate invalid input", () => {
        const input =
          createSubsequentRevision(
            structuredClone(overrides),
          );

        const original =
          structuredClone(input);

        expectInvalidRevision(input, path);

        expect(input).toStrictEqual(original);
      });
    },
  );

  it("recovers from repeated alternating valid and invalid operations", () => {
    const validInput =
      createValidIsolationInput();

    const expected =
      goalConfigurationRevisionSchema.parse(
        validInput,
      );

    for (let iteration = 0; iteration < 10; iteration++) {
      for (const invalidCase of invalidCases) {
        expectInvalidRevision(
          createSubsequentRevision(
            structuredClone(
              invalidCase.overrides,
            ),
          ),
          invalidCase.path,
        );

        const actual =
          goalConfigurationRevisionSchema.parse(
            validInput,
          );

        expect(actual).toEqual(expected);
      }
    }
  });

  it("recovers after consecutive failures involving different fields", () => {
    const validInput =
      createValidIsolationInput();

    const expected =
      goalConfigurationRevisionSchema.parse(
        validInput,
      );

    for (const invalidCase of invalidCases) {
      expectInvalidRevision(
        createSubsequentRevision(
          structuredClone(
            invalidCase.overrides,
          ),
        ),
        invalidCase.path,
      );
    }

    expect(
      goalConfigurationRevisionSchema.parse(
        validInput,
      ),
    ).toEqual(expected);
  });

  it("does not retain duplicate identifiers between validation operations", () => {
    const associations: GoalAssociations = {
      visionIds: ["shared-vision"],
      valueIds: ["shared-value"],
      aspirationIds: ["shared-aspiration"],
      tags: ["Career"],
    };

    const invalidInput =
      createInitialRevision({
        associations: {
          visionIds: [
            "shared-vision",
            "shared-vision",
          ],

          valueIds: [
            "shared-value",
            "shared-value",
          ],

          aspirationIds: [
            "shared-aspiration",
            "shared-aspiration",
          ],

          tags: ["Career", "career"],
        },
      });

    expectInvalidRevision(
      invalidInput,
      ["associations", "visionIds", 1],
    );

    for (let index = 0; index < 25; index++) {
      const result =
        goalConfigurationRevisionSchema.parse(
          createInitialRevision({
            associations,
          }),
        );

      expect(result.associations).toEqual(
        associations,
      );
    }
  });

  it("does not retain previous validation issues after input correction", () => {
    const input =
      createSubsequentRevision({
        title: "",
        measurementRevision: 0,
        planningRevision: -1,
        structuralVersion: 1.5,
      });

    expectInvalidRevision(input, ["title"]);

    input.title = "Corrected title";
    input.measurementRevision = 3;
    input.planningRevision = 5;
    input.structuralVersion = 7;

    const result =
      goalConfigurationRevisionSchema.safeParse(
        input,
      );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(
        "Corrected configuration should be valid.",
      );
    }

    expect(result.data.title).toBe(
      "Corrected title",
    );

    expect(result.data.measurementRevision).toBe(
      3,
    );

    expect(result.data.planningRevision).toBe(5);

    expect(result.data.structuralVersion).toBe(7);
  });

  it("isolates thrown parse errors from subsequent successful parsing", () => {
    const validInput =
      createValidIsolationInput();

    const expected =
      goalConfigurationRevisionSchema.parse(
        validInput,
      );

    expect(() =>
      goalConfigurationRevisionSchema.parse(
        createSubsequentRevision({
          title: "",
        }),
      ),
    ).toThrow(z.ZodError);

    const actual =
      goalConfigurationRevisionSchema.parse(
        validInput,
      );

    expect(actual).toEqual(expected);
  });

  it("does not expose shared mutable validation issue arrays", () => {
    const input =
      createSubsequentRevision({
        title: "",
        measurementRevision: 0,
      });

    const first =
      goalConfigurationRevisionSchema.safeParse(
        input,
      );

    const second =
      goalConfigurationRevisionSchema.safeParse(
        input,
      );

    expect(first.success).toBe(false);
    expect(second.success).toBe(false);

    if (first.success || second.success) {
      throw new Error(
        "Expected independent validation failures.",
      );
    }

    const expected = structuredClone(
      second.error.issues,
    );

    expect(first.error).not.toBe(second.error);

    expect(first.error.issues).not.toBe(
      second.error.issues,
    );

    first.error.issues.splice(
      0,
      first.error.issues.length,
    );

    expect(second.error.issues).toEqual(
      expected,
    );

    const third =
      goalConfigurationRevisionSchema.safeParse(
        input,
      );

    if (third.success) {
      throw new Error(
        "Expected subsequent validation failure.",
      );
    }

    expect(third.error.issues).toEqual(expected);
  });

  it("preserves historical snapshots across mixed successful and failed parsing", () => {
    const snapshots: GoalConfigurationRevision[] =
      [];

    for (let index = 0; index < 20; index++) {
      const input = createInitialRevision({
        id: `configuration-${index}`,

        title: `Historical title ${index}`,

        measurementRevision: index + 1,
        planningRevision: index + 2,
        structuralVersion: index + 3,

        associations: {
          visionIds: [`vision-${index}`],
          valueIds: [`value-${index}`],
          aspirationIds: [`aspiration-${index}`],
          tags: [`Tag ${index}`],
        },
      });

      snapshots.push(
        goalConfigurationRevisionSchema.parse(
          input,
        ),
      );

      expectInvalidRevision(
        createInitialRevision({
          ...input,
          title: "",
        }),
        ["title"],
      );
    }

    expect(snapshots).toHaveLength(20);

    snapshots.forEach((snapshot, index) => {
      expect(snapshot.title).toBe(
        `Historical title ${index}`,
      );

      expect(snapshot.measurementRevision).toBe(
        index + 1,
      );

      expect(snapshot.planningRevision).toBe(
        index + 2,
      );

      expect(snapshot.structuralVersion).toBe(
        index + 3,
      );

      expect(snapshot.associations).toEqual({
        visionIds: [`vision-${index}`],
        valueIds: [`value-${index}`],
        aspirationIds: [`aspiration-${index}`],
        tags: [`Tag ${index}`],
      });
    });
  });
});