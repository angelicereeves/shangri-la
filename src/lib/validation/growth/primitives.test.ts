import { describe, expect, it } from "vitest";

import {
  growthEntityIdSchema,
  growthSchemaVersionSchema,
  growthEntityVersionSchema,
  growthEventSequenceSchema,
  growthOrderSchema,
  growthTitleSchema,
  growthNameSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthTagNameSchema,
  growthNormalizedTitleSchema,
  growthTimestampSchema,
  growthDateKeySchema,
  growthTimezoneSchema,
  growthProficiencySchema,
  growthAssessedProficiencySchema,
  growthTagIdsSchema,
  growthAssociationIdsSchema,
  growthPageSizeSchema,
} from "./primitives";

describe("Growth identifier validation", () => {
  it.each([
    "skill-1",
    "abc_123",
    "éducation",
    "a".repeat(150),
  ])("accepts identifier %s", (value) => {
    expect(
      growthEntityIdSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "",
    " ",
    " leading",
    "trailing ",
    "a/b",
    ".",
    "..",
    "__reserved__",
    "a\u0000b",
    "a\u007fb",
    "a".repeat(151),
    null,
    123,
  ])("rejects identifier %s", (value) => {
    expect(
      growthEntityIdSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("Growth numeric validation", () => {
  it("accepts only the supported schema version", () => {
    expect(
      growthSchemaVersionSchema.safeParse(1).success,
    ).toBe(true);

    expect(
      growthSchemaVersionSchema.safeParse(2).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
  ])("rejects invalid version %s", (value) => {
    expect(
      growthEntityVersionSchema.safeParse(value).success,
    ).toBe(false);

    expect(
      growthEventSequenceSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("accepts safe version boundaries", () => {
    expect(
      growthEntityVersionSchema.parse(1),
    ).toBe(1);

    expect(
      growthEntityVersionSchema.parse(
        Number.MAX_SAFE_INTEGER,
      ),
    ).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("supports nonnegative integer ordering", () => {
    expect(growthOrderSchema.parse(0)).toBe(0);

    expect(
      growthOrderSchema.safeParse(-1).success,
    ).toBe(false);

    expect(
      growthOrderSchema.safeParse(0.5).success,
    ).toBe(false);
  });
});

describe("Growth text validation", () => {
  it("trims user-entered titles", () => {
    expect(
      growthTitleSchema.parse("  Guitar  "),
    ).toBe("Guitar");
  });

  it("rejects empty titles and names", () => {
    expect(
      growthTitleSchema.safeParse(" ").success,
    ).toBe(false);

    expect(
      growthNameSchema.safeParse("").success,
    ).toBe(false);
  });

  it.each([
    [growthTitleSchema, 200],
    [growthNameSchema, 100],
    [growthDescriptionSchema, 5000],
    [growthNotesSchema, 10000],
    [growthTagNameSchema, 50],
  ] as const)(
    "enforces text length boundaries",
    (schema, maximum) => {
      expect(
        schema.safeParse("a".repeat(maximum)).success,
      ).toBe(true);

      expect(
        schema.safeParse(
          "a".repeat(maximum + 1),
        ).success,
      ).toBe(false);
    },
  );

  it("accepts empty optional text values", () => {
    expect(
      growthDescriptionSchema.parse(""),
    ).toBe("");

    expect(
      growthNotesSchema.parse(" "),
    ).toBe("");
  });

  it("requires normalized search titles", () => {
    expect(
      growthNormalizedTitleSchema.safeParse(
        "guitar",
      ).success,
    ).toBe(true);

    expect(
      growthNormalizedTitleSchema.safeParse(
        "Guitar",
      ).success,
    ).toBe(false);
  });
});

describe("Growth timestamp validation", () => {
  it.each([
    "2026-12-11T12:00:00.000Z",
    "2026-12-11T13:00:00.000+01:00",
    "2026-12-11T07:00:00.000-05:00",
  ])("accepts timestamp %s", (value) => {
    expect(
      growthTimestampSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-11",
    "2026-12-11T12:00:00",
    "2026-12-11T12:00:00Z",
    "2026-12-11T12:00:00.0000Z",
    "2026-02-30T12:00:00.000Z",
    "invalid",
  ])("rejects timestamp %s", (value) => {
    expect(
      growthTimestampSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("Growth calendar dates", () => {
  it.each([
    "2024-02-29",
    "2026-12-31",
    "2026-01-01",
  ])("accepts date %s", (value) => {
    expect(
      growthDateKeySchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "2026-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-01",
    "2026-01-00",
    "2026-1-1",
    "0000-01-01",
    "invalid",
  ])("rejects date %s", (value) => {
    expect(
      growthDateKeySchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("Growth timezones", () => {
  it.each([
    "UTC",
    "Europe/Tirane",
    "Europe/Rome",
    "America/Chicago",
    "Asia/Tokyo",
  ])("accepts timezone %s", (value) => {
    expect(
      growthTimezoneSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "",
    " Europe/Rome",
    "Invalid/Timezone",
    "+01:00",
    "-05:00",
  ])("rejects timezone %s", (value) => {
    expect(
      growthTimezoneSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("Growth proficiency validation", () => {
  it.each([0, 1, 2, 3, 4, 5])(
    "accepts proficiency %s",
    (value) => {
      expect(
        growthProficiencySchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([1, 2, 3, 4, 5])(
    "accepts assessment level %s",
    (value) => {
      expect(
        growthAssessedProficiencySchema
          .safeParse(value).success,
      ).toBe(true);
    },
  );

  it("rejects unassessed as an assessment result", () => {
    expect(
      growthAssessedProficiencySchema
        .safeParse(0).success,
    ).toBe(false);
  });

  it.each([-1, 6, 1.5, "3", null])(
    "rejects invalid proficiency %s",
    (value) => {
      expect(
        growthProficiencySchema.safeParse(value).success,
      ).toBe(false);
    },
  );
});

describe("Growth identifier arrays", () => {
  it("supports empty association arrays", () => {
    expect(
      growthTagIdsSchema.parse([]),
    ).toEqual([]);
  });

  it("rejects duplicate identifiers", () => {
    expect(
      growthTagIdsSchema.safeParse([
        "tag-1",
        "tag-1",
      ]).success,
    ).toBe(false);
  });

  it("enforces tag count limits", () => {
    const ids = Array.from(
      { length: 21 },
      (_, index) => "tag-" + index,
    );

    expect(
      growthTagIdsSchema.safeParse(
        ids.slice(0, 20),
      ).success,
    ).toBe(true);

    expect(
      growthTagIdsSchema.safeParse(ids).success,
    ).toBe(false);
  });

  it("enforces association count limits", () => {
    const ids = Array.from(
      { length: 51 },
      (_, index) => "entity-" + index,
    );

    expect(
      growthAssociationIdsSchema.safeParse(
        ids.slice(0, 50),
      ).success,
    ).toBe(true);

    expect(
      growthAssociationIdsSchema.safeParse(ids).success,
    ).toBe(false);
  });

  it("rejects invalid identifiers inside arrays", () => {
    expect(
      growthAssociationIdsSchema.safeParse([
        "valid",
        "invalid/id",
      ]).success,
    ).toBe(false);
  });
});

describe("Growth pagination validation", () => {
  it.each([1, 20, 100])(
    "accepts page size %s",
    (value) => {
      expect(
        growthPageSizeSchema.safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([0, -1, 101, 1.5, "20"])(
    "rejects page size %s",
    (value) => {
      expect(
        growthPageSizeSchema.safeParse(value).success,
      ).toBe(false);
    },
  );
});
