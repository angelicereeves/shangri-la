import {
  describe,
  expect,
  it,
} from "vitest";

import {
  projectionVersionSchema,
  projectionNonnegativeIntegerSchema,
  projectionTrimmedStringSchema,
  hasUniqueProjectionKeys,
  hasAscendingProjectionKeys,
  projectionNullToUndefined,
} from "./primitives";

describe("projectionVersionSchema", () => {
  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid version %s", (value) => {
    expect(
      projectionVersionSchema.parse(value),
    ).toBe(value);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Infinity,
    -Infinity,
    NaN,
    "1",
    null,
    undefined,
    true,
  ])("rejects invalid version %s", (value) => {
    expect(
      projectionVersionSchema.safeParse(value).success,
    ).toBe(false);
  });
});

describe("projectionNonnegativeIntegerSchema", () => {
  it.each([
    0,
    1,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid integer %s", (value) => {
    expect(
      projectionNonnegativeIntegerSchema.parse(value),
    ).toBe(value);
  });

  it.each([
    -1,
    -100,
    0.5,
    Number.MAX_SAFE_INTEGER + 1,
    Infinity,
    -Infinity,
    NaN,
    "0",
    null,
    undefined,
    false,
  ])("rejects invalid integer %s", (value) => {
    expect(
      projectionNonnegativeIntegerSchema
        .safeParse(value).success,
    ).toBe(false);
  });
});

describe("projectionTrimmedStringSchema", () => {
  const schema = projectionTrimmedStringSchema(10);

  it.each([
    "",
    "Hello",
    "Hello you",
    "1234567890",
    "é",
  ])("preserves canonical string %s", (value) => {
    expect(schema.parse(value)).toBe(value);
  });

  it.each([
    " Hello",
    "Hello ",
    " Hello ",
    "\tHello",
    "Hello\n",
    " ",
    "12345678901",
    null,
    undefined,
    123,
  ])("rejects invalid string %s", (value) => {
    expect(
      schema.safeParse(value).success,
    ).toBe(false);
  });

  it("supports required nonempty strings", () => {
    const required =
      projectionTrimmedStringSchema(10, 1);

    expect(required.safeParse("").success).toBe(false);
    expect(required.safeParse(" ").success).toBe(false);
    expect(required.parse("A")).toBe("A");
  });

  it("preserves internal whitespace", () => {
    expect(schema.parse("A  B")).toBe("A  B");
    expect(schema.parse("A\nB")).toBe("A\nB");
  });
});

describe("hasUniqueProjectionKeys", () => {
  const getKey = (item: { id: string }) => item.id;

  it("accepts empty collections", () => {
    expect(
      hasUniqueProjectionKeys([], getKey),
    ).toBe(true);
  });

  it("accepts distinct identifiers", () => {
    expect(
      hasUniqueProjectionKeys(
        [{ id: "a" }, { id: "b" }],
        getKey,
      ),
    ).toBe(true);
  });

  it("rejects duplicate identifiers", () => {
    expect(
      hasUniqueProjectionKeys(
        [{ id: "a" }, { id: "b" }, { id: "a" }],
        getKey,
      ),
    ).toBe(false);
  });

  it("preserves case-sensitive identifiers", () => {
    expect(
      hasUniqueProjectionKeys(
        [{ id: "a" }, { id: "A" }],
        getKey,
      ),
    ).toBe(true);
  });

  it("does not confuse special strings with duplicates", () => {
    expect(
      hasUniqueProjectionKeys(
        [
          { id: "__proto__" },
          { id: "constructor" },
        ],
        getKey,
      ),
    ).toBe(true);
  });
});

describe("hasAscendingProjectionKeys", () => {
  it.each([
    [[]],
    [["a"]],
    [["a", "b", "c"]],
    [["10", "2"]],
    [["A", "a"]],
    [["friday", "monday", "sunday"]],
  ])("accepts canonical ordering %j", (keys) => {
    expect(
      hasAscendingProjectionKeys(keys),
    ).toBe(true);
  });

  it.each([
    [["b", "a"]],
    [["a", "a"]],
    [["a", "c", "b"]],
    [["2", "10"]],
    [["a", "A"]],
    [["monday", "friday"]],
  ])("rejects invalid ordering %j", (keys) => {
    expect(
      hasAscendingProjectionKeys(keys),
    ).toBe(false);
  });

  it("does not mutate the input", () => {
    const keys = Object.freeze(["b", "a"]);

    expect(
      hasAscendingProjectionKeys(keys),
    ).toBe(false);

    expect(keys).toEqual(["b", "a"]);
  });
});

describe("projectionNullToUndefined", () => {
  it("converts null to undefined", () => {
    expect(
      projectionNullToUndefined(null),
    ).toBeUndefined();
  });

  it.each([
    false,
    true,
    0,
    1,
    "",
    "value",
  ])("preserves non-null value %s", (value) => {
    expect(
      projectionNullToUndefined(value),
    ).toBe(value);
  });

  it("preserves object references", () => {
    const value = { id: "example" };

    expect(
      projectionNullToUndefined(value),
    ).toBe(value);
  });
});
