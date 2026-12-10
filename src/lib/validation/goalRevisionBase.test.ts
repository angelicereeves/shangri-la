import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GoalRevisionBase,
} from "@/types/goalRevision";

import {
  goalRevisionBaseFields,
  goalRevisionBaseSchema,
  validateGoalRevisionSequence,
} from "./goalRevisionBase";

/* =========================================================
   Test fixtures
   ========================================================= */

function createRevision(
  overrides: Partial<GoalRevisionBase> = {},
): GoalRevisionBase {
  return {
    id: "revision-1",

    userId: "user-1",

    goalId: "goal-1",

    revision: 1,

    previousRevision: null,

    operationId: "operation-1",

    effectiveDateKey: "2026-12-07",

    createdAt: "2026-12-07T12:00:00.000Z",

    ...overrides,
  };
}

/* =========================================================
   Valid revision documents
   ========================================================= */

describe("goalRevisionBaseSchema", () => {
  describe("valid revision documents", () => {
    it("accepts an initial revision", () => {
      const revision = createRevision();

      expect(
        goalRevisionBaseSchema.parse(revision),
      ).toEqual(revision);
    });

    it("accepts a second revision", () => {
      const revision = createRevision({
        id: "revision-2",

        revision: 2,

        previousRevision: 1,
      });

      expect(
        goalRevisionBaseSchema.safeParse(revision)
          .success,
      ).toBe(true);
    });

    it("accepts a later consecutive revision", () => {
      expect(
        goalRevisionBaseSchema.safeParse(
          createRevision({
            revision: 150,

            previousRevision: 149,
          }),
        ).success,
      ).toBe(true);
    });

    it("accepts the maximum safe revision number", () => {
      expect(
        goalRevisionBaseSchema.safeParse(
          createRevision({
            revision: Number.MAX_SAFE_INTEGER,

            previousRevision:
              Number.MAX_SAFE_INTEGER - 1,
          }),
        ).success,
      ).toBe(true);
    });

    it("accepts an optional reason identifier", () => {
      const revision = createRevision({
        revision: 2,

        previousRevision: 1,

        reasonId: "reason-1",
      });

      expect(
        goalRevisionBaseSchema.parse(revision),
      ).toEqual(revision);
    });

    it("accepts a timestamp containing a timezone offset", () => {
      expect(
        goalRevisionBaseSchema.safeParse(
          createRevision({
            createdAt:
              "2026-12-07T13:00:00+01:00",
          }),
        ).success,
      ).toBe(true);
    });

    it("accepts a valid leap-day effective date", () => {
      expect(
        goalRevisionBaseSchema.safeParse(
          createRevision({
            effectiveDateKey: "2028-02-29",
          }),
        ).success,
      ).toBe(true);
    });

    it("allows an effective date earlier than the recording date", () => {
      expect(
        goalRevisionBaseSchema.safeParse(
          createRevision({
            effectiveDateKey: "2026-11-30",

            createdAt:
              "2026-12-07T12:00:00.000Z",
          }),
        ).success,
      ).toBe(true);
    });
  });

  /* =======================================================
     Required fields
     ======================================================= */

  describe("required fields", () => {
    const requiredFields = [
      "id",
      "userId",
      "goalId",
      "revision",
      "previousRevision",
      "operationId",
      "effectiveDateKey",
      "createdAt",
    ] as const;

    it.each(requiredFields)(
      "rejects a missing %s field",
      (field) => {
        const revision: Partial<GoalRevisionBase> =
          createRevision();

        delete revision[field];

        expect(
          goalRevisionBaseSchema.safeParse(revision)
            .success,
        ).toBe(false);
      },
    );

    it("allows the reason identifier to be omitted", () => {
      const revision = createRevision();

      expect(revision).not.toHaveProperty(
        "reasonId",
      );

      expect(
        goalRevisionBaseSchema.safeParse(revision)
          .success,
      ).toBe(true);
    });
  });

  /* =======================================================
     Identifier validation
     ======================================================= */

  describe("identifier validation", () => {
    const identifierFields = [
      "id",
      "userId",
      "goalId",
      "operationId",
      "reasonId",
    ] as const;

    const invalidIdentifiers = [
      "",
      " ",
      " identifier",
      "identifier ",
      "parent/child",
      ".",
      "..",
      "__reserved__",
      "invalid\u0000identifier",
      "invalid\u001fidentifier",
      "invalid\u007fidentifier",
      "a".repeat(151),
      null,
      123,
      {},
      [],
    ];

    describe.each(identifierFields)(
      "%s",
      (field) => {
        it.each(
          invalidIdentifiers.map((value) => ({
            value,
          })),
        )(
          "rejects invalid identifier $value",
          ({ value }) => {
            const revision = {
              ...createRevision(),

              [field]: value,
            };

            expect(
              goalRevisionBaseSchema.safeParse(
                revision,
              ).success,
            ).toBe(false);
          },
        );

        it("accepts an identifier at the length boundary", () => {
          expect(
            goalRevisionBaseSchema.safeParse({
              ...createRevision(),

              [field]: "a".repeat(150),
            }).success,
          ).toBe(true);
        });

        it("accepts a valid identifier without normalization", () => {
          const identifier =
            "Revision_ABC-123";

          const revision = {
            ...createRevision(),

            [field]: identifier,
          };

          const parsed =
            goalRevisionBaseSchema.parse(revision);

          expect(parsed[field]).toBe(identifier);
        });
      },
    );
  });

  /* =======================================================
     Revision number validation
     ======================================================= */

  describe("revision number validation", () => {
    const invalidVersions = [
      0,
      -1,
      -100,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
      {},
      [],
    ];

    it.each(
      invalidVersions.map((value) => ({
        value,
      })),
    )(
      "rejects invalid revision number $value",
      ({ value }) => {
        expect(
          goalRevisionBaseSchema.safeParse({
            ...createRevision(),

            revision: value,
          }).success,
        ).toBe(false);
      },
    );

    const invalidPredecessors = [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      {},
      [],
    ];

    it.each(
      invalidPredecessors.map((value) => ({
        value,
      })),
    )(
      "rejects invalid predecessor number $value",
      ({ value }) => {
        expect(
          goalRevisionBaseSchema.safeParse({
            ...createRevision({
              revision: 2,

              previousRevision: 1,
            }),

            previousRevision: value,
          }).success,
        ).toBe(false);
      },
    );
  });

  /* =======================================================
     Revision sequence consistency
     ======================================================= */

  describe("revision sequence consistency", () => {
    const validSequences = [
      {
        revision: 1,
        previousRevision: null,
      },
      {
        revision: 2,
        previousRevision: 1,
      },
      {
        revision: 3,
        previousRevision: 2,
      },
      {
        revision: 100,
        previousRevision: 99,
      },
      {
        revision: Number.MAX_SAFE_INTEGER,
        previousRevision:
          Number.MAX_SAFE_INTEGER - 1,
      },
    ];

    it.each(validSequences)(
      "accepts revision $revision with predecessor $previousRevision",
      (sequence) => {
        expect(
          goalRevisionBaseSchema.safeParse(
            createRevision(sequence),
          ).success,
        ).toBe(true);
      },
    );

    const invalidSequences = [
      {
        revision: 1,
        previousRevision: 1,
      },
      {
        revision: 1,
        previousRevision: 2,
      },
      {
        revision: 2,
        previousRevision: null,
      },
      {
        revision: 2,
        previousRevision: 2,
      },
      {
        revision: 2,
        previousRevision: 3,
      },
      {
        revision: 3,
        previousRevision: null,
      },
      {
        revision: 3,
        previousRevision: 1,
      },
      {
        revision: 3,
        previousRevision: 3,
      },
      {
        revision: 3,
        previousRevision: 4,
      },
      {
        revision: 100,
        previousRevision: 98,
      },
      {
        revision: Number.MAX_SAFE_INTEGER,
        previousRevision:
          Number.MAX_SAFE_INTEGER - 2,
      },
    ];

    it.each(invalidSequences)(
      "rejects revision $revision with predecessor $previousRevision",
      (sequence) => {
        const result =
          goalRevisionBaseSchema.safeParse(
            createRevision(sequence),
          );

        expect(result.success).toBe(false);

        if (!result.success) {
          expect(
            result.error.issues,
          ).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                path: ["previousRevision"],
              }),
            ]),
          );
        }
      },
    );
  });

  /* =======================================================
     Effective date validation
     ======================================================= */

  describe("effective date validation", () => {
    const invalidDates = [
      "",
      "2026-2-01",
      "2026-02-1",
      "2026-02-29",
      "2026-02-30",
      "2026-04-31",
      "2026-00-01",
      "2026-13-01",
      "2026-12-00",
      "2026-12-32",
      "0000-01-01",
      "2026/12/07",
      "07-12-2026",
      "2026-12-07T12:00:00Z",
      " 2026-12-07",
      "2026-12-07 ",
      null,
      20261207,
      {},
      [],
    ];

    it.each(
      invalidDates.map((value) => ({
        value,
      })),
    )(
      "rejects invalid effective date $value",
      ({ value }) => {
        expect(
          goalRevisionBaseSchema.safeParse({
            ...createRevision(),

            effectiveDateKey: value,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "0001-01-01",
      "1900-02-28",
      "2000-02-29",
      "2024-02-29",
      "2026-12-31",
      "9999-12-31",
    ])(
      "accepts valid effective date %s",
      (effectiveDateKey) => {
        expect(
          goalRevisionBaseSchema.safeParse(
            createRevision({
              effectiveDateKey,
            }),
          ).success,
        ).toBe(true);
      },
    );
  });

  /* =======================================================
     Recording timestamp validation
     ======================================================= */

  describe("recording timestamp validation", () => {
    const invalidTimestamps = [
      "",
      "not-a-timestamp",
      "2026-12-07",
      "2026-12-07T12:00:00",
      "2026-12-07 12:00:00",
      "2026-13-07T12:00:00Z",
      "2026-12-32T12:00:00Z",
      "2026-12-07T25:00:00Z",
      "2026-12-07T12:60:00Z",
      "2026-12-07T12:00:60Z",
      " 2026-12-07T12:00:00Z",
      "2026-12-07T12:00:00Z ",
      null,
      1796644800000,
      new Date("2026-12-07T12:00:00Z"),
      {},
      [],
    ];

    it.each(
      invalidTimestamps.map((value) => ({
        value,
      })),
    )(
      "rejects invalid timestamp $value",
      ({ value }) => {
        expect(
          goalRevisionBaseSchema.safeParse({
            ...createRevision(),

            createdAt: value,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "2026-12-07T12:00:00Z",
      "2026-12-07T12:00:00.000Z",
      "2026-12-07T13:00:00+01:00",
      "2026-12-07T07:00:00-05:00",
      "2026-12-07T17:30:00+05:30",
    ])(
      "accepts valid timestamp %s",
      (createdAt) => {
        expect(
          goalRevisionBaseSchema.safeParse(
            createRevision({
              createdAt,
            }),
          ).success,
        ).toBe(true);
      },
    );
  });

  /* =======================================================
     Strict document validation
     ======================================================= */

  describe("strict document validation", () => {
    it.each([
      "unknownField",
      "type",
      "updatedAt",
      "archivedAt",
      "version",
      "deletedAt",
      "ownerId",
    ])(
      "rejects unexpected field %s",
      (field) => {
        expect(
          goalRevisionBaseSchema.safeParse({
            ...createRevision(),

            [field]: "unexpected-value",
          }).success,
        ).toBe(false);
      },
    );

    const invalidDocuments = [
      null,
      undefined,
      "",
      123,
      true,
      [],
      {},
    ];

    it.each(
      invalidDocuments.map((value) => ({
        value,
      })),
    )(
      "rejects invalid document $value",
      ({ value }) => {
        expect(
          goalRevisionBaseSchema.safeParse(value)
            .success,
        ).toBe(false);
      },
    );

    it("does not mutate the supplied revision", () => {
      const revision = createRevision();

      const original = structuredClone(revision);

      Object.freeze(revision);

      goalRevisionBaseSchema.parse(revision);

      expect(revision).toEqual(original);
    });

    it("preserves the supplied timestamp representation", () => {
      const revision = createRevision({
        createdAt:
          "2026-12-07T13:00:00+01:00",
      });

      expect(
        goalRevisionBaseSchema.parse(revision)
          .createdAt,
      ).toBe(revision.createdAt);
    });
  });
});

/* =========================================================
   Shared revision field composition
   ========================================================= */

describe("goalRevisionBaseFields", () => {
  const extendedSchema = z
    .strictObject({
      ...goalRevisionBaseFields,

      type: z.literal("test_revision"),

      payload: z.string().min(1),
    })
    .superRefine(
      validateGoalRevisionSequence,
    );

  function createExtendedRevision(
    overrides: Partial<GoalRevisionBase> = {},
  ) {
    return {
      ...createRevision(overrides),

      type: "test_revision",

      payload: "test-payload",
    };
  }

  it("supports composition into a specialized revision schema", () => {
    expect(
      extendedSchema.safeParse(
        createExtendedRevision(),
      ).success,
    ).toBe(true);
  });

  it("preserves shared predecessor validation after composition", () => {
    expect(
      extendedSchema.safeParse(
        createExtendedRevision({
          revision: 3,

          previousRevision: 1,
        }),
      ).success,
    ).toBe(false);
  });

  it("preserves shared identifier validation after composition", () => {
    expect(
      extendedSchema.safeParse(
        createExtendedRevision({
          userId: "invalid/user",
        }),
      ).success,
    ).toBe(false);
  });

  it("preserves shared date validation after composition", () => {
    expect(
      extendedSchema.safeParse(
        createExtendedRevision({
          effectiveDateKey: "2026-02-30",
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects invalid specialized fields", () => {
    expect(
      extendedSchema.safeParse({
        ...createExtendedRevision(),

        payload: "",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown fields in specialized revisions", () => {
    expect(
      extendedSchema.safeParse({
        ...createExtendedRevision(),

        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("accepts consecutive specialized revisions", () => {
    expect(
      extendedSchema.safeParse(
        createExtendedRevision({
          revision: 10,

          previousRevision: 9,
        }),
      ).success,
    ).toBe(true);
  });

  it("reports predecessor errors at the correct field path", () => {
    const result = extendedSchema.safeParse(
      createExtendedRevision({
        revision: 5,

        previousRevision: 2,
      }),
    );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ["previousRevision"],
          }),
        ]),
      );
    }
  });
});