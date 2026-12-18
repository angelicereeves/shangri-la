import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  assertGrowthPathCandidateStructure,
  assertGrowthPathStoredStructure,
} from "./pathMutationStructure";

/* =========================================================
   Structural validation harness
========================================================= */

const validators = [
  {
    name: "candidate",
    validate: assertGrowthPathCandidateStructure,
    invalidCode: "VALIDATION_FAILED",
    limitCode: "LIMIT_EXCEEDED",
  },
  {
    name: "stored",
    validate: assertGrowthPathStoredStructure,
    invalidCode: "INTEGRITY_ERROR",
    limitCode: "INTEGRITY_ERROR",
  },
] as const;

function expectError(
  operation: () => unknown,
  code: string,
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Supported document structures
========================================================= */

describe.each(validators)(
  "$name supported document structures",
  ({ validate }) => {
    it.each([
      ["empty object", {}],
      ["string", { value: "content" }],
      ["empty string", { value: "" }],
      ["zero", { value: 0 }],
      ["negative number", { value: -1 }],
      ["decimal", { value: 1.5 }],
      ["maximum safe integer", {
        value: Number.MAX_SAFE_INTEGER,
      }],
      ["true", { value: true }],
      ["false", { value: false }],
      ["null", { value: null }],
      ["undefined optional property", {
        value: undefined,
      }],
      ["empty array", { value: [] }],
      ["string array", {
        value: ["one", "two"],
      }],
      ["mixed scalar array", {
        value: ["one", 2, true, null],
      }],
      ["nested object", {
        value: { nested: "content" },
      }],
      ["object array", {
        value: [{ id: "one" }, { id: "two" }],
      }],
      ["array inside nested object", {
        value: { ids: ["one", "two"] },
      }],
      ["object inside array containing array", {
        value: [{ ids: ["one", "two"] }],
      }],
    ])(
      "accepts %s",
      (_name, document) => {
        expect(() => validate(document))
          .not.toThrow();
      },
    );

    it("accepts a null-prototype object", () => {
      const document = Object.assign(
        Object.create(null),
        {
          title: "Learn TypeScript",
        },
      );

      expect(() => validate(document))
        .not.toThrow();
    });

    it("accepts frozen documents", () => {
      const document = Object.freeze({
        title: "Learn TypeScript",
        ids: Object.freeze(["one", "two"]),
        nested: Object.freeze({
          value: "content",
        }),
      });

      expect(() => validate(document))
        .not.toThrow();
    });

    it("accepts sealed documents", () => {
      const document = Object.seal({
        title: "Learn TypeScript",
      });

      expect(() => validate(document))
        .not.toThrow();
    });

    it("accepts non-extensible documents", () => {
      const document = Object.preventExtensions({
        title: "Learn TypeScript",
      });

      expect(() => validate(document))
        .not.toThrow();
    });

    it("accepts repeated non-circular references", () => {
      const shared = {
        id: "shared",
      };

      expect(() =>
        validate({
          first: shared,
          second: shared,
          values: [shared, shared],
        }),
      ).not.toThrow();
    });

    it("does not mutate the supplied document", () => {
      const document = {
        title: "  Learn TypeScript  ",
        description: undefined,
        ids: ["two", "one"],
        nested: {
          value: "  content  ",
        },
      };

      const original = structuredClone(document);

      validate(document);

      expect(document).toStrictEqual(original);
    });
  },
);

/* =========================================================
   Unsupported root values
========================================================= */

describe.each(validators)(
  "$name unsupported root values",
  ({ validate, invalidCode }) => {
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["string", "content"],
      ["number", 1],
      ["boolean", true],
      ["array", []],
      ["function", () => null],
      ["symbol", Symbol("invalid")],
      ["bigint", BigInt(1)],
      ["date", new Date()],
      ["map", new Map()],
      ["set", new Set()],
      ["regular expression", /invalid/],
    ])(
      "rejects %s",
      (_name, document) => {
        expectError(
          () => validate(document),
          invalidCode,
        );
      },
    );
  },
);

/* =========================================================
   Unsupported nested values
========================================================= */

describe.each(validators)(
  "$name unsupported nested values",
  ({ validate, invalidCode }) => {
    it.each([
      ["NaN", NaN],
      ["positive infinity", Infinity],
      ["negative infinity", -Infinity],
      ["function", () => null],
      ["symbol", Symbol("invalid")],
      ["bigint", BigInt(1)],
      ["date", new Date()],
      ["map", new Map()],
      ["set", new Set()],
      ["weak map", new WeakMap()],
      ["weak set", new WeakSet()],
      ["regular expression", /invalid/],
      ["error", new Error("invalid")],
      ["typed array", new Uint8Array([1, 2])],
      ["boxed string", new String("invalid")],
      ["boxed number", new Number(1)],
      ["boxed boolean", new Boolean(true)],
    ])(
      "rejects nested %s",
      (_name, value) => {
        expectError(
          () => validate({ value }),
          invalidCode,
        );
      },
    );

    it("rejects class instances", () => {
      class CustomDocument {
        title = "content";
      }

      expectError(
        () =>
          validate({
            value: new CustomDocument(),
          }),
        invalidCode,
      );
    });

    it("rejects custom prototypes", () => {
      const document = Object.create({
        inherited: "content",
      });

      document.title = "content";

      expectError(
        () => validate(document),
        invalidCode,
      );
    });

    it("rejects array subclasses", () => {
      class CustomArray extends Array<string> {}

      expectError(
        () =>
          validate({
            values: new CustomArray("one"),
          }),
        invalidCode,
      );
    });
  },
);

/* =========================================================
   Accessor protection
========================================================= */

describe.each(validators)(
  "$name accessor protection",
  ({ validate, invalidCode }) => {
    describe.each([
      true,
      false,
    ])(
      "enumerable accessor %s",
      (enumerable) => {
        it.each([
          "id",
          "userId",
          "schemaVersion",
          "version",
          "createdAt",
          "updatedAt",
          "pathId",
          "status",
          "archivedAt",
          "completedAt",
          "description",
        ])(
          "rejects %s without executing its getter",
          (field) => {
            const getter = vi.fn(() => {
              throw new Error(
                "Getter must not execute.",
              );
            });

            const document = {};

            Object.defineProperty(
              document,
              field,
              {
                enumerable,
                get: getter,
              },
            );

            expectError(
              () => validate(document),
              invalidCode,
            );

            expect(getter).not.toHaveBeenCalled();
          },
        );
      },
    );

    it("rejects setter-only properties", () => {
      const setter = vi.fn();

      const document = {};

      Object.defineProperty(
        document,
        "title",
        {
          enumerable: true,
          set: setter,
        },
      );

      expectError(
        () => validate(document),
        invalidCode,
      );

      expect(setter).not.toHaveBeenCalled();
    });

    it("rejects nested accessors without execution", () => {
      const getter = vi.fn(() => "content");

      const nested = {};

      Object.defineProperty(
        nested,
        "title",
        {
          enumerable: true,
          get: getter,
        },
      );

      expectError(
        () => validate({ nested }),
        invalidCode,
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects array element accessors without execution", () => {
      const getter = vi.fn(() => "content");

      const values = ["one"];

      Object.defineProperty(
        values,
        "0",
        {
          enumerable: true,
          get: getter,
        },
      );

      expectError(
        () => validate({ values }),
        invalidCode,
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects hidden array element accessors without execution", () => {
      const getter = vi.fn(() => "content");

      const values = ["one"];

      Object.defineProperty(
        values,
        "0",
        {
          enumerable: false,
          get: getter,
        },
      );

      expectError(
        () => validate({ values }),
        invalidCode,
      );

      expect(getter).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Proxy protection
========================================================= */

describe.each(validators)(
  "$name proxy protection",
  ({ validate, invalidCode }) => {
    it.each([
      "root",
      "nested object",
      "array element",
      "array",
    ] as const)(
      "rejects a proxy in %s without executing traps",
      (location) => {
        const get = vi.fn(() => {
          throw new Error("Unexpected get trap.");
        });

        const ownKeys = vi.fn(() => {
          throw new Error("Unexpected ownKeys trap.");
        });

        const getPrototypeOf = vi.fn(() => {
          throw new Error(
            "Unexpected getPrototypeOf trap.",
          );
        });

        const getOwnPropertyDescriptor = vi.fn(() => {
          throw new Error(
            "Unexpected descriptor trap.",
          );
        });

        const handler = {
          get,
          ownKeys,
          getPrototypeOf,
          getOwnPropertyDescriptor,
        };

        const proxy = new Proxy(
          location === "array"
            ? ["one"]
            : { title: "content" },
          handler,
        );

        const document =
          location === "root"
            ? proxy
            : location === "array element"
              ? { values: [proxy] }
              : { value: proxy };

        expectError(
          () => validate(document),
          invalidCode,
        );

        expect(get).not.toHaveBeenCalled();
        expect(ownKeys).not.toHaveBeenCalled();

        expect(getPrototypeOf)
          .not.toHaveBeenCalled();

        expect(getOwnPropertyDescriptor)
          .not.toHaveBeenCalled();
      },
    );

    it("rejects revoked proxies", () => {
      const { proxy, revoke } =
        Proxy.revocable({}, {});

      revoke();

      expectError(
        () => validate(proxy),
        invalidCode,
      );
    });
  },
);

/* =========================================================
   Hidden and symbol property protection
========================================================= */

describe.each(validators)(
  "$name hidden property protection",
  ({ validate, invalidCode }) => {
    it.each([
      "id",
      "userId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "pathId",
      "unknownField",
    ])(
      "rejects hidden %s",
      (field) => {
        const document = {};

        Object.defineProperty(
          document,
          field,
          {
            value: "hidden",
            enumerable: false,
          },
        );

        expectError(
          () => validate(document),
          invalidCode,
        );
      },
    );

    it("rejects hidden nested properties", () => {
      const nested = {};

      Object.defineProperty(
        nested,
        "hidden",
        {
          value: "content",
          enumerable: false,
        },
      );

      expectError(
        () => validate({ nested }),
        invalidCode,
      );
    });

    it("rejects hidden array elements", () => {
      const values = ["one"];

      Object.defineProperty(
        values,
        "0",
        {
          value: "one",
          enumerable: false,
        },
      );

      expectError(
        () => validate({ values }),
        invalidCode,
      );
    });

    it.each([
      true,
      false,
    ])(
      "rejects symbol property with enumerable %s",
      (enumerable) => {
        const document = {};

        Object.defineProperty(
          document,
          Symbol("hidden"),
          {
            value: "content",
            enumerable,
          },
        );

        expectError(
          () => validate(document),
          invalidCode,
        );
      },
    );

    it("rejects array symbol properties", () => {
      const values = ["one"];

      Object.defineProperty(
        values,
        Symbol("hidden"),
        {
          value: "content",
        },
      );

      expectError(
        () => validate({ values }),
        invalidCode,
      );
    });
  },
);

/* =========================================================
   Array integrity
========================================================= */

describe.each(validators)(
  "$name array integrity",
  ({ validate, invalidCode }) => {
    it.each([
      ["undefined element", [undefined]],
      ["nested array", [["one"]]],
      ["empty nested array", [[]]],
      ["sparse array", new Array(2)],
      ["partially sparse array", ["one", , "three"]],
    ])(
      "rejects %s",
      (_name, values) => {
        expectError(
          () => validate({ values }),
          invalidCode,
        );
      },
    );

    it.each([
      "extra",
      "-1",
      "01",
      "1.5",
      "4294967295",
    ])(
      "rejects additional array property %s",
      (key) => {
        const values = ["one"];

        Object.defineProperty(
          values,
          key,
          {
            value: "unexpected",
            enumerable: true,
          },
        );

        expectError(
          () => validate({ values }),
          invalidCode,
        );
      },
    );
  },
);

/* =========================================================
   Circular reference protection
========================================================= */

describe.each(validators)(
  "$name circular reference protection",
  ({ validate, invalidCode }) => {
    it("rejects a direct object cycle", () => {
      const document: Record<string, unknown> = {};

      document.self = document;

      expectError(
        () => validate(document),
        invalidCode,
      );
    });

    it("rejects an indirect object cycle", () => {
      const first: Record<string, unknown> = {};
      const second: Record<string, unknown> = {};

      first.second = second;
      second.first = first;

      expectError(
        () => validate(first),
        invalidCode,
      );
    });

    it("rejects a circular array", () => {
      const values: unknown[] = [];

      values.push(values);

      expectError(
        () => validate({ values }),
        invalidCode,
      );
    });

    it("rejects a mixed object-array cycle", () => {
      const document: Record<string, unknown> = {};

      document.values = [document];

      expectError(
        () => validate(document),
        invalidCode,
      );
    });
  },
);

/* =========================================================
   Shared persistence field restrictions
========================================================= */

describe.each(validators)(
  "$name persistence field restrictions",
  ({ validate, invalidCode }) => {
    it.each([
      "",
      "__reserved__",
      "a".repeat(1501),
      "é".repeat(751),
    ])(
      "rejects invalid field name %j",
      (key) => {
        expectError(
          () =>
            validate({
              [key]: "content",
            }),
          invalidCode,
        );
      },
    );
  },
);

/* =========================================================
   Nesting depth boundaries
========================================================= */

describe.each(validators)(
  "$name nesting depth boundaries",
  ({ validate, limitCode }) => {
    const maximumDepth =
      GROWTH_VALIDATION_LIMITS.maximumDocumentDepth;

    function createNestedDocument(
      depth: number,
    ): Record<string, unknown> {
      let document: Record<string, unknown> = {};

      for (let index = 0; index < depth; index++) {
        document = {
          nested: document,
        };
      }

      return document;
    }

    it.each([
      0,
      maximumDepth - 1,
      maximumDepth,
    ])(
      "accepts depth %s",
      (depth) => {
        expect(() =>
          validate(createNestedDocument(depth)),
        ).not.toThrow();
      },
    );

    it.each([
      maximumDepth + 1,
      maximumDepth + 2,
      maximumDepth + 10,
    ])(
      "rejects depth %s",
      (depth) => {
        expectError(
          () =>
            validate(createNestedDocument(depth)),
          limitCode,
        );
      },
    );
  },
);
