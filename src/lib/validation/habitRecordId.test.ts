import { describe, expect, it } from "vitest";

import {
  habitRecordIdSchema,
  habitRecordPathIdSchema,
} from "./habits";

import {
  createHabitRecordId,
} from "@/lib/utils/habitIdentifiers";

import { HABIT_LIMITS } from "@/config/habits";

const DATE = "2026-12-05";

/* =========================================================
   Valid deterministic identifiers
========================================================= */

describe("habitRecordIdSchema", () => {
  describe("valid deterministic identifiers", () => {
    it.each([
      "a",
      "habit",
      "habit-001",
      "habit_one",
      "habit__one",
      "habit_",
      "_habit",
      "__habit",
      "habit__",
      "__",
      "___",
      "...",
      ".habit",
      "habit.",
      "habit..revision",
      "habit_2026-12-04",
      " habit",
      "habit ",
      " habit ",
      "habit one",
      "\u00a0habit\u00a0",
      "\u2003habit\u2003",
      "\ufeffhabit",
      "habit\u2028revision",
      "habit\u2029revision",
      "\u200b",
      "habit\u200brevision",
      "habit\u200drevision",
      "café",
      "cafe\u0301",
      "习惯",
      "😀",
      "👩‍💻",
      "🇦🇱",
      "Habit",
      "HABIT",
    ])(
      "accepts and preserves habit identifier %j",
      (habitId) => {
        const recordId = `${habitId}_${DATE}`;

        expect(
          habitRecordIdSchema.parse(recordId)
        ).toBe(recordId);
      }
    );
  });

  /* =======================================================
     Composite length boundaries
  ======================================================= */

  describe("composite length boundaries", () => {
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
      "accepts a habit identifier of %i UTF-16 units",
      (length) => {
        const habitId = "a".repeat(length);
        const recordId = `${habitId}_${DATE}`;

        expect(
          habitRecordIdSchema.parse(recordId)
        ).toBe(recordId);

        expect(recordId.length).toBe(
          length +
            HABIT_LIMITS.DATE_KEY_LENGTH +
            HABIT_LIMITS.RECORD_ID_SEPARATOR_LENGTH
        );
      }
    );

    it.each([151, 152, 200, 1000])(
      "rejects a habit identifier of %i UTF-16 units",
      (length) => {
        const recordId =
          `${"a".repeat(length)}_${DATE}`;

        expect(
          habitRecordIdSchema.safeParse(recordId).success
        ).toBe(false);
      }
    );

    it("accepts the maximum composite length", () => {
      const recordId =
        `${"a".repeat(150)}_${DATE}`;

      expect(recordId.length).toBe(161);

      expect(
        habitRecordIdSchema.parse(recordId)
      ).toBe(recordId);
    });

    it("rejects a composite one unit above the maximum", () => {
      const recordId =
        `${"a".repeat(151)}_${DATE}`;

      expect(recordId.length).toBe(162);

      expect(
        habitRecordIdSchema.safeParse(recordId).success
      ).toBe(false);
    });
  });

  /* =======================================================
     Unicode boundaries
  ======================================================= */

  describe("Unicode boundaries", () => {
    it.each([
      "é".repeat(150),
      "习".repeat(150),
      "😀".repeat(75),
      "a".repeat(148) + "😀",
      "e\u0301".repeat(75),
    ])(
      "accepts a maximum-length Unicode habit identifier (case %#)",
      (habitId) => {
        expect(habitId.length).toBe(150);

        const recordId = `${habitId}_${DATE}`;

        expect(recordId.length).toBe(161);

        expect(
          habitRecordIdSchema.parse(recordId)
        ).toBe(recordId);
      }
    );

    it.each([
      "é".repeat(151),
      "习".repeat(151),
      "😀".repeat(76),
      "a".repeat(149) + "😀",
      "e\u0301".repeat(76),
    ])(
      "rejects an oversized Unicode habit identifier (case %#)",
      (habitId) => {
        expect(habitId.length).toBeGreaterThan(150);

        expect(
          habitRecordIdSchema.safeParse(
            `${habitId}_${DATE}`
          ).success
        ).toBe(false);
      }
    );
  });

  /* =======================================================
     Invalid underlying habit identifiers
  ======================================================= */

  describe("invalid underlying habit identifiers", () => {
    it.each([
      "",
      " ",
      "   ",
      "\t",
      "\n",
      "\u00a0",
      "\u2003",
      "\u2028",
      "\u2029",
      "\ufeff",
      ".",
      "..",
      "/",
      "habit/one",
      "/habit",
      "habit/",
      "____",
      "_____",
      "__reserved__",
      "__name__",
      "__id123__",
      "__😀__",
      "__\u2028__",
      "__\u2029__",
      "habit\u0000",
      "habit\u001f",
      "habit\u007f",
      "habit\u0085",
      "habit\u009f",
      "habit\ud800",
      "habit\udc00",
    ])(
      "rejects an invalid habit identifier %j",
      (habitId) => {
        expect(
          habitRecordIdSchema.safeParse(
            `${habitId}_${DATE}`
          ).success
        ).toBe(false);
      }
    );
  });

  /* =======================================================
     Valid calendar dates
  ======================================================= */

  describe("valid calendar dates", () => {
    it.each([
      "2026-01-01",
      "2026-12-31",
      "2026-02-28",
      "2028-02-29",
      "2000-02-29",
      "2100-02-28",
      "2026-04-30",
      "2026-06-30",
      "2026-09-30",
      "2026-11-30",
    ])(
      "accepts calendar date %s",
      (dateKey) => {
        const recordId = `habit_${dateKey}`;

        expect(
          habitRecordIdSchema.parse(recordId)
        ).toBe(recordId);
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
      "2026-02-31",
      "2026-04-31",
      "2026-06-31",
      "2026-09-31",
      "2026-11-31",
      "1900-02-29",
      "2100-02-29",
      "2026-12-05 ",
      " 2026-12-05",
      "2026-12-05T00:00:00Z",
      "２０２６-１２-０５",
      "2026-12-05\n",
      "2026-12-05\u2028",
    ])(
      "rejects calendar date %j",
      (dateKey) => {
        expect(
          habitRecordIdSchema.safeParse(
            `habit_${dateKey}`
          ).success
        ).toBe(false);
      }
    );
  });

  /* =======================================================
     Structural protection
  ======================================================= */

  describe("structural protection", () => {
    it.each([
      "",
      "habit",
      "habit-001",
      "2026-12-05",
      "_2026-12-05",
      "habit2026-12-05",
      "habit-2026-12-05",
      "habit:2026-12-05",
      "habit 2026-12-05",
      "habit/2026-12-05",
      "habit＿2026-12-05",
      "habit_2026-12-05_",
      "habit_2026-12-05_extra",
      "habit_2026-12-05.txt",
      "habit_2026-12-05Z",
    ])(
      "rejects malformed composite identifier %j",
      (recordId) => {
        expect(
          habitRecordIdSchema.safeParse(recordId).success
        ).toBe(false);
      }
    );
  });

  /* =======================================================
     Path safety versus deterministic identity
  ======================================================= */

  describe("path safety versus deterministic identity", () => {
    it.each([
      "habit",
      "a".repeat(151),
      "_2026-12-05",
      " _2026-12-05",
      "._2026-12-05",
      ".._2026-12-05",
      "____2026-12-05".replace(
        "2026",
        "_2026"
      ),
      "__reserved___2026-12-05",
      "habit_2026-02-30",
      "habit_2026-13-01",
      "habit_2026-12-05_extra",
    ])(
      "rejects a path-safe but structurally invalid value %j",
      (recordId) => {
        expect(
          habitRecordPathIdSchema.safeParse(recordId).success
        ).toBe(true);

        expect(
          habitRecordIdSchema.safeParse(recordId).success
        ).toBe(false);
      }
    );

    it("accepts a valid identifier in both schemas", () => {
      const recordId = "habit_2026-12-05";

      expect(
        habitRecordPathIdSchema.parse(recordId)
      ).toBe(recordId);

      expect(
        habitRecordIdSchema.parse(recordId)
      ).toBe(recordId);
    });
  });

  /* =======================================================
     Runtime type protection
  ======================================================= */

  describe("runtime type protection", () => {
    it.each([
      undefined,
      null,
      0,
      123,
      true,
      false,
      [],
      ["habit_2026-12-05"],
      {},
      { id: "habit_2026-12-05" },
      new String("habit_2026-12-05"),
      new Date("2026-12-05"),
      BigInt(123),
      Symbol("record"),
    ])(
      "rejects a non-string runtime value (case %#)",
      (value) => {
        expect(
          habitRecordIdSchema.safeParse(value).success
        ).toBe(false);
      }
    );
  });

  /* =======================================================
     Construction compatibility
  ======================================================= */

  describe("construction compatibility", () => {
    it.each([
      "habit",
      "habit_",
      "habit__",
      "__",
      "___",
      "habit_2026-12-04",
      " habit ",
      "café",
      "cafe\u0301",
      "😀",
      "a".repeat(150),
      "😀".repeat(75),
    ])(
      "accepts canonical construction output (case %#)",
      (habitId) => {
        const recordId = createHabitRecordId(
          habitId,
          DATE
        );

        expect(
          habitRecordIdSchema.parse(recordId)
        ).toBe(`${habitId}_${DATE}`);
      }
    );

    it("preserves Unicode composition distinctions", () => {
      const first = createHabitRecordId(
        "café",
        DATE
      );

      const second = createHabitRecordId(
        "cafe\u0301",
        DATE
      );

      expect(
        habitRecordIdSchema.parse(first)
      ).not.toBe(
        habitRecordIdSchema.parse(second)
      );
    });

    it("preserves meaningful whitespace distinctions", () => {
      const first = createHabitRecordId(
        "habit ",
        DATE
      );

      const second = createHabitRecordId(
        "habit",
        DATE
      );

      expect(
        habitRecordIdSchema.parse(first)
      ).not.toBe(
        habitRecordIdSchema.parse(second)
      );
    });

    it("preserves case distinctions", () => {
      const first = createHabitRecordId(
        "Habit",
        DATE
      );

      const second = createHabitRecordId(
        "habit",
        DATE
      );

      expect(
        habitRecordIdSchema.parse(first)
      ).not.toBe(
        habitRecordIdSchema.parse(second)
      );
    });
  });
});