import {
  describe,
  expect,
  it,
} from "vitest";

import {
  habitEntityIdSchema,
} from "./habits";

/* =========================================================
   T-001 — Standard Identifier Acceptance
========================================================= */

describe("Habit entity identifier acceptance", () => {
  it.each([
    "a",
    "1",
    "habit",
    "habit-001",
    "habit_001",
    "test-user-001",
    "FirebaseUser123456789",
    "550e8400-e29b-41d4-a716-446655440000",
    "habit_2026-12-05",
    "ABC",
    "abc",
    "123456789",
    "habit.revision.001",
  ])(
    "accepts valid identifier %j",
    (identifier) => {
      expect(
        habitEntityIdSchema.parse(identifier),
      ).toBe(identifier);
    },
  );
});

/* =========================================================
   T-002 — ASCII Whitespace Rejection
========================================================= */

describe("Habit entity identifier ASCII whitespace rejection", () => {
  it.each([
    "",
    " ",
    "  ",
    "     ",
    "\t",
    "\n",
    "\r",
    "\r\n",
    "\v",
    "\f",
    " \t ",
    "\t\n\r",
    " \r\n\t ",
  ])(
    "rejects empty or whitespace-only identifier %j",
    (identifier) => {
      expect(
        habitEntityIdSchema.safeParse(identifier)
          .success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   T-003 — Unicode Whitespace Rejection
========================================================= */

describe("Habit entity identifier Unicode whitespace rejection", () => {
  it.each([
    "\u00A0", // Non-breaking space
    "\u1680", // Ogham space mark
    "\u2000", // En quad
    "\u2001", // Em quad
    "\u2002", // En space
    "\u2003", // Em space
    "\u2004", // Three-per-em space
    "\u2005", // Four-per-em space
    "\u2006", // Six-per-em space
    "\u2007", // Figure space
    "\u2008", // Punctuation space
    "\u2009", // Thin space
    "\u200A", // Hair space
    "\u2028", // Line separator
    "\u2029", // Paragraph separator
    "\u202F", // Narrow non-breaking space
    "\u205F", // Medium mathematical space
    "\u3000", // Ideographic space
    "\uFEFF", // Byte order mark
    "\u00A0\u2003\u3000",
    " \u00A0\t\u2009 ",
  ])(
    "rejects Unicode whitespace-only identifier %j",
    (identifier) => {
      expect(
        habitEntityIdSchema.safeParse(identifier)
          .success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   T-004 — Path Manipulation Protection
========================================================= */

describe("Habit entity identifier path protection", () => {
  it.each([
    "/",
    "//",
    "/habit",
    "habit/",
    "habit/revision",
    "user/habit",
    "../habit",
    "./habit",
    "habit/../revision",
    "habit/./revision",
    "users/account/habits/habit",
    "user/habitMetadata/consistency",
  ])(
    "rejects identifier containing path segments %j",
    (identifier) => {
      expect(
        habitEntityIdSchema.safeParse(identifier)
          .success,
      ).toBe(false);
    },
  );

  it.each([
    ".",
    "..",
  ])(
    "rejects reserved path identifier %j",
    (identifier) => {
      expect(
        habitEntityIdSchema.safeParse(identifier)
          .success,
      ).toBe(false);
    },
  );

  it.each([
    "...",
    ".habit",
    "habit.",
    "habit..revision",
  ])(
    "preserves non-reserved dot identifier %j",
    (identifier) => {
      expect(
        habitEntityIdSchema.parse(identifier),
      ).toBe(identifier);
    },
  );
});

/* =========================================================
   T-005 — Runtime Type Validation
========================================================= */

describe("Habit entity identifier runtime type validation", () => {
  const invalidValues: unknown[] = [
    undefined,
    null,
    0,
    1,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    true,
    false,
    {},
    { id: "habit-001" },
    [],
    ["habit-001"],
    new String("habit-001"),
    new Date("2026-12-05T00:00:00.000Z"),
    Symbol("habit-001"),
    () => "habit-001",
  ];

  it.each(
    invalidValues.map((value) => [value]),
  )(
    "rejects non-string runtime value %#",
    (value) => {
      expect(
        habitEntityIdSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   T-006 — Exact Identifier Preservation

   Validation must never silently transform document IDs.
========================================================= */

describe("Habit entity identifier exact preservation", () => {
  it.each([
    "habit 001",
    " habit-001",
    "habit-001 ",
    " habit-001 ",
    "habit   revision",
    "\u00A0habit-001",
    "habit-001\u00A0",
    "\u2003habit-001\u2003",
    "zakon-001",
    "shëndet",
    "習慣",
    "é",
    "e\u0301",
    "habit-🌱",
  ])(
    "preserves the exact identifier %j",
    (identifier) => {
      const parsed =
        habitEntityIdSchema.parse(identifier);

      expect(parsed).toBe(identifier);

      expect(parsed.length).toBe(
        identifier.length,
      );
    },
  );

  it("does not trim identifiers", () => {
    const original = " habit-001 ";

    const parsed =
      habitEntityIdSchema.parse(original);

    expect(parsed).toBe(original);

    expect(parsed).not.toBe(
      original.trim(),
    );
  });

  it("does not change identifier casing", () => {
    const uppercase =
      habitEntityIdSchema.parse("HABIT-001");

    const lowercase =
      habitEntityIdSchema.parse("habit-001");

    expect(uppercase).not.toBe(lowercase);
  });

  it("does not normalize Unicode identifiers", () => {
    const composed = "\u00E9";

    const decomposed = "e\u0301";

    const first =
      habitEntityIdSchema.parse(composed);

    const second =
      habitEntityIdSchema.parse(decomposed);

    expect(first).toBe(composed);

    expect(second).toBe(decomposed);

    expect(first).not.toBe(second);

    expect(
      first.normalize("NFC"),
    ).toBe(
      second.normalize("NFC"),
    );
  });

  it("does not collapse distinct whitespace-containing identifiers", () => {
    const identifiers = [
      "habit-001",
      " habit-001",
      "habit-001 ",
      " habit-001 ",
    ];

    const parsed = identifiers.map(
      (identifier) =>
        habitEntityIdSchema.parse(identifier),
    );

    expect(
      new Set(parsed).size,
    ).toBe(identifiers.length);

    expect(parsed).toEqual(identifiers);
  });
});

/* =========================================================
   T-007 — Validation Failure Isolation
========================================================= */

describe("Habit entity identifier validation isolation", () => {
  it("remains usable after rejecting whitespace", () => {
    expect(
      habitEntityIdSchema.safeParse("   ")
        .success,
    ).toBe(false);

    expect(
      habitEntityIdSchema.parse("habit-001"),
    ).toBe("habit-001");
  });

  it("remains usable after rejecting path manipulation", () => {
    expect(
      habitEntityIdSchema.safeParse("user/habit")
        .success,
    ).toBe(false);

    expect(
      habitEntityIdSchema.parse("habit-001"),
    ).toBe("habit-001");
  });

  it("remains usable after rejecting invalid runtime types", () => {
    expect(
      habitEntityIdSchema.safeParse(null)
        .success,
    ).toBe(false);

    expect(
      habitEntityIdSchema.parse("habit-001"),
    ).toBe("habit-001");
  });

  it("consistently validates alternating valid and invalid identifiers", () => {
    const inputs = [
      "habit-001",
      " ",
      "habit-002",
      "../habit",
      "habit-003",
      "\u00A0",
      "habit-004",
      "",
    ];

    const expected = [
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
    ];

    const results = inputs.map(
      (identifier) =>
        habitEntityIdSchema.safeParse(identifier)
          .success,
    );

    expect(results).toEqual(expected);
  });
});