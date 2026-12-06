import {
  describe,
  expect,
  it,
} from "vitest";

import {
  composeHabitRecordId,
  matchesHabitRecordIdentity,
} from "./habitRecordIdentity";

const DATE = "2026-12-05";

/* =========================================================
   Pure identifier composition
========================================================= */

describe("composeHabitRecordId", () => {
  it("constructs the canonical record identifier", () => {
    expect(
      composeHabitRecordId("habit-001", DATE)
    ).toBe("habit-001_2026-12-05");
  });

  it("produces deterministic output", () => {
    expect(
      composeHabitRecordId("habit-001", DATE)
    ).toBe(
      composeHabitRecordId("habit-001", DATE)
    );
  });

  it.each([
    "habit",
    "Habit",
    "HABIT",
    "habit_one",
    "habit__one",
    "habit_",
    "_habit",
    "__",
    "___",
    " habit",
    "habit ",
    " habit ",
    "habit one",
    "\u00a0habit\u00a0",
    "\u2003habit\u2003",
    "caf\u00e9",
    "cafe\u0301",
    "习惯",
    "🌿",
    "👩‍💻",
    "🇦🇱",
    "habit\u200bone",
    "habit\u200done",
    "habit\u2028one",
    "habit\u2029one",
    "habit_2026-12-04",
  ])(
    "preserves the habit identifier exactly (case %#)",
    (habitId) => {
      expect(
        composeHabitRecordId(habitId, DATE)
      ).toBe(`${habitId}_${DATE}`);
    }
  );

  it("preserves the calendar date exactly", () => {
    expect(
      composeHabitRecordId(
        "habit",
        "2028-02-29"
      )
    ).toBe("habit_2028-02-29");
  });

  it.each([
    "a".repeat(150),
    "é".repeat(150),
    "习".repeat(150),
    "🌿".repeat(75),
    "a".repeat(148) + "🌿",
    "e\u0301".repeat(75),
  ])(
    "preserves maximum-length identifiers (case %#)",
    (habitId) => {
      expect(habitId.length).toBe(150);

      const recordId = composeHabitRecordId(
        habitId,
        DATE
      );

      expect(recordId.length).toBe(161);

      expect(recordId).toBe(
        `${habitId}_${DATE}`
      );
    }
  );

  it("does not silently repair invalid components", () => {
    expect(
      composeHabitRecordId(
        "habit/one",
        "2026-02-30"
      )
    ).toBe("habit/one_2026-02-30");
  });
});

/* =========================================================
   Exact record identity comparison
========================================================= */

describe("matchesHabitRecordIdentity", () => {
  describe("matching identities", () => {
    it.each([
      "habit",
      "habit-001",
      "Habit",
      "HABIT",
      "habit_one",
      "habit__one",
      "habit_",
      "_habit",
      "__",
      "___",
      " habit",
      "habit ",
      " habit ",
      "\u00a0habit\u00a0",
      "\u2003habit\u2003",
      "caf\u00e9",
      "cafe\u0301",
      "习惯",
      "🌿",
      "👩‍💻",
      "🇦🇱",
      "habit\u200bone",
      "habit\u200done",
      "habit\u2028one",
      "habit\u2029one",
      "habit_2026-12-04",
    ])(
      "accepts an exact identity match (case %#)",
      (habitId) => {
        expect(
          matchesHabitRecordIdentity(
            `${habitId}_${DATE}`,
            habitId,
            DATE
          )
        ).toBe(true);
      }
    );
  });

  describe("mismatched identities", () => {
    const mismatches = [
      [
        "habit-001_2026-12-05",
        "habit-002",
        DATE,
      ],
      [
        "habit-001_2026-12-05",
        "habit-001",
        "2026-12-06",
      ],
      [
        "habit-001_2026-12-05",
        "habit-002",
        "2026-12-06",
      ],
      [
        "Habit_2026-12-05",
        "habit",
        DATE,
      ],
      [
        "habit_2026-12-05",
        "HABIT",
        DATE,
      ],
      [
        "habit _2026-12-05",
        "habit",
        DATE,
      ],
      [
        " habit_2026-12-05",
        "habit",
        DATE,
      ],
      [
        "habit_2026-12-05",
        "habit ",
        DATE,
      ],
      [
        "habit__2026-12-05",
        "habit",
        DATE,
      ],
      [
        "habit_2026-12-05",
        "habit_",
        DATE,
      ],
      [
        "caf\u00e9_2026-12-05",
        "cafe\u0301",
        DATE,
      ],
      [
        "cafe\u0301_2026-12-05",
        "caf\u00e9",
        DATE,
      ],
      [
        "habit\u200bone_2026-12-05",
        "habitone",
        DATE,
      ],
      [
        "habit\u200done_2026-12-05",
        "habitone",
        DATE,
      ],
      [
        "habit_2026-12-05_extra",
        "habit",
        DATE,
      ],
      [
        "habit_2026-12-05 ",
        "habit",
        DATE,
      ],
      [
        "habit_2026-12-05",
        "habit",
        "2026-12-05 ",
      ],
      [
        "habit-2026-12-05",
        "habit",
        DATE,
      ],
      [
        "habit＿2026-12-05",
        "habit",
        DATE,
      ],
      [
        "habit2026-12-05",
        "habit",
        DATE,
      ],
      [
        "",
        "habit",
        DATE,
      ],
    ] as const;

    it.each(mismatches)(
      "rejects a mismatched identity (case %#)",
      (recordId, habitId, dateKey) => {
        expect(
          matchesHabitRecordIdentity(
            recordId,
            habitId,
            dateKey
          )
        ).toBe(false);
      }
    );
  });

  /* =======================================================
     Maximum-length identities
  ======================================================= */

  describe("identifier boundaries", () => {
    it.each([
      "a".repeat(150),
      "é".repeat(150),
      "习".repeat(150),
      "🌿".repeat(75),
      "a".repeat(148) + "🌿",
      "e\u0301".repeat(75),
    ])(
      "accepts exact maximum-length identities (case %#)",
      (habitId) => {
        const recordId = `${habitId}_${DATE}`;

        expect(recordId.length).toBe(161);

        expect(
          matchesHabitRecordIdentity(
            recordId,
            habitId,
            DATE
          )
        ).toBe(true);
      }
    );

    it("distinguishes maximum-length identifiers differing by one character", () => {
      const first = "a".repeat(150);

      const second =
        "a".repeat(149) + "b";

      expect(
        matchesHabitRecordIdentity(
          `${first}_${DATE}`,
          second,
          DATE
        )
      ).toBe(false);
    });
  });

  /* =======================================================
     Runtime type protection
  ======================================================= */

  describe("runtime type protection", () => {
    const invalidValues: unknown[] = [
      undefined,
      null,
      0,
      123,
      NaN,
      Infinity,
      true,
      false,
      {},
      [],
      ["habit"],
      new String("habit"),
      new Date("2026-12-05"),
      BigInt(123),
      Symbol("identifier"),
      () => "habit",
    ];

    it.each(invalidValues)(
      "rejects a non-string record identifier (case %#)",
      (value) => {
        expect(
          matchesHabitRecordIdentity(
            value,
            "habit",
            DATE
          )
        ).toBe(false);
      }
    );

    it.each(invalidValues)(
      "rejects a non-string habit identifier (case %#)",
      (value) => {
        expect(
          matchesHabitRecordIdentity(
            `habit_${DATE}`,
            value,
            DATE
          )
        ).toBe(false);
      }
    );

    it.each(invalidValues)(
      "rejects a non-string calendar date (case %#)",
      (value) => {
        expect(
          matchesHabitRecordIdentity(
            `habit_${DATE}`,
            "habit",
            value
          )
        ).toBe(false);
      }
    );

    it("does not invoke implicit string conversion", () => {
      const value = {
        toString() {
          throw new Error(
            "Unexpected string conversion."
          );
        },
      };

      expect(
        matchesHabitRecordIdentity(
          `habit_${DATE}`,
          value,
          DATE
        )
      ).toBe(false);

      expect(
        matchesHabitRecordIdentity(
          value,
          "habit",
          DATE
        )
      ).toBe(false);

      expect(
        matchesHabitRecordIdentity(
          `habit_${DATE}`,
          "habit",
          value
        )
      ).toBe(false);
    });
  });

  /* =======================================================
     Equality versus validity
  ======================================================= */

  describe("identity comparison contract", () => {
    it.each([
      ["", DATE],
      [" ", DATE],
      [".", DATE],
      ["..", DATE],
      ["habit/one", DATE],
      ["__reserved__", DATE],
      ["habit\u0000", DATE],
      ["habit\ud800", DATE],
      ["a".repeat(151), DATE],
      ["habit", ""],
      ["habit", "2026-02-30"],
      ["habit", "2026-13-01"],
      ["habit", "2026-12-05 "],
    ])(
      "compares strings without claiming component validity (case %#)",
      (habitId, dateKey) => {
        expect(
          matchesHabitRecordIdentity(
            `${habitId}_${dateKey}`,
            habitId,
            dateKey
          )
        ).toBe(true);
      }
    );
  });
});