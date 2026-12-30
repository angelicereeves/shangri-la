import { describe, expect, it } from "vitest";

import {
  sharedResourceContentSchema,
  MAX_SHARED_CONTENT_DEPTH,
  MAX_SHARED_CONTENT_NODES,
  MAX_SHARED_CONTENT_BYTES,
} from "./sharedContent";

function accepts(input: unknown): boolean {
  return sharedResourceContentSchema.safeParse(input).success;
}

function nestedContent(depth: number): unknown {
  let value: unknown = {};

  for (let index = 0; index < depth; index++) {
    value = { nested: value };
  }

  return value;
}

describe("shared resource content integrity", () => {
  it("accepts empty content", () => {
    expect(accepts({})).toBe(true);
  });

  it("accepts ordinary structured content", () => {
    const content = {
      title: "Learn geography",
      progress: 50,
      completed: false,
      description: null,
      milestones: [
        {
          title: "Europe",
          completed: true,
        },
      ],
    };

    expect(
      sharedResourceContentSchema.parse(content),
    ).toEqual(content);
  });

  it("accepts all supported JSON primitive values", () => {
    expect(
      accepts({
        values: [
          null,
          true,
          false,
          "",
          "text",
          0,
          -1,
          1.5,
          Number.MAX_SAFE_INTEGER,
          Number.MAX_VALUE,
          Number.MIN_VALUE,
        ],
      }),
    ).toBe(true);
  });

  it("accepts empty nested objects and arrays", () => {
    expect(
      accepts({
        object: {},
        array: [],
        nested: [{}, [], null],
      }),
    ).toBe(true);
  });

  it("accepts null-prototype objects", () => {
    const content = Object.assign(
      Object.create(null),
      { title: "Shared resource" },
    );

    expect(
      sharedResourceContentSchema.parse(content),
    ).toEqual({
      title: "Shared resource",
    });
  });

  it("returns a validated copy", () => {
    const input = {
      nested: {
        items: [{ value: 1 }],
      },
    };

    const result =
      sharedResourceContentSchema.parse(input);

    expect(result).toEqual(input);
    expect(result).not.toBe(input);
    expect(result.nested).not.toBe(input.nested);
  });

  it("does not mutate the original content", () => {
    const input = Object.freeze({
      nested: Object.freeze({
        value: 1,
      }),
    });

    expect(
      sharedResourceContentSchema.parse(input),
    ).toEqual(input);
  });

  it.each(
    [
      null,
      undefined,
      true,
      false,
      42,
      "text",
      [],
      [1, 2],
      new Date(),
      new Map(),
      new Set(),
      BigInt(1),
      Symbol("invalid"),
      () => true,
    ].map((value) => ({ value })),
  )("rejects invalid root content", ({ value }) => {
    expect(accepts(value)).toBe(false);
  });

  it.each(
    [
      undefined,
      NaN,
      Infinity,
      -Infinity,
      BigInt(1),
      Symbol("invalid"),
      () => true,
      new Date(),
      new Map(),
      new Set(),
      new RegExp("invalid"),
      new Uint8Array([1, 2]),
      new Error("invalid"),
      new Number(1),
      new String("text"),
    ].map((value) => ({ value })),
  )("rejects unsupported nested values", ({ value }) => {
    expect(accepts({ value })).toBe(false);
  });

  it("rejects class instances", () => {
    class PrivateResource {
      title = "Private";
    }

    expect(
      accepts({ resource: new PrivateResource() }),
    ).toBe(false);
  });

  it("rejects objects with custom prototypes", () => {
    const content = Object.create({
      inherited: true,
    });

    content.title = "Resource";

    expect(accepts(content)).toBe(false);
  });

  it("rejects invalid values inside arrays", () => {
    expect(
      accepts({ items: [1, undefined, 3] }),
    ).toBe(false);
  });
});

describe("shared content reference integrity", () => {
  it("rejects direct circular references", () => {
    const content: Record<string, unknown> = {};

    content.self = content;

    expect(accepts(content)).toBe(false);
  });

  it("rejects indirect circular references", () => {
    const first: Record<string, unknown> = {};
    const second = { first };

    first.second = second;

    expect(accepts(first)).toBe(false);
  });

  it("rejects circular arrays", () => {
    const items: unknown[] = [];

    items.push(items);

    expect(accepts({ items })).toBe(false);
  });

  it("rejects circular object-array references", () => {
    const content: Record<string, unknown> = {};

    content.items = [content];

    expect(accepts(content)).toBe(false);
  });

  it("permits repeated non-circular references", () => {
    const value = { progress: 10 };

    expect(
      accepts({
        first: value,
        second: value,
        items: [value, value],
      }),
    ).toBe(true);
  });

  it("copies repeated references independently", () => {
    const value = { progress: 10 };

    const result =
      sharedResourceContentSchema.parse({
        first: value,
        second: value,
      });

    expect(result.first).toEqual(result.second);
    expect(result.first).not.toBe(result.second);
  });

  it("rejects sparse arrays", () => {
    const items = new Array(3);

    items[0] = "valid";

    expect(accepts({ items })).toBe(false);
  });

  it("rejects oversized sparse arrays", () => {
    expect(
      accepts({
        items: new Array(1000000),
      }),
    ).toBe(false);
  });

  it("rejects arrays with deleted elements", () => {
    const items = [1, 2, 3];

    Reflect.deleteProperty(items, "1");

    expect(accepts({ items })).toBe(false);
  });
});

describe("shared content unsafe property protection", () => {
  it.each([
    "__proto__",
    "prototype",
    "constructor",
  ])("rejects unsafe root key %s", (key) => {
    const content = JSON.parse(
      `{"${key}":{"invalid":true}}`,
    );

    expect(accepts(content)).toBe(false);
  });

  it.each([
    "__proto__",
    "prototype",
    "constructor",
  ])("rejects unsafe nested key %s", (key) => {
    const content = JSON.parse(
      `{"nested":{"${key}":true}}`,
    );

    expect(accepts(content)).toBe(false);
  });

  it.each([
    "__proto__",
    "prototype",
    "constructor",
  ])("rejects unsafe array object key %s", (key) => {
    const content = JSON.parse(
      `{"items":[{"${key}":true}]}`,
    );

    expect(accepts(content)).toBe(false);
  });

  it("permits ordinary similarly named properties", () => {
    expect(
      accepts({
        constructorName: "Example",
        prototypeVersion: 1,
        "__proto___label": "Example",
      }),
    ).toBe(true);
  });

  it("permits forbidden words as ordinary values", () => {
    expect(
      accepts({
        values: [
          "__proto__",
          "constructor",
          "prototype",
        ],
      }),
    ).toBe(true);
  });
});

describe("shared content depth boundaries", () => {
  it("accepts content below the maximum depth", () => {
    expect(
      accepts(
        nestedContent(MAX_SHARED_CONTENT_DEPTH - 1),
      ),
    ).toBe(true);
  });

  it("accepts content at the exact maximum depth", () => {
    expect(
      accepts(
        nestedContent(MAX_SHARED_CONTENT_DEPTH),
      ),
    ).toBe(true);
  });

  it("rejects content one level beyond the maximum", () => {
    expect(
      accepts(
        nestedContent(MAX_SHARED_CONTENT_DEPTH + 1),
      ),
    ).toBe(false);
  });

  it("rejects extremely deep content safely", () => {
    expect(
      accepts(nestedContent(10000)),
    ).toBe(false);
  });

  it("counts nested arrays toward the depth limit", () => {
    let value: unknown = null;

    for (
      let index = 0;
      index < MAX_SHARED_CONTENT_DEPTH;
      index++
    ) {
      value = [value];
    }

    expect(accepts({ value })).toBe(false);
  });
});

describe("shared content node boundaries", () => {
  it("accepts content below the node limit", () => {
    expect(
      accepts({
        items: Array.from(
          { length: MAX_SHARED_CONTENT_NODES - 3 },
          () => 0,
        ),
      }),
    ).toBe(true);
  });

  it("accepts the exact maximum node count", () => {
    expect(
      accepts({
        items: Array.from(
          { length: MAX_SHARED_CONTENT_NODES - 2 },
          () => 0,
        ),
      }),
    ).toBe(true);
  });

  it("rejects one node beyond the maximum", () => {
    expect(
      accepts({
        items: Array.from(
          { length: MAX_SHARED_CONTENT_NODES - 1 },
          () => 0,
        ),
      }),
    ).toBe(false);
  });

  it("counts nodes across separate branches", () => {
    expect(
      accepts({
        first: Array.from(
          { length: 13000 },
          () => 0,
        ),
        second: Array.from(
          { length: 13000 },
          () => 0,
        ),
      }),
    ).toBe(false);
  });

  it("counts repeated references independently", () => {
    const value = { progress: 1 };

    expect(
      accepts({
        items: Array.from(
          { length: 13000 },
          () => value,
        ),
      }),
    ).toBe(false);
  });
});

describe("shared content serialized byte boundaries", () => {
  const overhead = new TextEncoder().encode(
    JSON.stringify({ text: "" }),
  ).byteLength;

  const availableBytes =
    MAX_SHARED_CONTENT_BYTES - overhead;

  it("accepts content below the byte limit", () => {
    expect(
      accepts({
        text: "a".repeat(availableBytes - 1),
      }),
    ).toBe(true);
  });

  it("accepts the exact maximum byte count", () => {
    expect(
      accepts({
        text: "a".repeat(availableBytes),
      }),
    ).toBe(true);
  });

  it("rejects one byte beyond the maximum", () => {
    expect(
      accepts({
        text: "a".repeat(availableBytes + 1),
      }),
    ).toBe(false);
  });

  it("accepts ordinary multilingual content", () => {
    expect(
      accepts({
        text: "Shqip — Përshëndetje — 日本語 — 🌍",
      }),
    ).toBe(true);
  });

  it.each([
    { character: "é", bytes: 2 },
    { character: "€", bytes: 3 },
    { character: "🌍", bytes: 4 },
  ])(
    "measures UTF-8 bytes for $character correctly",
    ({ character, bytes }) => {
      const count = Math.floor(
        availableBytes / bytes,
      );

      const remainder =
        availableBytes - count * bytes;

      const text =
        character.repeat(count) +
        "a".repeat(remainder);

      expect(accepts({ text })).toBe(true);

      expect(
        accepts({ text: text + "a" }),
      ).toBe(false);
    },
  );

  it("counts JSON escape sequences", () => {
    expect(
      accepts({
        text: '"'.repeat(availableBytes),
      }),
    ).toBe(false);
  });

  it("counts property names toward the byte limit", () => {
    expect(
      accepts({
        ["a".repeat(MAX_SHARED_CONTENT_BYTES)]: true,
      }),
    ).toBe(false);
  });

  it("counts serialized content across all branches", () => {
    expect(
      accepts({
        first: "a".repeat(300000),
        second: "b".repeat(300000),
      }),
    ).toBe(false);
  });
});

describe("shared content validation errors", () => {
  it("returns a Zod validation failure", () => {
    const result =
      sharedResourceContentSchema.safeParse({
        value: undefined,
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "custom",
            message: "Invalid shared resource content.",
          }),
        ]),
      );
    }
  });

  it("does not expose invalid content in error messages", () => {
    const result =
      sharedResourceContentSchema.safeParse({
        privateValue: "PRIVATE_TEST_VALUE",
        invalid: undefined,
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.message).not.toContain(
        "PRIVATE_TEST_VALUE",
      );
    }
  });

  it("does not throw from safeParse for circular content", () => {
    const content: Record<string, unknown> = {};

    content.self = content;

    expect(() =>
      sharedResourceContentSchema.safeParse(content),
    ).not.toThrow();
  });

  it("does not retain validation state between calls", () => {
    expect(accepts({ value: undefined })).toBe(false);
    expect(accepts({ value: 1 })).toBe(true);
    expect(accepts({ value: Infinity })).toBe(false);
    expect(accepts({ value: 2 })).toBe(true);
  });
});
