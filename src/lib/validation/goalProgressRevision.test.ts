import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import type {
  GoalProgressRecordRevision,
  GoalProgressRevisionType,
  GoalProgressOperation,
} from "@/types/goalProgress";

import {
  goalProgressRevisionTypeSchema,
  goalProgressRecordRevisionSchema,
} from "./goalProgressRevision";

/* =========================================================
   Fixtures
   ========================================================= */

const CREATED_AT =
  "2026-12-07T10:00:00Z";

function createRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return {
    id: "revision-1",

    userId: "user-1",

    goalId: "goal-1",

    recordId: "record-1",

    operationId: "operation-1",

    revision: 1,

    revisionType: "original",

    measurementRevision: 1,

    effectiveDateKey: "2026-12-07",

    operation: {
      type: "set_value",
      value: 100,
    },

    status: "effective",

    createdAt: CREATED_AT,

    ...overrides,
  };
}

function createCorrection(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createRevision({
    id: "revision-2",

    operationId: "operation-2",

    revision: 2,

    revisionType: "correction",

    operation: {
      type: "set_value",
      value: 200,
    },

    createdAt:
      "2026-12-07T11:00:00Z",

    ...overrides,
  });
}

function createVoidRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createRevision({
    id: "revision-2",

    operationId: "operation-2",

    revision: 2,

    revisionType: "void",

    status: "voided",

    createdAt:
      "2026-12-07T11:00:00Z",

    ...overrides,
  });
}

function createRestoreRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createRevision({
    id: "revision-3",

    operationId: "operation-3",

    revision: 3,

    revisionType: "restore",

    status: "effective",

    createdAt:
      "2026-12-07T12:00:00Z",

    ...overrides,
  });
}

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

/* =========================================================
   Type alignment
   ========================================================= */

describe("Progress revision type alignment", () => {
  it("matches the revision type discriminator", () => {
    expectTypeOf<
      z.infer<typeof goalProgressRevisionTypeSchema>
    >().toEqualTypeOf<GoalProgressRevisionType>();
  });

  it("matches persisted progress revisions", () => {
    expectTypeOf<
      z.infer<typeof goalProgressRecordRevisionSchema>
    >().toEqualTypeOf<GoalProgressRecordRevision>();
  });
});

/* =========================================================
   Revision type validation
   ========================================================= */

describe("Progress revision types", () => {
  it.each([
    "original",
    "correction",
    "void",
    "restore",
  ])("accepts revision type %s", (revisionType) => {
    expect(
      goalProgressRevisionTypeSchema.parse(
        revisionType,
      ),
    ).toBe(revisionType);
  });

  it.each([
    { value: "create" },
    { value: "update" },
    { value: "delete" },
    { value: "archive" },
    { value: "effective" },
    { value: "voided" },
    { value: "CORRECTION" },
    { value: "" },
    { value: null },
    { value: undefined },
    { value: 1 },
    { value: true },
    { value: [] },
    { value: {} },
  ])("rejects unsupported revision types", ({ value }) => {
    expect(
      goalProgressRevisionTypeSchema.safeParse(
        value,
      ).success,
    ).toBe(false);

    expect(
      goalProgressRecordRevisionSchema.safeParse({
        ...createRevision(),

        revisionType: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Valid revision documents
   ========================================================= */

describe("Valid progress revision documents", () => {
  it("accepts an original revision", () => {
    const revision = createRevision();

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ),
    ).toEqual(revision);
  });

  it("accepts a correction revision", () => {
    const revision = createCorrection();

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ),
    ).toEqual(revision);
  });

  it("accepts a void revision", () => {
    const revision = createVoidRevision();

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ),
    ).toEqual(revision);
  });

  it("accepts a restoration revision", () => {
    const revision = createRestoreRevision();

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ),
    ).toEqual(revision);
  });

  it("accepts independent measurement revisions", () => {
    const revision = createRevision({
      measurementRevision: 25,
    });

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("accepts backdated effective dates", () => {
    const revision = createCorrection({
      effectiveDateKey: "2026-11-01",
    });

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Original revision consistency
   ========================================================= */

describe("Original revision consistency", () => {
  it.each([
    2,
    3,
    10,
    Number.MAX_SAFE_INTEGER,
  ])("rejects original revision number %s", (revision) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRevision({
          revision,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects an original voided revision", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRevision({
          status: "voided",
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts original notes references", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRevision({
          notesId: "notes-1",
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects mutation reasons on original revisions", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRevision({
          reasonId: "reason-1",
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Correction revision consistency
   ========================================================= */

describe("Correction revision consistency", () => {
  it.each([
    2,
    3,
    10,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts correction revision %s", (revision) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createCorrection({
          revision,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects correction revision number 1", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createCorrection({
          revision: 1,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects voided correction revisions", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createCorrection({
          status: "voided",
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts corrected notes and reason references", () => {
    const revision = createCorrection({
      notesId: "notes-2",

      reasonId: "reason-1",
    });

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ),
    ).toEqual(revision);
  });

  it("does not require a correction reason", () => {
    expect(
      goalProgressRecordRevisionSchema.parse(
        createCorrection(),
      ),
    ).not.toHaveProperty("reasonId");
  });
});

/* =========================================================
   Void revision consistency
   ========================================================= */

describe("Void revision consistency", () => {
  it.each([
    2,
    3,
    10,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts void revision %s", (revision) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createVoidRevision({
          revision,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects void revision number 1", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createVoidRevision({
          revision: 1,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects effective void revisions", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createVoidRevision({
          status: "effective",
        }),
      ).success,
    ).toBe(false);
  });

  it("allows void revisions to retain notes references", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createVoidRevision({
          notesId: "notes-1",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an optional void reason", () => {
    expect(
      goalProgressRecordRevisionSchema.parse(
        createVoidRevision({
          reasonId: "reason-1",
        }),
      ).reasonId,
    ).toBe("reason-1");
  });
});

/* =========================================================
   Restoration revision consistency
   ========================================================= */

describe("Restoration revision consistency", () => {
  it.each([
    3,
    4,
    10,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts restoration revision %s", (revision) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRestoreRevision({
          revision,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    1,
    2,
  ])("rejects premature restoration revision %s", (revision) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRestoreRevision({
          revision,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects voided restoration revisions", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRestoreRevision({
          status: "voided",
        }),
      ).success,
    ).toBe(false);
  });

  it("allows restored notes references", () => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRestoreRevision({
          notesId: "notes-1",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an optional restoration reason", () => {
    expect(
      goalProgressRecordRevisionSchema.parse(
        createRestoreRevision({
          reasonId: "reason-2",
        }),
      ).reasonId,
    ).toBe("reason-2");
  });
});

/* =========================================================
   Complete revision status matrix
   ========================================================= */

describe("Revision type and status compatibility", () => {
  const revisionTypes = [
    "original",
    "correction",
    "void",
    "restore",
  ] as const;

  const statuses = [
    "effective",
    "voided",
  ] as const;

  for (const revisionType of revisionTypes) {
    for (const status of statuses) {
      it(`validates ${revisionType} with ${status}`, () => {
        const revision = createRevision({
          revisionType,

          revision:
            revisionType === "original"
              ? 1
              : 3,

          status,
        });

        const expected =
          revisionType === "void"
            ? status === "voided"
            : status === "effective";

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(expected);
      });
    }
  }
});

/* =========================================================
   Identifier validation
   ========================================================= */

describe("Progress revision identifier integrity", () => {
  const requiredIdentifiers = [
    "id",
    "userId",
    "goalId",
    "recordId",
    "operationId",
  ] as const;

  const invalidIdentifiers = [
    { value: "" },
    { value: " " },
    { value: " invalid" },
    { value: "invalid " },
    { value: "invalid/id" },
    { value: "." },
    { value: ".." },
    { value: "__reserved__" },
    { value: "a".repeat(151) },
    { value: "invalid\nid" },
    { value: null },
    { value: undefined },
    { value: 100 },
    { value: true },
    { value: [] },
    { value: {} },
  ];

  describe.each(requiredIdentifiers)(
    "%s validation",
    (field) => {
      it.each(invalidIdentifiers)(
        "rejects invalid identifier",
        ({ value }) => {
          expect(
            goalProgressRecordRevisionSchema.safeParse({
              ...createRevision(),

              [field]: value,
            }).success,
          ).toBe(false);
        },
      );

      it("accepts maximum-length identifiers", () => {
        expect(
          goalProgressRecordRevisionSchema.safeParse({
            ...createRevision(),

            [field]: "a".repeat(150),
          }).success,
        ).toBe(true);
      });

      it("preserves case-sensitive identifiers", () => {
        const parsed =
          goalProgressRecordRevisionSchema.parse({
            ...createRevision(),

            [field]: "Identifier-ABC",
          });

        expect(parsed[field]).toBe(
          "Identifier-ABC",
        );
      });
    },
  );

  describe.each([
    "notesId",
    "reasonId",
  ] as const)(
    "%s reference validation",
    (field) => {
      it.each(
        invalidIdentifiers.filter(
          ({ value }) => value !== undefined,
        ),
      )("rejects invalid references", ({ value }) => {
        expect(
          goalProgressRecordRevisionSchema.safeParse({
            ...createCorrection(),

            [field]: value,
          }).success,
        ).toBe(false);
      });

      it("accepts an omitted reference", () => {
        expect(
          goalProgressRecordRevisionSchema.safeParse(
            createCorrection(),
          ).success,
        ).toBe(true);
      });

      it("accepts a maximum-length reference", () => {
        expect(
          goalProgressRecordRevisionSchema.safeParse({
            ...createCorrection(),

            [field]: "a".repeat(150),
          }).success,
        ).toBe(true);
      });
    },
  );
});

/* =========================================================
   Revision number validation
   ========================================================= */

describe("Progress revision number integrity", () => {
  describe.each([
    "revision",
    "measurementRevision",
  ] as const)(
    "%s validation",
    (field) => {
      it.each([
        { value: 0 },
        { value: -1 },
        { value: 1.5 },
        { value: Number.NaN },
        { value: Infinity },
        { value: Number.MAX_SAFE_INTEGER + 1 },
        { value: "1" },
        { value: null },
        { value: undefined },
        { value: true },
        { value: [] },
        { value: {} },
      ])("rejects invalid revision numbers", ({ value }) => {
        expect(
          goalProgressRecordRevisionSchema.safeParse({
            ...createCorrection(),

            [field]: value,
          }).success,
        ).toBe(false);
      });

      it("accepts maximum safe integer revisions", () => {
        expect(
          goalProgressRecordRevisionSchema.safeParse({
            ...createCorrection(),

            [field]: Number.MAX_SAFE_INTEGER,
          }).success,
        ).toBe(true);
      });
    },
  );
});

/* =========================================================
   Effective date validation
   ========================================================= */

describe("Progress revision effective dates", () => {
  it.each([
    "2024-02-29",
    "2026-01-01",
    "2026-12-07",
    "2026-12-31",
    "2000-02-29",
  ])("accepts valid date %s", (effectiveDateKey) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRevision({
          effectiveDateKey,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { value: "2026-02-29" },
    { value: "1900-02-29" },
    { value: "2026-02-30" },
    { value: "2026-13-01" },
    { value: "2026-12-32" },
    { value: "2026-1-1" },
    { value: "0000-01-01" },
    { value: "12/07/2026" },
    { value: "2026-12-07T12:00:00Z" },
    { value: "" },
    { value: null },
    { value: undefined },
    { value: 20261207 },
    { value: [] },
    { value: {} },
  ])("rejects invalid effective dates", ({ value }) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse({
        ...createRevision(),

        effectiveDateKey: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Creation timestamp validation
   ========================================================= */

describe("Progress revision timestamps", () => {
  it.each([
    "2026-12-07T10:00:00Z",
    "2026-12-07T10:00:00.123Z",
    "2026-12-07T11:00:00+01:00",
    "2026-12-07T05:00:00-05:00",
  ])("accepts valid timestamp %s", (createdAt) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        createRevision({
          createdAt,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { value: "" },
    { value: "invalid" },
    { value: "2026-12-07" },
    { value: "2026-12-07T10:00:00" },
    { value: "2026-02-30T10:00:00Z" },
    { value: null },
    { value: undefined },
    { value: 100 },
    { value: [] },
    { value: {} },
  ])("rejects invalid timestamps", ({ value }) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse({
        ...createRevision(),

        createdAt: value,
      }).success,
    ).toBe(false);
  });

  it("preserves the revision creation timestamp", () => {
    const revision = createCorrection();

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ).createdAt,
    ).toBe(revision.createdAt);
  });
});

/* =========================================================
   Nested operation validation
   ========================================================= */

describe("Progress revision operation integrity", () => {
  const factories = [
    {
      name: "original",
      create: createRevision,
    },
    {
      name: "correction",
      create: createCorrection,
    },
    {
      name: "void",
      create: createVoidRevision,
    },
    {
      name: "restore",
      create: createRestoreRevision,
    },
  ];

  describe.each(factories)(
    "$name revision operations",
    ({ create }) => {
      it.each(
        operations.map((operation) => ({
          operation,
        })),
      )("accepts $operation.type", ({ operation }) => {
        const revision = create({
          operation,
        });

        expect(
          goalProgressRecordRevisionSchema.parse(
            revision,
          ),
        ).toEqual(revision);
      });

      it.each([
        {
          operation: {
            type: "set_value",
            value: 0.5,
          },
        },
        {
          operation: {
            type: "add_contribution",
            amount: 0,
          },
        },
        {
          operation: {
            type: "subtract_contribution",
            amount: -100,
          },
        },
        {
          operation: {
            type: "set_percentage",
            percentage: 10001,
          },
        },
        {
          operation: {
            type: "record_assessment",
            assessment: 6,
          },
        },
        {
          operation: {
            type: "record_observation",
            value: 100,
            assessmentSlotKey: "2026-02-30",
          },
        },
        {
          operation: {
            type: "unknown",
          },
        },
        {
          operation: null,
        },
        {
          operation: undefined,
        },
        {
          operation: [],
        },
      ])("rejects invalid nested operations", ({ operation }) => {
        expect(
          goalProgressRecordRevisionSchema.safeParse({
            ...create(),

            operation,
          }).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Strict immutable revision documents
   ========================================================= */

describe("Strict progress revision documents", () => {
  it.each([
    "updatedAt",
    "archivedAt",
    "deletedAt",
    "voidedAt",
    "recordedAt",
    "sequence",
    "version",
    "currentRevision",
    "previousValue",
    "resultingValue",
    "notes",
    "reason",
    "expectation",
    "force",
    "unexpected",
  ])("rejects unsupported field %s", (field) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse({
        ...createRevision(),

        [field]: true,
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "userId",
    "goalId",
    "recordId",
    "operationId",
    "revision",
    "revisionType",
    "measurementRevision",
    "effectiveDateKey",
    "operation",
    "status",
    "createdAt",
  ] as const)(
    "requires field %s",
    (field) => {
      expect(
        goalProgressRecordRevisionSchema.safeParse({
          ...createRevision(),

          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    { value: null },
    { value: undefined },
    { value: [] },
    { value: {} },
    { value: "revision" },
    { value: 100 },
    { value: true },
  ])("rejects invalid document inputs", ({ value }) => {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        value,
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Input immutability
   ========================================================= */

describe("Progress revision input immutability", () => {
  it("does not mutate valid revisions", () => {
    const revision = createCorrection({
      notesId: "notes-2",

      reasonId: "reason-1",
    });

    const original = structuredClone(revision);

    goalProgressRecordRevisionSchema.parse(
      revision,
    );

    expect(revision).toEqual(original);
  });

  it("does not mutate invalid revisions", () => {
    const revision = createRestoreRevision({
      revision: 2,
    });

    const original = structuredClone(revision);

    goalProgressRecordRevisionSchema.safeParse(
      revision,
    );

    expect(revision).toEqual(original);
  });

  it("supports frozen revision inputs", () => {
    const revision = createRevision();

    Object.freeze(revision.operation);
    Object.freeze(revision);

    expect(
      goalProgressRecordRevisionSchema.parse(
        revision,
      ),
    ).toEqual(revision);
  });

  it("returns independent parsed operations", () => {
    const revision = createRevision();

    const parsed =
      goalProgressRecordRevisionSchema.parse(
        revision,
      );

    expect(parsed).not.toBe(revision);

    expect(parsed.operation).not.toBe(
      revision.operation,
    );
  });
});