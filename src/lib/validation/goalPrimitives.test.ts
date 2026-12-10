import { describe, expect, it } from "vitest";

import {
  GOAL_VALIDATION_LIMITS,
  goalEntityIdSchema,
  goalDateKeySchema,
  goalTimestampSchema,
  goalVersionSchema,
  goalSequenceSchema,
  goalOrderSchema,
  goalScaledValueSchema,
  goalNonNegativeScaledValueSchema,
  goalPositiveScaledValueSchema,
  goalDecimalPlacesSchema,
  goalBasisPointsSchema,
  goalPositiveBasisPointsSchema,
  goalRatingSchema,
  goalPrioritySchema,
  goalDayOfWeekSchema,
  goalStatusSchema,
  goalMilestoneStatusSchema,
  goalActionStatusSchema,
  goalTitleSchema,
  goalNameSchema,
  goalDescriptionSchema,
  goalNotesSchema,
  goalTagsSchema,
  goalAssociationIdsSchema,
} from "./goalPrimitives";

/* =========================================================
   Identifiers
   ========================================================= */

describe("goalEntityIdSchema", () => {
  it.each([
    "goal-123",
    "Goal-123",
    "category_personal",
    "550e8400-e29b-41d4-a716-446655440000",
    "a".repeat(150),
  ])("accepts valid identifier %s", (value) => {
    expect(
      goalEntityIdSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "",
    " ",
    " goal",
    "goal ",
    ".",
    "..",
    "goal/child",
    "__reserved__",
    "goal\u0000",
    "goal\nchild",
    "goal\u007f",
    "a".repeat(151),
    null,
    undefined,
    123,
    {},
    [],
  ])("rejects invalid identifier %j", (value) => {
    expect(
      goalEntityIdSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("preserves identifier case", () => {
    expect(goalEntityIdSchema.parse("Goal-ABC"))
      .toBe("Goal-ABC");
  });
});

/* =========================================================
   Calendar dates
   ========================================================= */

describe("goalDateKeySchema", () => {
  it.each([
    "2026-12-07",
    "2024-02-29",
    "2000-02-29",
    "2026-01-01",
    "2026-12-31",
    "0001-01-01",
    "9999-12-31",
  ])("accepts valid calendar date %s", (value) => {
    expect(
      goalDateKeySchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "2026-02-29",
    "1900-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-01",
    "2026-01-00",
    "2026-1-01",
    "2026-01-1",
    "0000-01-01",
    "10000-01-01",
    "2026-12-07T00:00:00Z",
    "07/12/2026",
    " 2026-12-07",
    "2026-12-07 ",
    "",
    null,
    undefined,
    20261207,
  ])("rejects invalid calendar date %j", (value) => {
    expect(
      goalDateKeySchema.safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Timestamps
   ========================================================= */

describe("goalTimestampSchema", () => {
  it.each([
    "2026-12-07T12:00:00Z",
    "2026-12-07T12:00:00.123Z",
    "2026-12-07T13:00:00+01:00",
    "2026-12-07T07:00:00-05:00",
  ])("accepts timestamp %s", (value) => {
    expect(
      goalTimestampSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-07",
    "2026-12-07T12:00:00",
    "2026-02-30T12:00:00Z",
    "not-a-date",
    "",
    null,
    123,
  ])("rejects invalid timestamp %j", (value) => {
    expect(
      goalTimestampSchema.safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Versions, sequences and ordering
   ========================================================= */

describe("goalVersionSchema", () => {
  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts version %s", (value) => {
    expect(
      goalVersionSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
  ])("rejects version %j", (value) => {
    expect(
      goalVersionSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("goalSequenceSchema", () => {
  it("accepts positive sequences", () => {
    expect(goalSequenceSchema.parse(1)).toBe(1);
  });

  it("rejects zero sequences", () => {
    expect(
      goalSequenceSchema.safeParse(0).success,
    ).toBe(false);
  });
});

describe("goalOrderSchema", () => {
  it.each([0, 1, 100, Number.MAX_SAFE_INTEGER])(
    "accepts order %s",
    (value) => {
      expect(
        goalOrderSchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([-1, 0.5, Infinity, "0", null])(
    "rejects order %j",
    (value) => {
      expect(
        goalOrderSchema.safeParse(value).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Fixed-point numerical values
   ========================================================= */

describe("goalScaledValueSchema", () => {
  const maximum =
    GOAL_VALIDATION_LIMITS.maximumScaledValue;

  it.each([
    0,
    1,
    -1,
    1250,
    maximum,
    -maximum,
  ])("accepts scaled value %s", (value) => {
    expect(
      goalScaledValueSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    maximum + 1,
    -maximum - 1,
    0.1,
    -0.1,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER,
    "1250",
    null,
    undefined,
  ])("rejects scaled value %j", (value) => {
    expect(
      goalScaledValueSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("goalNonNegativeScaledValueSchema", () => {
  it.each([0, 1, 1000])(
    "accepts nonnegative value %s",
    (value) => {
      expect(
        goalNonNegativeScaledValueSchema
          .safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([-1, -1000, 0.5, Infinity])(
    "rejects invalid nonnegative value %s",
    (value) => {
      expect(
        goalNonNegativeScaledValueSchema
          .safeParse(value).success,
      ).toBe(false);
    },
  );
});

describe("goalPositiveScaledValueSchema", () => {
  it.each([1, 100, 1000])(
    "accepts positive value %s",
    (value) => {
      expect(
        goalPositiveScaledValueSchema
          .safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([0, -1, 0.5, NaN, Infinity])(
    "rejects invalid positive value %s",
    (value) => {
      expect(
        goalPositiveScaledValueSchema
          .safeParse(value).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Decimal precision
   ========================================================= */

describe("goalDecimalPlacesSchema", () => {
  it.each([0, 1, 2, 3, 4, 5, 6])(
    "accepts precision %s",
    (value) => {
      expect(
        goalDecimalPlacesSchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([-1, 7, 1.5, NaN, Infinity, "2"])(
    "rejects precision %j",
    (value) => {
      expect(
        goalDecimalPlacesSchema.safeParse(value).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Basis points
   ========================================================= */

describe("goalBasisPointsSchema", () => {
  it.each([0, 1, 100, 5000, 9999, 10000])(
    "accepts basis points %s",
    (value) => {
      expect(
        goalBasisPointsSchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([
    -1,
    10001,
    0.5,
    NaN,
    Infinity,
    "5000",
    null,
  ])("rejects basis points %j", (value) => {
    expect(
      goalBasisPointsSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("goalPositiveBasisPointsSchema", () => {
  it.each([1, 5000, 10000])(
    "accepts positive weight %s",
    (value) => {
      expect(
        goalPositiveBasisPointsSchema
          .safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([0, -1, 10001, 0.5])(
    "rejects invalid weight %s",
    (value) => {
      expect(
        goalPositiveBasisPointsSchema
          .safeParse(value).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Ratings and enumerations
   ========================================================= */

describe("goalRatingSchema", () => {
  it.each([1, 2, 3, 4, 5])(
    "accepts rating %s",
    (value) => {
      expect(
        goalRatingSchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([0, 6, -1, 2.5, "3", null])(
    "rejects rating %j",
    (value) => {
      expect(
        goalRatingSchema.safeParse(value).success,
      ).toBe(false);
    },
  );
});

describe("Goal enumerations", () => {
  it.each(["low", "medium", "high"])(
    "accepts priority %s",
    (value) => {
      expect(
        goalPrioritySchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it("rejects unsupported priorities", () => {
    expect(
      goalPrioritySchema.safeParse("urgent").success,
    ).toBe(false);
  });

  it.each([
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ])("accepts weekday %s", (value) => {
    expect(
      goalDayOfWeekSchema.safeParse(value).success,
    ).toBe(true);
  });

  it("rejects abbreviated weekdays", () => {
    expect(
      goalDayOfWeekSchema.safeParse("mon").success,
    ).toBe(false);
  });

  it.each([
    "not_started",
    "active",
    "paused",
    "completed",
    "abandoned",
  ])("accepts goal status %s", (value) => {
    expect(
      goalStatusSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each(["archived", "failed", "pending"])(
    "rejects goal status %s",
    (value) => {
      expect(
        goalStatusSchema.safeParse(value).success,
      ).toBe(false);
    },
  );

  it.each([
    "not_started",
    "in_progress",
    "completed",
    "skipped",
    "cancelled",
  ])("accepts milestone status %s", (value) => {
    expect(
      goalMilestoneStatusSchema.safeParse(value).success,
    ).toBe(true);
  });

  it("rejects pending milestone status", () => {
    expect(
      goalMilestoneStatusSchema
        .safeParse("pending").success,
    ).toBe(false);
  });

  it.each([
    "pending",
    "in_progress",
    "completed",
    "skipped",
    "cancelled",
  ])("accepts action status %s", (value) => {
    expect(
      goalActionStatusSchema.safeParse(value).success,
    ).toBe(true);
  });

  it("rejects not_started action status", () => {
    expect(
      goalActionStatusSchema
        .safeParse("not_started").success,
    ).toBe(false);
  });
});

/* =========================================================
   Text fields
   ========================================================= */

describe("Goal text validation", () => {
  const fields = [
    {
      name: "title",
      schema: goalTitleSchema,
      maximum: GOAL_VALIDATION_LIMITS.titleLength,
    },
    {
      name: "name",
      schema: goalNameSchema,
      maximum: GOAL_VALIDATION_LIMITS.nameLength,
    },
    {
      name: "description",
      schema: goalDescriptionSchema,
      maximum: GOAL_VALIDATION_LIMITS.descriptionLength,
    },
    {
      name: "notes",
      schema: goalNotesSchema,
      maximum: GOAL_VALIDATION_LIMITS.notesLength,
    },
  ];

  describe.each(fields)(
    "$name",
    ({ schema, maximum }) => {
      it("trims surrounding whitespace", () => {
        expect(schema.parse("  meaningful text  "))
          .toBe("meaningful text");
      });

      it("accepts the maximum supported length", () => {
        expect(
          schema.safeParse("a".repeat(maximum)).success,
        ).toBe(true);
      });

      it("rejects excessive length", () => {
        expect(
          schema.safeParse("a".repeat(maximum + 1)).success,
        ).toBe(false);
      });

      it.each(["", " ", "\n\t", null, undefined, 123])(
        "rejects invalid text %j",
        (value) => {
          expect(
            schema.safeParse(value).success,
          ).toBe(false);
        },
      );
    },
  );

  it("preserves internal multiline formatting", () => {
    expect(
      goalNotesSchema.parse("First line\n\nSecond line"),
    ).toBe("First line\n\nSecond line");
  });

  it("supports multilingual text", () => {
    expect(
      goalTitleSchema.parse("Mëso shqip 🌱"),
    ).toBe("Mëso shqip 🌱");
  });
});

/* =========================================================
   Tags
   ========================================================= */

describe("goalTagsSchema", () => {
  it("accepts an empty tag collection", () => {
    expect(goalTagsSchema.parse([])).toEqual([]);
  });

  it("trims tags while preserving their display case", () => {
    expect(
      goalTagsSchema.parse(["  Career ", "Learning"]),
    ).toEqual(["Career", "Learning"]);
  });

  it.each([
    ["career", "career"],
    ["Career", "career"],
    ["career", " career "],
    ["Café", "Cafe\u0301"],
    ["", "learning"],
    [" ", "learning"],
  ])("rejects invalid tag collection %j", (tags) => {
    expect(
      goalTagsSchema.safeParse(tags).success,
    ).toBe(false);
  });

  it("accepts the maximum tag count", () => {
    const tags = Array.from(
      { length: GOAL_VALIDATION_LIMITS.tagCount },
      (_, index) => `tag-${index}`,
    );

    expect(
      goalTagsSchema.safeParse(tags).success,
    ).toBe(true);
  });

  it("rejects excessive tag counts", () => {
    const tags = Array.from(
      { length: GOAL_VALIDATION_LIMITS.tagCount + 1 },
      (_, index) => `tag-${index}`,
    );

    expect(
      goalTagsSchema.safeParse(tags).success,
    ).toBe(false);
  });

  it("rejects excessive individual tag length", () => {
    expect(
      goalTagsSchema.safeParse([
        "a".repeat(GOAL_VALIDATION_LIMITS.tagLength + 1),
      ]).success,
    ).toBe(false);
  });

  it("rejects non-array values", () => {
    expect(
      goalTagsSchema.safeParse("career").success,
    ).toBe(false);
  });
});

/* =========================================================
   Associations
   ========================================================= */

describe("goalAssociationIdsSchema", () => {
  it("accepts empty associations", () => {
    expect(
      goalAssociationIdsSchema.parse([]),
    ).toEqual([]);
  });

  it("accepts unique identifiers", () => {
    expect(
      goalAssociationIdsSchema.parse(["id-1", "id-2"]),
    ).toEqual(["id-1", "id-2"]);
  });

  it("preserves case-sensitive identities", () => {
    expect(
      goalAssociationIdsSchema.parse(["ID-1", "id-1"]),
    ).toEqual(["ID-1", "id-1"]);
  });

  it("rejects duplicate identifiers", () => {
    expect(
      goalAssociationIdsSchema
        .safeParse(["id-1", "id-1"]).success,
    ).toBe(false);
  });

  it("rejects invalid individual identifiers", () => {
    expect(
      goalAssociationIdsSchema
        .safeParse(["id-1", "invalid/path"]).success,
    ).toBe(false);
  });

  it("accepts the maximum association count", () => {
    const ids = Array.from(
      { length: GOAL_VALIDATION_LIMITS.associationCount },
      (_, index) => `id-${index}`,
    );

    expect(
      goalAssociationIdsSchema.safeParse(ids).success,
    ).toBe(true);
  });

  it("rejects excessive association counts", () => {
    const ids = Array.from(
      { length: GOAL_VALIDATION_LIMITS.associationCount + 1 },
      (_, index) => `id-${index}`,
    );

    expect(
      goalAssociationIdsSchema.safeParse(ids).success,
    ).toBe(false);
  });

  it("rejects non-array values", () => {
    expect(
      goalAssociationIdsSchema.safeParse(null).success,
    ).toBe(false);
  });
});