import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  validateSharedResourceContent,
} from "./sharedContentIntegrity";

describe("shared resource content integrity", () => {
  it("accepts ordinary structured content", () => {
    const content = {
      title: "Learn geography",
      progress: 25,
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
      validateSharedResourceContent(
        content,
      ),
    ).toEqual(content);
  });

  it("accepts empty content", () => {
    expect(
      validateSharedResourceContent({}),
    ).toEqual({});
  });

  it.each([
    { value: undefined },
    { value: NaN },
    { value: Infinity },
    { value: -Infinity },
    { value: BigInt(1) },
    { value: new Date() },
    { value: new Map() },
    { value: new Set() },
    { value: () => true },
    { value: Symbol("invalid") },
  ])(
    "rejects unsupported content values",
    (content) => {
      expect(() =>
        validateSharedResourceContent(
          content,
        ),
      ).toThrow(
        "Invalid shared resource content",
      );
    },
  );

  it.each([
    { value: null },
    { value: [] },
    { value: "text" },
    { value: 42 },
    { value: true },
  ])(
    "rejects non-object root content",
    ({ value }) => {
      expect(() =>
        validateSharedResourceContent(
          value,
        ),
      ).toThrow(
        "Invalid shared resource content",
      );
    },
  );

  it("rejects circular references", () => {
    const content: Record<string, unknown> = {};

    content.self = content;

    expect(() =>
      validateSharedResourceContent(
        content,
      ),
    ).toThrow(
      "Invalid shared resource content",
    );
  });

  it("permits repeated non-circular references", () => {
    const value = {
      progress: 10,
    };

    expect(
      validateSharedResourceContent({
        first: value,
        second: value,
      }),
    ).toEqual({
      first: value,
      second: value,
    });
  });

  it.each([
    "__proto__",
    "constructor",
    "prototype",
  ])(
    "rejects unsafe property names: %s",
    (key) => {
      const content =
        JSON.parse(
          `{"${key}":{"invalid":true}}`,
        );

      expect(() =>
        validateSharedResourceContent(
          content,
        ),
      ).toThrow(
        "Invalid shared resource content",
      );
    },
  );

  it("rejects excessive nesting", () => {
    let content: unknown = {};

    for (let index = 0; index < 30; index++) {
      content = {
        nested: content,
      };
    }

    expect(() =>
      validateSharedResourceContent(
        content,
      ),
    ).toThrow(
      "Invalid shared resource content",
    );
  });

  it("rejects excessive node counts", () => {
    expect(() =>
      validateSharedResourceContent({
        items: Array.from(
          { length: 30000 },
          () => 1,
        ),
      }),
    ).toThrow(
      "Invalid shared resource content",
    );
  });

  it("rejects excessive serialized content", () => {
    expect(() =>
      validateSharedResourceContent({
        text: "a".repeat(600000),
      }),
    ).toThrow(
      "Invalid shared resource content",
    );
  });
});

describe("shared resource array integrity", () => {
  it("rejects sparse arrays", () => {
    const sparse = new Array(3);

    sparse[0] = "valid";

    expect(() =>
      validateSharedResourceContent({
        items: sparse,
      }),
    ).toThrow(
      "Invalid shared resource content",
    );
  });

  it("rejects oversized sparse arrays", () => {
    expect(() =>
      validateSharedResourceContent({
        items: new Array(1000000),
      }),
    ).toThrow(
      "Invalid shared resource content",
    );
  });
});
