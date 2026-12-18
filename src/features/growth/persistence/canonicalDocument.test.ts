import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import {
  parseCanonicalGrowthDocument,
  prepareValidatedGrowthDocument,
} from "./documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Fixtures
========================================================= */

const documentSchema = z.strictObject({
  name: z.string().trim().min(1),

  description: z.string().trim().optional(),

  version: z.number().int().positive(),

  active: z.boolean(),

  labels: z.array(
    z.string().trim().min(1),
  ),

  metadata: z.strictObject({
    source: z.string().trim().min(1),
    priority: z.number().int(),
  }),
});

function createDocument() {
  return {
    name: "Software Engineering",

    version: 1,

    active: true,

    labels: ["TypeScript", "React"],

    metadata: {
      source: "manual",
      priority: 1,
    },
  };
}

/* =========================================================
   Valid canonical documents
========================================================= */

describe("Canonical Growth document validation", () => {
  it("accepts a canonical stored document", () => {
    const stored = createDocument();

    expect(
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ),
    ).toEqual(stored);
  });

  it("preserves the inferred schema output type", () => {
    const result = parseCanonicalGrowthDocument(
      createDocument(),
      documentSchema,
    );

    expectTypeOf(result).toEqualTypeOf<
      z.output<typeof documentSchema>
    >();
  });

  it("accepts absent optional fields", () => {
    const result = parseCanonicalGrowthDocument(
      createDocument(),
      documentSchema,
    );

    expect(
      Object.hasOwn(result, "description"),
    ).toBe(false);
  });

  it("accepts canonical optional fields", () => {
    const stored = {
      ...createDocument(),
      description: "Professional development",
    };

    expect(
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ),
    ).toEqual(stored);
  });

  it("ignores root property ordering", () => {
    const original = createDocument();

    const reordered = {
      metadata: original.metadata,
      labels: original.labels,
      active: original.active,
      version: original.version,
      name: original.name,
    };

    expect(
      parseCanonicalGrowthDocument(
        reordered,
        documentSchema,
      ),
    ).toEqual(original);
  });

  it("ignores nested property ordering", () => {
    const original = createDocument();

    const reordered = {
      ...original,
      metadata: {
        priority: 1,
        source: "manual",
      },
    };

    expect(
      parseCanonicalGrowthDocument(
        reordered,
        documentSchema,
      ),
    ).toEqual(original);
  });

  it("preserves array ordering", () => {
    const stored = {
      ...createDocument(),
      labels: ["React", "TypeScript"],
    };

    expect(
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ).labels,
    ).toEqual(["React", "TypeScript"]);
  });

  it("does not mutate the supplied document", () => {
    const stored = createDocument();

    const original = structuredClone(stored);

    parseCanonicalGrowthDocument(
      stored,
      documentSchema,
    );

    expect(stored).toEqual(original);
  });

  it("returns independently parsed document data", () => {
    const stored = createDocument();

    const result = parseCanonicalGrowthDocument(
      stored,
      documentSchema,
    );

    expect(result).not.toBe(stored);

    expect(result.metadata).not.toBe(
      stored.metadata,
    );

    expect(result.labels).not.toBe(
      stored.labels,
    );
  });
});

/* =========================================================
   Noncanonical persisted values
========================================================= */

describe("Noncanonical Growth stored documents", () => {
  it.each([
    " Software Engineering",
    "Software Engineering ",
    "  Software Engineering  ",
    "\tSoftware Engineering",
    "Software Engineering\n",
  ])("rejects noncanonical display names: %j", (name) => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          name,
        },
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);
  });

  it("rejects a noncanonical optional description", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          description: " Description ",
        },
        documentSchema,
      ),
    ).toThrow(
      "Stored Growth document contains noncanonical values.",
    );
  });

  it("rejects noncanonical nested object values", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          metadata: {
            source: " manual ",
            priority: 1,
          },
        },
        documentSchema,
      ),
    ).toThrow(
      "Stored Growth document contains noncanonical values.",
    );
  });

  it("rejects noncanonical array elements", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          labels: [" TypeScript ", "React"],
        },
        documentSchema,
      ),
    ).toThrow(
      "Stored Growth document contains noncanonical values.",
    );
  });

  it("rejects values changed by schema defaults", () => {
    const schema = z.strictObject({
      name: z.string(),
      active: z.boolean().default(true),
    });

    expect(() =>
      parseCanonicalGrowthDocument(
        { name: "Development" },
        schema,
      ),
    ).toThrow(
      "Stored Growth document contains noncanonical values.",
    );
  });

  it("rejects values changed by schema transformations", () => {
    const schema = z.strictObject({
      name: z.string().toLowerCase(),
    });

    expect(() =>
      parseCanonicalGrowthDocument(
        { name: "Development" },
        schema,
      ),
    ).toThrow(
      "Stored Growth document contains noncanonical values.",
    );
  });

  it("does not mutate rejected documents", () => {
    const stored = {
      ...createDocument(),
      name: " Software Engineering ",
    };

    const original = structuredClone(stored);

    expect(() =>
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);

    expect(stored).toEqual(original);
  });
});

/* =========================================================
   Malformed stored documents
========================================================= */

describe("Malformed Growth stored documents", () => {
  it.each([
    null,
    undefined,
    [],
    "invalid",
    123,
    true,
    {},
  ])("rejects malformed document roots: %j", (stored) => {
    expect(() =>
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);
  });

  it.each([
    { name: 123 },
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { active: "true" },
    { labels: "TypeScript" },
    { labels: [123] },
    { metadata: null },
    { description: null },
    { unexpected: true },
    { description: undefined },
  ])("rejects malformed stored fields: %j", (changes) => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          ...changes,
        },
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);
  });

  it("rejects missing required fields", () => {
    const stored: Partial<
      ReturnType<typeof createDocument>
    > = createDocument();

    delete stored.version;

    expect(() =>
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);
  });

  it("rejects unexpected nested fields", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          metadata: {
            source: "manual",
            priority: 1,
            unexpected: true,
          },
        },
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);
  });

  it("classifies schema failures as integrity errors", () => {
    try {
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          version: 0,
        },
        documentSchema,
      );

      throw new Error(
        "Expected canonical validation to fail.",
      );
    } catch (error) {
      expect(error).toBeInstanceOf(
        GrowthDomainError,
      );

      expect(error).toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    }
  });
});

/* =========================================================
   Write preparation compatibility
========================================================= */

describe("Canonical read and write preparation compatibility", () => {
  it("preserves existing write normalization behavior", () => {
    const prepared =
      prepareValidatedGrowthDocument(
        {
          ...createDocument(),
          name: " Software Engineering ",
        },
        documentSchema,
      );

    expect(prepared.name).toBe(
      "Software Engineering",
    );
  });

  it("accepts documents produced by write preparation", () => {
    const prepared =
      prepareValidatedGrowthDocument(
        {
          ...createDocument(),
          name: " Software Engineering ",
          description: " Development ",
        },
        documentSchema,
      );

    expect(
      parseCanonicalGrowthDocument(
        prepared,
        documentSchema,
      ),
    ).toEqual(prepared);
  });

  it("distinguishes read validation from write normalization", () => {
    const candidate = {
      ...createDocument(),
      name: " Software Engineering ",
    };

    expect(() =>
      prepareValidatedGrowthDocument(
        candidate,
        documentSchema,
      ),
    ).not.toThrow();

    expect(() =>
      parseCanonicalGrowthDocument(
        candidate,
        documentSchema,
      ),
    ).toThrow(GrowthDomainError);
  });
});

/* =========================================================
   Strict authoritative serialization
========================================================= */

describe("Strict authoritative Growth document serialization", () => {
  const nestedSchema = z.strictObject({
    metadata: z.strictObject({
      description: z.string().optional(),
    }),

    entries: z.array(
      z.strictObject({
        description: z.string().optional(),
      }),
    ),
  });

  it("rejects undefined nested optional properties", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          metadata: {
            description: undefined,
          },
          entries: [],
        },
        nestedSchema,
      ),
    ).toThrow(
      "Stored Growth document contains invalid persistence data.",
    );
  });

  it("rejects undefined optional properties inside arrays", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          metadata: {},
          entries: [
            {
              description: undefined,
            },
          ],
        },
        nestedSchema,
      ),
    ).toThrow(
      "Stored Growth document contains invalid persistence data.",
    );
  });

  it("accepts absent nested optional properties", () => {
    const stored = {
      metadata: {},
      entries: [{}],
    };

    expect(
      parseCanonicalGrowthDocument(
        stored,
        nestedSchema,
      ),
    ).toEqual(stored);
  });

  it("accepts explicit null when permitted by the schema", () => {
    const schema = z.strictObject({
      description: z.string().nullable(),
    });

    expect(
      parseCanonicalGrowthDocument(
        {
          description: null,
        },
        schema,
      ),
    ).toEqual({
      description: null,
    });
  });

  it("classifies undefined persisted properties as integrity errors", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          description: undefined,
        },
        documentSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("classifies unsupported persisted values as integrity errors", () => {
    expect(() =>
      parseCanonicalGrowthDocument(
        {
          ...createDocument(),
          version: Infinity,
        },
        documentSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("classifies circular persisted structures as integrity errors", () => {
    const stored: Record<string, unknown> = {
      ...createDocument(),
    };

    stored.circular = stored;

    expect(() =>
      parseCanonicalGrowthDocument(
        stored,
        documentSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("preserves write preparation compatibility with undefined fields", () => {
    const prepared =
      prepareValidatedGrowthDocument(
        {
          ...createDocument(),
          description: undefined,
        },
        documentSchema,
      );

    expect(
      Object.hasOwn(prepared, "description"),
    ).toBe(false);

    expect(
      parseCanonicalGrowthDocument(
        prepared,
        documentSchema,
      ),
    ).toEqual(prepared);
  });
});
