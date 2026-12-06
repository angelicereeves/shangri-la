import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  habitEntityIdSchema,
  habitRecordIdSchema,
  habitRecordPathIdSchema,
  habitUserIdSchema,
} from "./habits";

const schemas = [
  {
    name: "User identifier",
    schema: habitUserIdSchema,
    maximumLength: HABIT_LIMITS.USER_ID_LENGTH,
  },
  {
    name: "Entity identifier",
    schema: habitEntityIdSchema,
    maximumLength: HABIT_LIMITS.ENTITY_ID_LENGTH,
  },
  {
    name: "Record path identifier",
    schema: habitRecordPathIdSchema,
    maximumLength: HABIT_LIMITS.RECORD_ID_LENGTH,
  },
] as const;

describe.each(schemas)(
  "$name schema",
  ({ schema, maximumLength }) => {
    describe("Length boundaries", () => {
      it("rejects an empty identifier", () => {
        expect(schema.safeParse("").success).toBe(false);
      });

      it("accepts a one-character identifier", () => {
        expect(schema.parse("a")).toBe("a");
      });

      it("accepts one unit below the maximum", () => {
        const value = "a".repeat(maximumLength - 1);

        expect(schema.parse(value)).toBe(value);
      });

      it("accepts the exact maximum length", () => {
        const value = "a".repeat(maximumLength);

        expect(schema.parse(value)).toBe(value);
      });

      it("rejects one unit above the maximum", () => {
        const value = "a".repeat(maximumLength + 1);

        expect(schema.safeParse(value).success).toBe(false);
      });

      it("counts supplementary characters as two UTF-16 units", () => {
        const value =
          "😀".repeat(Math.floor(maximumLength / 2)) +
          "a".repeat(maximumLength % 2);

        expect(value.length).toBe(maximumLength);
        expect(schema.parse(value)).toBe(value);

        expect(
          schema.safeParse(`${value}a`).success
        ).toBe(false);
      });
    });

    describe("Reserved identifiers", () => {
      it.each([
        ".",
        "..",
        "____",
        "_____",
        "__reserved__",
        "__name__",
        "__id123__",
        "__😀__",
        "__ __",
        "__\u2028__",
        "__\u2029__",
      ])("rejects reserved identifier %j", (value) => {
        expect(schema.safeParse(value).success).toBe(false);
      });

      it.each([
        "__",
        "___",
        "...",
        ".habit",
        "habit.",
        "habit..revision",
        "__habit",
        "habit__",
        "_habit_",
        "habit-001",
      ])("preserves nonreserved identifier %j", (value) => {
        expect(schema.parse(value)).toBe(value);
      });
    });

    describe("Path separator protection", () => {
      it.each([
        "/",
        "/habit",
        "habit/",
        "habit/revision",
        "habit//revision",
        "../habit",
      ])("rejects path identifier %j", (value) => {
        expect(schema.safeParse(value).success).toBe(false);
      });
    });

    describe("Whitespace protection", () => {
      it.each([
        " ",
        "   ",
        "\t",
        "\n",
        "\r",
        "\u000b",
        "\u000c",
        "\u00a0",
        "\u1680",
        "\u2000",
        "\u2003",
        "\u2009",
        "\u2028",
        "\u2029",
        "\u202f",
        "\u205f",
        "\u3000",
        "\ufeff",
        " \u00a0\u2003\ufeff ",
      ])("rejects whitespace-only value %j", (value) => {
        expect(schema.safeParse(value).success).toBe(false);
      });
    });

    describe("Control character protection", () => {
      const controlCharacters = [
        ...Array.from(
          { length: 32 },
          (_, index) => index
        ),
        ...Array.from(
          { length: 33 },
          (_, index) => 0x7f + index
        ),
      ];

      it.each(controlCharacters)(
        "rejects control code point %i",
        (codePoint) => {
          const character =
            String.fromCodePoint(codePoint);

          expect(
            schema.safeParse(character).success
          ).toBe(false);

          expect(
            schema.safeParse(`${character}habit`).success
          ).toBe(false);

          expect(
            schema.safeParse(`habit${character}`).success
          ).toBe(false);

          expect(
            schema.safeParse(
              `habit${character}revision`
            ).success
          ).toBe(false);
        }
      );
    });

    describe("Malformed Unicode protection", () => {
      it.each([
        "\ud800",
        "\udbff",
        "\udc00",
        "\udfff",
        "\ud800a",
        "a\ud800",
        "\udc00a",
        "a\udc00",
        "\ud800\ud800",
        "\udc00\udc00",
        "\udc00\ud800",
        "habit\ud800revision",
        "😀\ud800",
        "\udc00😀",
      ])("rejects malformed UTF-16 value %j", (value) => {
        expect(schema.safeParse(value).success).toBe(false);
      });

      it.each([
        "\ud800\udc00",
        "\udbff\udfff",
        "😀",
        "😀😀",
        "👩‍💻",
        "🇦🇱",
        "habit😀revision",
      ])("accepts valid Unicode value %j", (value) => {
        expect(schema.parse(value)).toBe(value);
      });
    });

    describe("Exact identifier preservation", () => {
      it.each([
        " habit",
        "habit ",
        " habit ",
        "habit revision",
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
        "Habit-001",
        "habit-001",
        "👩‍💻",
      ])("preserves identifier %j exactly", (value) => {
        expect(schema.parse(value)).toBe(value);
      });

      it("does not normalize Unicode", () => {
        const composed = "café";
        const decomposed = "cafe\u0301";

        expect(schema.parse(composed)).not.toBe(
          schema.parse(decomposed)
        );
      });

      it("does not normalize casing", () => {
        expect(schema.parse("Habit")).not.toBe(
          schema.parse("habit")
        );
      });

      it("does not trim identifiers", () => {
        expect(schema.parse(" habit ")).not.toBe(
          schema.parse("habit")
        );
      });
    });

    describe("Runtime type safety", () => {
      it.each([
        undefined,
        null,
        0,
        123,
        true,
        false,
        [],
        ["habit"],
        {},
        { id: "habit" },
        new String("habit"),
        BigInt(123),
        Symbol("habit"),
      ])("rejects non-string input (case %#)", (value) => {
        expect(schema.safeParse(value).success).toBe(false);
      });
    });
  }
);

describe("Identifier category isolation", () => {
  it("rejects a 129-unit user ID but accepts an entity ID", () => {
    const value = "a".repeat(129);

    expect(
      habitUserIdSchema.safeParse(value).success
    ).toBe(false);

    expect(
      habitEntityIdSchema.safeParse(value).success
    ).toBe(true);
  });

  it("rejects a 151-unit entity ID but accepts a record path ID", () => {
    const value = "a".repeat(151);

    expect(
      habitEntityIdSchema.safeParse(value).success
    ).toBe(false);

    expect(
      habitRecordPathIdSchema.safeParse(value).success
    ).toBe(true);
  });

  it("accepts a maximum-length composite record identifier", () => {
    const habitId = "a".repeat(150);
    const recordId = `${habitId}_2026-12-05`;

    expect(recordId.length).toBe(161);
    expect(habitRecordIdSchema.parse(recordId)).toBe(recordId);
  });

  it("accepts a maximum-length Unicode composite identifier", () => {
    const habitId = "😀".repeat(75);
    const recordId = `${habitId}_2026-12-05`;

    expect(recordId.length).toBe(161);
    expect(habitRecordIdSchema.parse(recordId)).toBe(recordId);
  });

  it("rejects identifiers exceeding every category limit", () => {
    const value = "a".repeat(162);

    for (const { schema } of schemas) {
      expect(schema.safeParse(value).success).toBe(false);
    }
  });
});