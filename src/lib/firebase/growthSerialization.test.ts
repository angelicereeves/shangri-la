import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  serializeGrowthDocument,
  estimateGrowthDocumentBytes,
  assertGrowthDocumentSize,
  prepareGrowthFirestoreData,
} from "./growthSerialization";

describe("Growth document serialization", () => {
  it("preserves supported scalar values", () => {
    const source = {
      title: "Learn TypeScript",
      count: 10,
      fraction: 0.5,
      active: true,
      archived: false,
      optional: null,
    };

    expect(
      serializeGrowthDocument(source),
    ).toEqual(source);
  });

  it("omits undefined object properties", () => {
    expect(
      serializeGrowthDocument({
        title: "Skill",
        notes: undefined,
        metadata: {
          description: undefined,
          count: 2,
        },
      }),
    ).toEqual({
      title: "Skill",
      metadata: {
        count: 2,
      },
    });
  });

  it("preserves array order", () => {
    expect(
      serializeGrowthDocument({
        steps: ["third", "first", "second"],
      }),
    ).toEqual({
      steps: ["third", "first", "second"],
    });
  });

  it("supports arrays of plain objects", () => {
    expect(
      serializeGrowthDocument({
        steps: [
          { id: "one", notes: undefined },
          { id: "two", completed: true },
        ],
      }),
    ).toEqual({
      steps: [
        { id: "one" },
        { id: "two", completed: true },
      ],
    });
  });

  it("supports arrays inside objects within arrays", () => {
    const source = {
      sections: [
        {
          lessons: ["one", "two"],
        },
      ],
    };

    expect(
      serializeGrowthDocument(source),
    ).toEqual(source);
  });

  it("supports empty objects and arrays", () => {
    expect(
      serializeGrowthDocument({
        metadata: {},
        tags: [],
      }),
    ).toEqual({
      metadata: {},
      tags: [],
    });
  });

  it("supports null-prototype objects", () => {
    const source = Object.assign(
      Object.create(null),
      { title: "Skill" },
    );

    expect(
      serializeGrowthDocument(source),
    ).toEqual({ title: "Skill" });
  });

  it("does not mutate the source", () => {
    const nested = Object.freeze({
      title: "Skill",
      notes: undefined,
    });

    const source = Object.freeze({
      nested,
      tags: Object.freeze(["typescript"]),
    });

    const result =
      serializeGrowthDocument(source);

    expect(result).not.toBe(source);
    expect(result.nested).not.toBe(nested);
    expect(result.tags).not.toBe(source.tags);

    expect(
      Object.hasOwn(nested, "notes"),
    ).toBe(true);
  });

  it("permits repeated non-circular references", () => {
    const shared = { title: "Shared" };

    expect(
      serializeGrowthDocument({
        first: shared,
        second: shared,
      }),
    ).toEqual({
      first: { title: "Shared" },
      second: { title: "Shared" },
    });
  });

  it.each([
    null,
    undefined,
    "text",
    123,
    true,
    [],
    new Date(),
  ])("rejects invalid document root %j", (value) => {
    expect(() =>
      serializeGrowthDocument(value),
    ).toThrow();
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
    BigInt(10),
    Symbol("value"),
    () => true,
    new Date(),
    new Map(),
    new Set(),
    /pattern/,
    new Uint8Array([1, 2]),
  ])("rejects unsupported field value %s", (value) => {
    expect(() =>
      serializeGrowthDocument({ value }),
    ).toThrow();
  });

  it("rejects undefined array elements", () => {
    expect(() =>
      serializeGrowthDocument({
        steps: ["one", undefined, "three"],
      }),
    ).toThrow();
  });

  it("rejects sparse arrays", () => {
    const sparse = new Array(3);
    sparse[0] = "one";
    sparse[2] = "three";

    expect(() =>
      serializeGrowthDocument({ sparse }),
    ).toThrow();
  });

  it("rejects directly nested arrays", () => {
    expect(() =>
      serializeGrowthDocument({
        nested: [["one"], ["two"]],
      }),
    ).toThrow();
  });

  it("rejects circular object references", () => {
    const source: Record<string, unknown> = {};

    source.self = source;

    expect(() =>
      serializeGrowthDocument(source),
    ).toThrow();
  });

  it("rejects circular array references", () => {
    const source: unknown[] = [];
    source.push(source);

    expect(() =>
      serializeGrowthDocument({ source }),
    ).toThrow();
  });

  it("rejects symbol properties", () => {
    expect(() =>
      serializeGrowthDocument({
        [Symbol("hidden")]: "value",
      }),
    ).toThrow();
  });

  it("rejects accessor properties without invoking them", () => {
    let accessed = false;

    const source = {
      get title() {
        accessed = true;
        return "Skill";
      },
    };

    expect(() =>
      serializeGrowthDocument(source),
    ).toThrow();

    expect(accessed).toBe(false);
  });

  it.each([
    "",
    "__reserved__",
    "__proto__",
    "a".repeat(1501),
  ])("rejects invalid field name %s", (key) => {
    expect(() =>
      serializeGrowthDocument({
        [key]: "value",
      }),
    ).toThrow();
  });

  it("rejects excessive nesting", () => {
    let source: Record<string, unknown> = {
      title: "Skill",
    };

    for (
      let index = 0;
      index <= GROWTH_VALIDATION_LIMITS.maximumDocumentDepth;
      index++
    ) {
      source = { nested: source };
    }

    expect(() =>
      serializeGrowthDocument(source),
    ).toThrow();
  });
});

describe("Growth document size", () => {
  it("calculates serialized UTF-8 bytes", () => {
    expect(
      estimateGrowthDocumentBytes({}),
    ).toBe(2);

    expect(
      estimateGrowthDocumentBytes({
        title: "é",
      }),
    ).toBe(
      new TextEncoder().encode(
        JSON.stringify({ title: "é" }),
      ).byteLength,
    );
  });

  it("accepts a document at the configured size limit", () => {
    const maximum =
      GROWTH_VALIDATION_LIMITS.maximumDocumentBytes;

    const overhead =
      estimateGrowthDocumentBytes({ text: "" });

    const document = {
      text: "a".repeat(maximum - overhead),
    };

    expect(
      estimateGrowthDocumentBytes(document),
    ).toBe(maximum);

    expect(() =>
      assertGrowthDocumentSize(document),
    ).not.toThrow();
  });

  it("rejects a document one byte above the limit", () => {
    const maximum =
      GROWTH_VALIDATION_LIMITS.maximumDocumentBytes;

    const overhead =
      estimateGrowthDocumentBytes({ text: "" });

    expect(() =>
      assertGrowthDocumentSize({
        text: "a".repeat(maximum - overhead + 1),
      }),
    ).toThrow();
  });

  it("serializes and validates document size together", () => {
    expect(
      prepareGrowthFirestoreData({
        title: "Skill",
        notes: undefined,
      }),
    ).toEqual({
      title: "Skill",
    });
  });

  it("rejects oversized documents during preparation", () => {
    expect(() =>
      prepareGrowthFirestoreData({
        text: "a".repeat(
          GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
        ),
      }),
    ).toThrow();
  });

  it("rejects invalid documents during preparation", () => {
    expect(() =>
      prepareGrowthFirestoreData({
        value: NaN,
      }),
    ).toThrow();
  });
});

/* =========================================================
   Undefined property serialization policies
========================================================= */

describe("Growth undefined property serialization policies", () => {
  it("preserves default undefined property omission", () => {
    expect(
      serializeGrowthDocument({
        name: "Development",
        description: undefined,
      }),
    ).toEqual({
      name: "Development",
    });
  });

  it("supports explicit undefined property omission", () => {
    expect(
      serializeGrowthDocument(
        {
          name: "Development",
          description: undefined,
        },
        {
          undefinedProperties: "omit",
        },
      ),
    ).toEqual({
      name: "Development",
    });
  });

  it("rejects undefined root object properties in strict mode", () => {
    expect(() =>
      serializeGrowthDocument(
        {
          name: "Development",
          description: undefined,
        },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toThrow(
      "Growth documents cannot contain undefined object properties.",
    );
  });

  it("rejects undefined nested object properties in strict mode", () => {
    expect(() =>
      serializeGrowthDocument(
        {
          metadata: {
            source: undefined,
          },
        },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toThrow(
      "Growth documents cannot contain undefined object properties.",
    );
  });

  it("rejects undefined object properties inside arrays", () => {
    expect(() =>
      serializeGrowthDocument(
        {
          entries: [
            {
              id: "one",
              description: undefined,
            },
          ],
        },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toThrow(
      "Growth documents cannot contain undefined object properties.",
    );
  });

  it("propagates strict mode through multiple nesting levels", () => {
    expect(() =>
      serializeGrowthDocument(
        {
          first: {
            second: [
              {
                third: {
                  fourth: undefined,
                },
              },
            ],
          },
        },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toThrow(
      "Growth documents cannot contain undefined object properties.",
    );
  });

  it("accepts canonical documents in strict mode", () => {
    const source = {
      name: "Development",
      metadata: {
        active: true,
      },
      entries: [
        {
          id: "one",
        },
      ],
    };

    expect(
      serializeGrowthDocument(source, {
        undefinedProperties: "reject",
      }),
    ).toEqual(source);
  });

  it("preserves explicit null values in strict mode", () => {
    expect(
      serializeGrowthDocument(
        {
          description: null,
          metadata: {
            source: null,
          },
        },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toEqual({
      description: null,
      metadata: {
        source: null,
      },
    });
  });

  it("continues rejecting undefined array elements in strict mode", () => {
    expect(() =>
      serializeGrowthDocument(
        {
          entries: ["one", undefined],
        },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toThrow();
  });

  it("continues rejecting sparse arrays in strict mode", () => {
    const entries = new Array(2);

    entries[1] = "two";

    expect(() =>
      serializeGrowthDocument(
        { entries },
        {
          undefinedProperties: "reject",
        },
      ),
    ).toThrow();
  });

  it("preserves write preparation omission behavior", () => {
    expect(
      prepareGrowthFirestoreData({
        name: "Development",
        description: undefined,
        metadata: {
          source: undefined,
        },
      }),
    ).toEqual({
      name: "Development",
      metadata: {},
    });
  });

  it("rejects unsupported runtime serialization policies", () => {
    expect(() =>
      serializeGrowthDocument(
        { name: "Development" },
        {
          undefinedProperties: "invalid" as never,
        },
      ),
    ).toThrow(
      "Invalid Growth undefined property policy.",
    );
  });
});
