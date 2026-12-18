import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthEntityShape,
} from "@/lib/validation/growth/common";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareValidatedGrowthDocument,
} from "./documentPreparation";

const documentSchema = z.strictObject({
  ...growthEntityShape,
  title: z.string().min(1),
  favorite: z.boolean(),
  notes: z.string().optional(),
  tags: z.array(z.string()),
});

const document = {
  id: "skill-1",
  userId: "user-1",
  schemaVersion: 1,
  version: 1,
  createdAt: "2026-12-11T10:00:00.000Z",
  updatedAt: "2026-12-11T10:00:00.000Z",
  title: "Guitar",
  favorite: false,
  tags: ["music", "creative"],
};

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"],
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Valid document preparation
========================================================= */

describe("Growth validated document preparation", () => {
  it("prepares a valid complete document", () => {
    expect(
      prepareValidatedGrowthDocument(
        document,
        documentSchema,
      ),
    ).toEqual(document);
  });

  it("returns an independent document", () => {
    const prepared = prepareValidatedGrowthDocument(
      document,
      documentSchema,
    );

    expect(prepared).not.toBe(document);
    expect(prepared.tags).not.toBe(document.tags);
  });

  it("omits undefined optional properties", () => {
    const prepared = prepareValidatedGrowthDocument(
      {
        ...document,
        notes: undefined,
      },
      documentSchema,
    );

    expect(Object.hasOwn(prepared, "notes")).toBe(false);
  });

  it("preserves defined optional properties", () => {
    expect(
      prepareValidatedGrowthDocument(
        {
          ...document,
          notes: "Practice every morning.",
        },
        documentSchema,
      ),
    ).toEqual({
      ...document,
      notes: "Practice every morning.",
    });
  });

  it("preserves array order", () => {
    expect(
      prepareValidatedGrowthDocument(
        document,
        documentSchema,
      ).tags,
    ).toEqual(["music", "creative"]);
  });

  it("preserves false and zero values", () => {
    const schema = z.strictObject({
      favorite: z.boolean(),
      count: z.number(),
    });

    expect(
      prepareValidatedGrowthDocument(
        { favorite: false, count: 0 },
        schema,
      ),
    ).toEqual({
      favorite: false,
      count: 0,
    });
  });

  it("preserves null when explicitly permitted", () => {
    expect(
      prepareValidatedGrowthDocument(
        { value: null },
        z.strictObject({
          value: z.string().nullable(),
        }),
      ),
    ).toEqual({ value: null });
  });
});

/* =========================================================
   Schema validation
========================================================= */

describe("Growth persistence schema enforcement", () => {
  it.each([
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "title",
    "favorite",
    "tags",
  ])("rejects missing required field %s", (field) => {
    const incomplete: Record<string, unknown> = {
      ...document,
    };

    delete incomplete[field];

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        incomplete,
        documentSchema,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    { id: "" },
    { userId: "invalid/user" },
    { schemaVersion: 2 },
    { version: 0 },
    { title: "" },
    { favorite: "false" },
    { tags: "music" },
    { notes: null },
    { createdAt: "invalid" },
    { updatedAt: "2026-12-11T11:00:00.000+01:00" },
    { unexpectedField: true },
  ])("rejects invalid document fields %j", (overrides) => {
    expectDomainError(
      () => prepareValidatedGrowthDocument(
        {
          ...document,
          ...overrides,
        },
        documentSchema,
      ),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Structural safety
========================================================= */

describe("Growth document structural safety", () => {
  it.each([
    null,
    undefined,
    [],
    "document",
    1,
    true,
    new Date(),
  ])("rejects unsupported document root %j", (value) => {
    expectDomainError(
      () => prepareValidatedGrowthDocument(
        value,
        z.unknown(),
      ),
      "VALIDATION_FAILED",
    );
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
    new Date(),
    new Map(),
    new Set(),
    Symbol("value"),
    BigInt(1),
    () => true,
    [["nested"]],
    [undefined],
  ])("rejects unsupported nested value %s", (value) => {
    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { value },
        z.unknown(),
      ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects circular documents before schema parsing", () => {
    const circular: Record<string, unknown> = {};

    circular.self = circular;

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        circular,
        z.unknown(),
      ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects accessors without invoking them", () => {
    let accessed = false;

    const candidate = {
      get title() {
        accessed = true;
        return "Guitar";
      },
    };

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        candidate,
        z.unknown(),
      ),
      "VALIDATION_FAILED",
    );

    expect(accessed).toBe(false);
  });

  it("rejects unsupported schema output", () => {
    const schema = z.strictObject({
      value: z.string().transform(
        (value) => new Date(value),
      ),
    });

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { value: document.createdAt },
        schema,
      ),
      "VALIDATION_FAILED",
    );
  });
});

/* =========================================================
   Schema stability
========================================================= */

describe("Growth persistence schema stability", () => {
  it("accepts stable normalization", () => {
    const schema = z.strictObject({
      title: z.string().trim(),
    });

    expect(
      prepareValidatedGrowthDocument(
        { title: "  Guitar  " },
        schema,
      ),
    ).toEqual({
      title: "Guitar",
    });
  });

  it("accepts stable default values", () => {
    const schema = z.strictObject({
      favorite: z.boolean().default(false),
    });

    expect(
      prepareValidatedGrowthDocument({}, schema),
    ).toEqual({
      favorite: false,
    });
  });

  it("rejects repeatedly changing numeric values", () => {
    const schema = z.strictObject({
      count: z.number().transform(
        (value) => value + 1,
      ),
    });

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { count: 1 },
        schema,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects repeatedly changing text values", () => {
    const schema = z.strictObject({
      title: z.string().transform(
        (value) => value + "!",
      ),
    });

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { title: "Guitar" },
        schema,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects repeatedly changing array order", () => {
    const schema = z.strictObject({
      values: z.array(z.number()).transform(
        (values) => [...values].reverse(),
      ),
    });

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { values: [1, 2, 3] },
        schema,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects output incompatible with its input schema", () => {
    const schema = z.strictObject({
      value: z.string().transform(
        (value) => Number(value),
      ),
    });

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { value: "123" },
        schema,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("ignores object property ordering differences", () => {
    const schema = z.strictObject({
      first: z.number(),
      second: z.number(),
    }).transform(
      (value) => ({
        second: value.second,
        first: value.first,
      }),
    );

    expect(
      prepareValidatedGrowthDocument(
        { first: 1, second: 2 },
        schema,
      ),
    ).toEqual({
      first: 1,
      second: 2,
    });
  });

  it("supports stable nested documents", () => {
    const schema = z.strictObject({
      nested: z.strictObject({
        values: z.array(
          z.strictObject({
            title: z.string().trim(),
            active: z.boolean(),
          }),
        ),
      }),
    });

    expect(
      prepareValidatedGrowthDocument(
        {
          nested: {
            values: [
              {
                title: " Guitar ",
                active: true,
              },
            ],
          },
        },
        schema,
      ),
    ).toEqual({
      nested: {
        values: [
          {
            title: "Guitar",
            active: true,
          },
        ],
      },
    });
  });
});

/* =========================================================
   Document limits
========================================================= */

describe("Growth validated document limits", () => {
  const schema = z.strictObject({
    text: z.string(),
  });

  const maximum =
    GROWTH_VALIDATION_LIMITS.maximumDocumentBytes;

  const overhead = new TextEncoder().encode(
    JSON.stringify({ text: "" }),
  ).byteLength;

  it("accepts the exact document size limit", () => {
    const candidate = {
      text: "a".repeat(maximum - overhead),
    };

    expect(
      prepareValidatedGrowthDocument(
        candidate,
        schema,
      ),
    ).toEqual(candidate);
  });

  it("rejects documents above the size limit", () => {
    expectDomainError(
      () => prepareValidatedGrowthDocument(
        {
          text: "a".repeat(maximum - overhead + 1),
        },
        schema,
      ),
      "LIMIT_EXCEEDED",
    );
  });

  it("checks size after schema normalization", () => {
    const expandingSchema = z.strictObject({
      text: z.string().transform(
        () => "a".repeat(maximum),
      ),
    });

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        { text: "small" },
        expandingSchema,
      ),
      "LIMIT_EXCEEDED",
    );
  });

  it("rejects excessive nesting", () => {
    let candidate: Record<string, unknown> = {
      value: true,
    };

    for (
      let index = 0;
      index <= GROWTH_VALIDATION_LIMITS.maximumDocumentDepth;
      index++
    ) {
      candidate = { nested: candidate };
    }

    expectDomainError(
      () => prepareValidatedGrowthDocument(
        candidate,
        z.unknown(),
      ),
      "LIMIT_EXCEEDED",
    );
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth document preparation immutability", () => {
  it("does not mutate frozen source documents", () => {
    const frozen = Object.freeze({
      ...document,
      tags: Object.freeze([...document.tags]),
      notes: undefined,
    });

    expect(
      prepareValidatedGrowthDocument(
        frozen,
        documentSchema,
      ),
    ).toEqual(document);

    expect(Object.hasOwn(frozen, "notes")).toBe(true);
    expect(frozen.tags).toEqual(document.tags);
  });

  it("produces independent results across calls", () => {
    const first = prepareValidatedGrowthDocument(
      document,
      documentSchema,
    );

    const second = prepareValidatedGrowthDocument(
      document,
      documentSchema,
    );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.tags).not.toBe(second.tags);
  });

  it("produces deterministic repeated results", () => {
    for (let index = 0; index < 100; index++) {
      expect(
        prepareValidatedGrowthDocument(
          document,
          documentSchema,
        ),
      ).toEqual(document);
    }
  });
});
