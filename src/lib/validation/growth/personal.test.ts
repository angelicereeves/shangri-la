import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "./personal";

/* =========================================================
   Deterministic timestamps
========================================================= */

const CREATED_AT = "2026-12-17T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-17T09:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";

const BEFORE_CREATION = "2026-12-17T07:59:59.999Z";
const AFTER_UPDATE = "2026-12-17T10:00:00.001Z";

const limits = GROWTH_VALIDATION_LIMITS;

/* =========================================================
   Document fixtures
========================================================= */

function createInterest(
  overrides: Partial<GrowthInterest> = {},
): GrowthInterest {
  return {
    id: "interest-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 1,

    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,

    title: "Learn Guitar",
    normalizedTitle: "learn guitar",

    favorite: false,
    tagIds: [],

    ...overrides,
  };
}

function createDevelopmentArea(
  overrides: Partial<GrowthDevelopmentArea> = {},
): GrowthDevelopmentArea {
  return {
    ...createInterest(),

    id: "development-area-1",

    title: "Communication",
    normalizedTitle: "communication",

    ...overrides,
  };
}

function omitField(
  document: object,
  field: string,
): Record<string, unknown> {
  const result: Record<string, unknown> = {
    ...document,
  };

  delete result[field];

  return result;
}

/* =========================================================
   Type compatibility
========================================================= */

describe("Growth personal document type compatibility", () => {
  it("matches the interest contract", () => {
    expectTypeOf<
      z.output<typeof growthInterestSchema>
    >().toExtend<GrowthInterest>();

    expectTypeOf<
      GrowthInterest & {
        schemaVersion: typeof GROWTH_SCHEMA_VERSION;
      }
    >().toExtend<
      z.output<typeof growthInterestSchema>
    >();
  });

  it("matches the development area contract", () => {
    expectTypeOf<
      z.output<typeof growthDevelopmentAreaSchema>
    >().toExtend<GrowthDevelopmentArea>();

    expectTypeOf<
      GrowthDevelopmentArea & {
        schemaVersion: typeof GROWTH_SCHEMA_VERSION;
      }
    >().toExtend<
      z.output<typeof growthDevelopmentAreaSchema>
    >();
  });
});

/* =========================================================
   Shared personal document contracts
========================================================= */

const entityCases = [
  {
    name: "interest",
    schema: growthInterestSchema,
    create: createInterest,
  },
  {
    name: "development area",
    schema: growthDevelopmentAreaSchema,
    create: createDevelopmentArea,
  },
] as const;

describe.each(entityCases)(
  "Growth $name document validation",
  ({ schema, create }) => {
    it("accepts a minimal document", () => {
      const document = create();

      expect(schema.parse(document)).toStrictEqual(document);
    });

    it("accepts a fully populated shared document", () => {
      const document = create({
        description: "Personal growth description.",
        motivation: "Develop a meaningful capability.",
        notes: "Review regularly.",

        favorite: true,

        organization: {
          kind: "category",
          id: "category-1",
        },

        tagIds: ["tag-1", "tag-2"],

        archivedAt: ARCHIVED_AT,
        version: 5,
      });

      expect(schema.parse(document)).toStrictEqual(document);
    });

    it.each([
      "id",
      "userId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "title",
      "normalizedTitle",
      "favorite",
      "tagIds",
    ])("requires %s", (field) => {
      expect(
        schema.safeParse(
          omitField(create(), field),
        ).success,
      ).toBe(false);
    });

    it.each([
      { unexpected: true },
      { status: "active" },
      { progress: 50 },
      { progressBasisPoints: 5000 },
      { deletedAt: UPDATED_AT },
      { operationId: "operation-1" },
    ])("rejects unsupported fields %j", (extra) => {
      expect(
        schema.safeParse({
          ...create(),
          ...extra,
        }).success,
      ).toBe(false);
    });

    it.each([
      { id: "" },
      { id: "invalid/id" },
      { userId: "" },
      { userId: " user-1" },
      { schemaVersion: GROWTH_SCHEMA_VERSION + 1 },
      { version: 0 },
      { version: -1 },
      { version: 1.5 },
      { version: limits.maximumVersion + 1 },
      { favorite: "true" },
      { favorite: null },
    ])("rejects invalid metadata %j", (extra) => {
      expect(
        schema.safeParse({
          ...create(),
          ...extra,
        }).success,
      ).toBe(false);
    });

    /* -----------------------------------------------------
       Title and normalization
    ----------------------------------------------------- */

    it("accepts a consistent normalized title", () => {
      expect(
        schema.safeParse({
          ...create(),
          title: "Personal Growth",
          normalizedTitle: "personal growth",
        }).success,
      ).toBe(true);
    });

    it.each([
      "",
      " ",
      "incorrect title",
      "NOT NORMALIZED",
    ])("rejects inconsistent normalized title %j", (value) => {
      expect(
        schema.safeParse({
          ...create(),
          normalizedTitle: value,
        }).success,
      ).toBe(false);
    });

    it.each(["", " ", "\t\n"])(
      "rejects an empty title %j",
      (title) => {
        expect(
          schema.safeParse({
            ...create(),
            title,
          }).success,
        ).toBe(false);
      },
    );

    it("accepts the maximum title length", () => {
      const title = "a".repeat(limits.titleLength);

      expect(
        schema.safeParse({
          ...create(),
          title,
          normalizedTitle: title,
        }).success,
      ).toBe(true);
    });

    it("rejects an oversized title", () => {
      const title = "a".repeat(limits.titleLength + 1);

      expect(
        schema.safeParse({
          ...create(),
          title,
          normalizedTitle: title,
        }).success,
      ).toBe(false);
    });

    /* -----------------------------------------------------
       Entity timestamps
    ----------------------------------------------------- */

    it("accepts equal creation and update timestamps", () => {
      expect(
        schema.safeParse({
          ...create(),
          updatedAt: CREATED_AT,
        }).success,
      ).toBe(true);
    });

    it("rejects updates preceding creation", () => {
      expect(
        schema.safeParse({
          ...create(),
          updatedAt: BEFORE_CREATION,
        }).success,
      ).toBe(false);
    });

    const noncanonicalTimestamps = [
      "2026-12-17T09:00:00.000+01:00",
      "2026-12-17T08:00:00Z",
      "2026-12-17T08:00:00.000",
      "2026-02-30T08:00:00.000Z",
      "0000-01-01T08:00:00.000Z",
      "invalid",
    ];

    describe.each([
      "createdAt",
      "updatedAt",
      "archivedAt",
    ])("%s canonical validation", (field) => {
      it.each(noncanonicalTimestamps)(
        "rejects %s",
        (timestamp) => {
          expect(
            schema.safeParse({
              ...create(),
              [field]: timestamp,
            }).success,
          ).toBe(false);
        },
      );
    });

    /* -----------------------------------------------------
       Archive metadata
    ----------------------------------------------------- */

    it.each([
      CREATED_AT,
      ARCHIVED_AT,
      UPDATED_AT,
    ])("accepts archive timestamp %s", (archivedAt) => {
      expect(
        schema.safeParse({
          ...create(),
          archivedAt,
        }).success,
      ).toBe(true);
    });

    it.each([
      BEFORE_CREATION,
      AFTER_UPDATE,
      null,
    ])("rejects invalid archive timestamp %j", (archivedAt) => {
      expect(
        schema.safeParse({
          ...create(),
          archivedAt,
        }).success,
      ).toBe(false);
    });

    /* -----------------------------------------------------
       Organization references
    ----------------------------------------------------- */

    it.each([
      "domain",
      "category",
      "subcategory",
    ] as const)(
      "accepts organization kind %s",
      (kind) => {
        const document = create({
          organization: {
            kind,
            id: "organization-1",
          },
        });

        expect(schema.parse(document)).toStrictEqual(document);
      },
    );

    it.each([
      null,
      {},
      { kind: "folder", id: "folder-1" },
      { kind: "tag", id: "tag-1" },
      { kind: "domain" },
      { kind: "domain", id: "" },
      { kind: "domain", id: "invalid/id" },
      {
        kind: "domain",
        id: "domain-1",
        userId: "another-user",
      },
    ])("rejects invalid organization %j", (organization) => {
      expect(
        schema.safeParse({
          ...create(),
          organization,
        }).success,
      ).toBe(false);
    });

    /* -----------------------------------------------------
       Tag associations
    ----------------------------------------------------- */

    it("accepts maximum tag capacity", () => {
      const tagIds = Array.from(
        { length: limits.tagCount },
        (_, index) => "tag-" + index,
      );

      expect(
        schema.safeParse({
          ...create(),
          tagIds,
        }).success,
      ).toBe(true);
    });

    it("rejects excessive tag capacity", () => {
      const tagIds = Array.from(
        { length: limits.tagCount + 1 },
        (_, index) => "tag-" + index,
      );

      expect(
        schema.safeParse({
          ...create(),
          tagIds,
        }).success,
      ).toBe(false);
    });

    it.each([
      { tagIds: ["tag-1", "tag-1"] },
      { tagIds: [""] },
      { tagIds: ["invalid/id"] },
      { tagIds: [null] },
      { tagIds: "tag-1" },
      { tagIds: null },
    ])("rejects invalid tag associations %j", (extra) => {
      expect(
        schema.safeParse({
          ...create(),
          ...extra,
        }).success,
      ).toBe(false);
    });

    /* -----------------------------------------------------
       Optional text fields
    ----------------------------------------------------- */

    const textFields = [
      ["description", limits.descriptionLength],
      ["motivation", limits.notesLength],
      ["notes", limits.notesLength],
    ] as const;

    describe.each(textFields)(
      "%s validation",
      (field, maximumLength) => {
        it("accepts maximum supported length", () => {
          expect(
            schema.safeParse({
              ...create(),
              [field]: "a".repeat(maximumLength),
            }).success,
          ).toBe(true);
        });

        it("rejects excessive length", () => {
          expect(
            schema.safeParse({
              ...create(),
              [field]: "a".repeat(maximumLength + 1),
            }).success,
          ).toBe(false);
        });

        it.each([null, 123, true, [], {}])(
          "rejects invalid value %j",
          (value) => {
            expect(
              schema.safeParse({
                ...create(),
                [field]: value,
              }).success,
            ).toBe(false);
          },
        );

        it("accepts an empty string", () => {
          expect(
            schema.safeParse({
              ...create(),
              [field]: "",
            }).success,
          ).toBe(true);
        });

        it("trims surrounding whitespace", () => {
          const result = schema.parse({
            ...create(),
            [field]: "  Example text  ",
          });

          expect(result[field]).toBe("Example text");
        });
      },
    );

    /* -----------------------------------------------------
       Input preservation
    ----------------------------------------------------- */

    it("does not mutate the supplied document", () => {
      const document = create({
        tagIds: ["tag-1"],
        organization: {
          kind: "domain",
          id: "domain-1",
        },
      });

      const original = structuredClone(document);

      Object.freeze(document.tagIds);
      Object.freeze(document.organization);
      Object.freeze(document);

      expect(schema.parse(document)).toStrictEqual(original);
      expect(document).toStrictEqual(original);
    });
  },
);

/* =========================================================
   Interest-specific restrictions
========================================================= */

describe("Growth interest-specific validation", () => {
  it.each([
    "Become more confident",
    "",
    null,
  ])("rejects desired outcome %j", (desiredOutcome) => {
    expect(
      growthInterestSchema.safeParse({
        ...createInterest(),
        desiredOutcome,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Development area-specific validation
========================================================= */

describe("Growth development area-specific validation", () => {
  it("accepts a fully populated development area", () => {
    const document = createDevelopmentArea({
      description: "Improve interpersonal communication.",
      motivation: "Build stronger relationships.",
      notes: "Review progress weekly.",
      desiredOutcome: "Communicate clearly and confidently.",
      favorite: true,
      archivedAt: ARCHIVED_AT,
      organization: {
        kind: "subcategory",
        id: "subcategory-1",
      },
      tagIds: ["tag-1", "tag-2"],
      version: 5,
    });

    expect(
      growthDevelopmentAreaSchema.parse(document),
    ).toStrictEqual(document);
  });

  it("accepts the maximum desired outcome length", () => {
    expect(
      growthDevelopmentAreaSchema.safeParse({
        ...createDevelopmentArea(),
        desiredOutcome: "a".repeat(limits.descriptionLength),
      }).success,
    ).toBe(true);
  });

  it("rejects an oversized desired outcome", () => {
    expect(
      growthDevelopmentAreaSchema.safeParse({
        ...createDevelopmentArea(),
        desiredOutcome: "a".repeat(
          limits.descriptionLength + 1,
        ),
      }).success,
    ).toBe(false);
  });

  it.each([null, 123, true, [], {}])(
    "rejects invalid desired outcome %j",
    (desiredOutcome) => {
      expect(
        growthDevelopmentAreaSchema.safeParse({
          ...createDevelopmentArea(),
          desiredOutcome,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts an empty desired outcome", () => {
    expect(
      growthDevelopmentAreaSchema.safeParse({
        ...createDevelopmentArea(),
        desiredOutcome: "",
      }).success,
    ).toBe(true);
  });

  it("trims desired outcome whitespace", () => {
    const result = growthDevelopmentAreaSchema.parse({
      ...createDevelopmentArea(),
      desiredOutcome: "  Communicate confidently  ",
    });

    expect(result.desiredOutcome).toBe(
      "Communicate confidently",
    );
  });

  it("preserves shared refinements after schema extension", () => {
    expect(
      growthDevelopmentAreaSchema.safeParse({
        ...createDevelopmentArea(),
        desiredOutcome: "Improve communication",
        normalizedTitle: "incorrect",
        archivedAt: AFTER_UPDATE,
      }).success,
    ).toBe(false);
  });
});
