import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createHabitRecordId,
} from "./habitIdentifiers";

import {
  HABIT_LIMITS,
} from "@/config/habits";

const DATE = "2026-12-05";

/* =========================================================
   Canonical construction
========================================================= */

describe("createHabitRecordId", () => {
  describe("canonical construction", () => {
    it("constructs the expected deterministic identifier", () => {
      expect(
        createHabitRecordId("habit-001", DATE)
      ).toBe("habit-001_2026-12-05");
    });

    it("produces the same identifier for repeated calls", () => {
      expect(
        createHabitRecordId("habit-001", DATE)
      ).toBe(
        createHabitRecordId("habit-001", DATE)
      );
    });

    it("produces different identifiers for different habits", () => {
      expect(
        createHabitRecordId("habit-001", DATE)
      ).not.toBe(
        createHabitRecordId("habit-002", DATE)
      );
    });

    it("produces different identifiers for different dates", () => {
      expect(
        createHabitRecordId("habit-001", DATE)
      ).not.toBe(
        createHabitRecordId(
          "habit-001",
          "2026-12-06"
        )
      );
    });

    it("accepts a valid leap-year date", () => {
      expect(
        createHabitRecordId(
          "habit-001",
          "2028-02-29"
        )
      ).toBe("habit-001_2028-02-29");
    });
  });

  /* =======================================================
     Identifier boundaries
  ======================================================= */

  describe("identifier boundaries", () => {
    it.each([
      1,
      2,
      127,
      128,
      129,
      138,
      139,
      140,
      149,
      150,
    ])(
      "accepts a habit identifier containing %i UTF-16 units",
      (length) => {
        const habitId = "a".repeat(length);

        const recordId = createHabitRecordId(
          habitId,
          DATE
        );

        expect(recordId).toBe(
          `${habitId}_${DATE}`
        );

        expect(recordId.length).toBe(
          length + 11
        );
      }
    );

    it("supports the maximum composite identifier length", () => {
      const habitId = "a".repeat(
        HABIT_LIMITS.ENTITY_ID_LENGTH
      );

      const recordId = createHabitRecordId(
        habitId,
        DATE
      );

      expect(recordId.length).toBe(161);

      expect(recordId.length).toBe(
        HABIT_LIMITS.RECORD_ID_LENGTH
      );
    });

    it.each([151, 152, 200, 1000])(
      "rejects a habit identifier containing %i UTF-16 units",
      (length) => {
        expect(() =>
          createHabitRecordId(
            "a".repeat(length),
            DATE
          )
        ).toThrow();
      }
    );
  });

  /* =======================================================
     Exact identifier preservation
  ======================================================= */

  describe("exact identifier preservation", () => {
    it.each([
      "Habit",
      "habit",
      "HABIT",
      "habit_one",
      "habit__one",
      "habit_",
      "_habit",
      "habit___",
      "__",
      "___",
      ".habit",
      "habit.",
      "habit..one",
      " habit",
      "habit ",
      " habit ",
      "habit one",
      "\u00A0habit\u00A0",
      "\u2003habit\u2003",
      "caf\u00E9",
      "cafe\u0301",
      "习惯",
      "habit🌿",
      "👩‍💻",
      "habit\u200Bone",
      "habit_2026-12-04",
    ])(
      "preserves the identifier %j exactly",
      (habitId) => {
        expect(
          createHabitRecordId(habitId, DATE)
        ).toBe(`${habitId}_${DATE}`);
      }
    );

    it("does not normalize Unicode composition", () => {
      expect(
        createHabitRecordId(
          "caf\u00E9",
          DATE
        )
      ).not.toBe(
        createHabitRecordId(
          "cafe\u0301",
          DATE
        )
      );
    });

    it("does not normalize letter casing", () => {
      expect(
        createHabitRecordId("Habit", DATE)
      ).not.toBe(
        createHabitRecordId("habit", DATE)
      );
    });

    it("does not trim meaningful whitespace", () => {
      expect(
        createHabitRecordId("habit ", DATE)
      ).not.toBe(
        createHabitRecordId("habit", DATE)
      );
    });
  });

  /* =======================================================
     Unicode length boundaries
  ======================================================= */

  describe("Unicode length boundaries", () => {
    it.each([
      "\u00E9".repeat(150),
      "习".repeat(150),
      "🌿".repeat(75),
      "a".repeat(148) + "🌿",
      "e\u0301".repeat(75),
    ])(
      "accepts a maximum-length Unicode identifier",
      (habitId) => {
        expect(habitId.length).toBe(150);

        const recordId = createHabitRecordId(
          habitId,
          DATE
        );

        expect(recordId.length).toBe(161);

        expect(recordId).toBe(
          `${habitId}_${DATE}`
        );
      }
    );

    it.each([
      "\u00E9".repeat(151),
      "习".repeat(151),
      "🌿".repeat(76),
      "a".repeat(149) + "🌿",
      "e\u0301".repeat(76),
    ])(
      "rejects an oversized Unicode identifier",
      (habitId) => {
        expect(habitId.length).toBeGreaterThan(
          HABIT_LIMITS.ENTITY_ID_LENGTH
        );

        expect(() =>
          createHabitRecordId(habitId, DATE)
        ).toThrow();
      }
    );
  });

  /* =======================================================
     Invalid habit identifiers
  ======================================================= */

  describe("invalid habit identifiers", () => {
    it.each([
      "",
      " ",
      "   ",
      "\t",
      "\n",
      "\u00A0",
      "\u2003",
      "\uFEFF",
      ".",
      "..",
      "/",
      "habit/one",
      "/habit",
      "habit/",
      "____",
      "__reserved__",
      "__name__",
      "habit\u0000",
      "habit\u001F",
      "habit\u007F",
      "habit\u0085",
      "habit\u009F",
      "habit\uD800",
      "habit\uDC00",
    ])(
      "rejects the invalid habit identifier %j",
      (habitId) => {
        expect(() =>
          createHabitRecordId(habitId, DATE)
        ).toThrow();
      }
    );
  });

  /* =======================================================
     Invalid calendar dates
  ======================================================= */

  describe("invalid calendar dates", () => {
    it.each([
      "",
      " ",
      "2026",
      "2026-12",
      "2026-1-05",
      "2026-12-5",
      "2026/12/05",
      "05-12-2026",
      "2026-00-05",
      "2026-13-05",
      "2026-12-00",
      "2026-12-32",
      "2026-02-29",
      "2026-02-30",
      "2026-04-31",
      "2100-02-29",
      "2026-12-05 ",
      " 2026-12-05",
      "2026-12-05T00:00:00Z",
    ])(
      "rejects the invalid date %j",
      (dateKey) => {
        expect(() =>
          createHabitRecordId(
            "habit-001",
            dateKey
          )
        ).toThrow();
      }
    );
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
      true,
      false,
      {},
      [],
      ["habit-001"],
      new String("habit-001"),
      new Date("2026-12-05"),
      Symbol("identifier"),
    ];

    it.each(invalidValues)(
      "rejects an invalid habit identifier runtime type (case %#)",
      (value) => {
        expect(() =>
          createHabitRecordId(
            value as string,
            DATE
          )
        ).toThrow();
      }
    );

    it.each(invalidValues)(
      "rejects an invalid date runtime type (case %#)",
      (value) => {
        expect(() =>
          createHabitRecordId(
            "habit-001",
            value as string
          )
        ).toThrow();
      }
    );
  });

  /* =======================================================
     Composite identity uniqueness
  ======================================================= */

  describe("composite identity uniqueness", () => {
    it("distinguishes identifiers containing underscores", () => {
      const habitIds = [
        "habit",
        "habit_",
        "habit__",
        "_habit",
        "__habit",
        "habit_one",
        "habit_one_",
        "habit_2026-12-05",
      ];

      const dates = [
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
        "2028-02-29",
      ];

      const recordIds = habitIds.flatMap(
        (habitId) =>
          dates.map((dateKey) =>
            createHabitRecordId(
              habitId,
              dateKey
            )
          )
      );

      expect(new Set(recordIds).size).toBe(
        habitIds.length * dates.length
      );
    });

    it("preserves distinct maximum-length identifiers", () => {
      const first = "a".repeat(150);

      const second =
        "a".repeat(149) + "b";

      expect(
        createHabitRecordId(first, DATE)
      ).not.toBe(
        createHabitRecordId(second, DATE)
      );
    });
  });
});