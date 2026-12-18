import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  GROWTH_PATH_LIMITS,
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "./paths";

/* =========================================================
   Deterministic timestamps
========================================================= */

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const STARTED_AT = "2026-12-16T09:00:00.000Z";
const COMPLETED_AT = "2026-12-16T10:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";

const BEFORE_CREATION = "2026-12-16T07:59:59.999Z";
const AFTER_UPDATE = "2026-12-16T12:00:00.001Z";

/* =========================================================
   Reusable document fixtures
========================================================= */

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: "path-1",

    userId: "user-1",

    schemaVersion: 1,

    version: 1,

    createdAt: CREATED_AT,

    updatedAt: UPDATED_AT,

    title: "Learn TypeScript",

    normalizedTitle: "learn typescript",

    favorite: false,

    tagIds: [],

    skillIds: [],

    status: "planned",

    ...GROWTH_INITIAL_PATH_PROGRESS,

    eventSequence: 1,

    ...overrides,
  };
}

function createStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    id: "step-1",

    userId: "user-1",

    schemaVersion: 1,

    version: 1,

    createdAt: CREATED_AT,

    updatedAt: UPDATED_AT,

    pathId: "path-1",

    title: "Study TypeScript fundamentals",

    order: 0,

    status: "not-started",

    dependencyIds: [],

    skillIds: [],

    learningItemIds: [],

    practiceSessionIds: [],

    ...overrides,
  };
}

function createActivePath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return createPath({
    status: "active",

    startedAt: STARTED_AT,

    totalSteps: 3,

    completedSteps: 1,

    progressBasisPoints: 3333,

    ...overrides,
  });
}

function createCompletedPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return createActivePath({
    status: "completed",

    completedAt: COMPLETED_AT,

    totalSteps: 3,

    completedSteps: 3,

    progressBasisPoints: 10000,

    ...overrides,
  });
}

function createCompletedStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return createStep({
    status: "completed",

    completedAt: COMPLETED_AT,

    ...overrides,
  });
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
   Valid development path documents
========================================================= */

describe("Growth path valid documents", () => {
  it("accepts a minimal planned path", () => {
    const path = createPath();

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts a fully populated completed path", () => {
    const path = createCompletedPath({
      description: "Develop practical TypeScript skills.",

      notes: "Complete each prerequisite in order.",

      favorite: true,

      organization: {
        kind: "category",
        id: "category-1",
      },

      tagIds: ["tag-1", "tag-2"],

      skillIds: ["skill-1", "skill-2"],

      targetCompletionDate: "2027-01-31",

      archivedAt: ARCHIVED_AT,

      version: 12,

      eventSequence: 10,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts an active path", () => {
    const path = createActivePath();

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts a completed path", () => {
    const path = createCompletedPath();

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it.each([
    "domain",
    "category",
    "subcategory",
  ] as const)(
    "accepts a %s organization reference",
    (kind) => {
      const path = createPath({
        organization: {
          kind,
          id: "organization-1",
        },
      });

      expect(growthPathSchema.parse(path))
        .toEqual(path);
    },
  );

  it("accepts maximum supported step capacity", () => {
    const path = createPath({
      totalSteps: GROWTH_PATH_LIMITS.maximumSteps,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("preserves input without mutation", () => {
    const path = Object.freeze(createPath({
      skillIds: ["skill-1"],
      tagIds: ["tag-1"],
    }));

    Object.freeze(path.skillIds);
    Object.freeze(path.tagIds);

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("returns a compatible GrowthPath type", () => {
    const parsed = growthPathSchema.parse(
      createPath(),
    );

    expectTypeOf(parsed)
      .toMatchTypeOf<GrowthPath>();

    expectTypeOf(parsed.schemaVersion)
      .toEqualTypeOf<1>();

    expectTypeOf<GrowthPath["schemaVersion"]>()
      .toEqualTypeOf<number>();
  });
});

/* =========================================================
   Valid development path step documents
========================================================= */

describe("Growth path step valid documents", () => {
  it("accepts a minimal unstarted step", () => {
    const step = createStep();

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("accepts an in-progress step", () => {
    const step = createStep({
      status: "in-progress",
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("accepts a completed step", () => {
    const step = createCompletedStep();

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("accepts a fully populated archived step", () => {
    const step = createCompletedStep({
      description: "Build a practical TypeScript project.",

      notes: "Review the implementation afterward.",

      order: 15,

      dependencyIds: ["step-2", "step-3"],

      skillIds: ["skill-1"],

      learningItemIds: ["learning-1"],

      practiceSessionIds: ["practice-1"],

      targetCompletionDate: "2027-01-31",

      archivedAt: ARCHIVED_AT,

      version: 8,
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("accepts the maximum safe order", () => {
    const step = createStep({
      order: Number.MAX_SAFE_INTEGER,
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("preserves input without mutation", () => {
    const step = Object.freeze(createStep({
      dependencyIds: ["step-2"],
      skillIds: ["skill-1"],
      learningItemIds: ["learning-1"],
      practiceSessionIds: ["practice-1"],
    }));

    Object.freeze(step.dependencyIds);
    Object.freeze(step.skillIds);
    Object.freeze(step.learningItemIds);
    Object.freeze(step.practiceSessionIds);

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("returns a compatible GrowthPathStep type", () => {
    const parsed = growthPathStepSchema.parse(
      createStep(),
    );

    expectTypeOf(parsed)
      .toMatchTypeOf<GrowthPathStep>();

    expectTypeOf(parsed.schemaVersion)
      .toEqualTypeOf<1>();

    expectTypeOf<GrowthPathStep["schemaVersion"]>()
      .toEqualTypeOf<number>();
  });
});

/* =========================================================
   Required path document fields
========================================================= */

describe("Growth path required fields", () => {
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
    "skillIds",
    "status",
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
    "eventSequence",
  ])("rejects missing field %s", (field) => {
    expect(
      growthPathSchema.safeParse(
        omitField(createPath(), field),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Required step document fields
========================================================= */

describe("Growth path step required fields", () => {
  it.each([
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "pathId",
    "title",
    "order",
    "status",
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ])("rejects missing field %s", (field) => {
    expect(
      growthPathStepSchema.safeParse(
        omitField(createStep(), field),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Strict document boundaries
========================================================= */

describe("Growth path strict document boundaries", () => {
  it.each([
    "unexpectedField",
    "pathId",
    "order",
    "dependencyIds",
    "learningItemIds",
    "practiceSessionIds",
    "projectionVersion",
    "progressPercent",
  ])("rejects unsupported path field %s", (field) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        [field]: true,
      }).success,
    ).toBe(false);
  });

  it.each([
    "unexpectedField",
    "normalizedTitle",
    "favorite",
    "organization",
    "tagIds",
    "startedAt",
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
    "eventSequence",
  ])("rejects unsupported step field %s", (field) => {
    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        [field]: true,
      }).success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    "",
    "path",
    0,
    1,
    true,
    false,
  ])("rejects non-document input %j", (value) => {
    expect(
      growthPathSchema.safeParse(value).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("rejects a step document as a path", () => {
    expect(
      growthPathSchema.safeParse(
        createStep(),
      ).success,
    ).toBe(false);
  });

  it("rejects a path document as a step", () => {
    expect(
      growthPathStepSchema.safeParse(
        createPath(),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Basic chronological boundaries
========================================================= */

describe("Growth path document chronological boundaries", () => {
  it.each([
    BEFORE_CREATION,
    AFTER_UPDATE,
  ])("rejects invalid archive timestamp %s", (value) => {
    expect(
      growthPathSchema.safeParse(
        createPath({ archivedAt: value }),
      ).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ archivedAt: value }),
      ).success,
    ).toBe(false);
  });

  it("rejects update timestamps preceding creation", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({ updatedAt: BEFORE_CREATION }),
      ).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ updatedAt: BEFORE_CREATION }),
      ).success,
    ).toBe(false);
  });

  it("accepts equal creation and update timestamps", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({ updatedAt: CREATED_AT }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ updatedAt: CREATED_AT }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Shared entity metadata validation
========================================================= */

describe("Growth path entity metadata", () => {
  const invalidIdentifiers = [
    "",
    " ",
    "/",
    "parent/child",
    ".",
    "..",
    "x".repeat(151),
    null,
    undefined,
    123,
    true,
    [],
    {},
  ];

  describe.each([
    "id",
    "userId",
  ])("identifier field %s", (field) => {
    it.each(invalidIdentifiers)(
      "rejects invalid identifier %j",
      (value) => {
        expect(
          growthPathSchema.safeParse({
            ...createPath(),
            [field]: value,
          }).success,
        ).toBe(false);

        expect(
          growthPathStepSchema.safeParse({
            ...createStep(),
            [field]: value,
          }).success,
        ).toBe(false);
      },
    );
  });

  it.each(invalidIdentifiers)(
    "rejects invalid step parent identifier %j",
    (value) => {
      expect(
        growthPathStepSchema.safeParse({
          ...createStep(),
          pathId: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    -1,
    2,
    1.5,
    "1",
    null,
    undefined,
    NaN,
    Infinity,
  ])("rejects unsupported schema version %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        schemaVersion: value,
      }).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        schemaVersion: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid entity version %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        version: value,
      }).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        version: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid entity version %s", (version) => {
    expect(
      growthPathSchema.safeParse(
        createPath({ version }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ version }),
      ).success,
    ).toBe(true);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
    NaN,
    Infinity,
  ])("rejects invalid event sequence %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        eventSequence: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid event sequence %s", (eventSequence) => {
    expect(
      growthPathSchema.safeParse(
        createPath({ eventSequence }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Title validation
========================================================= */

describe("Growth path document titles", () => {
  it.each([
    "",
    " ",
    "\t",
    "\n",
    "x".repeat(201),
    null,
    undefined,
    123,
    true,
    [],
    {},
  ])("rejects invalid title %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        title: value,
        normalizedTitle:
          typeof value === "string"
            ? value
            : "learn typescript",
      }).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        title: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    "x",
    "x".repeat(200),
  ])("accepts title length %s", (title) => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          title,
          normalizedTitle: title,
        }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ title }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "Learn TypeScript",
    "learn javascript",
    "learn typescript fundamentals",
    "",
    " ",
    null,
    undefined,
    123,
  ])("rejects inconsistent normalized title %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        normalizedTitle: value,
      }).success,
    ).toBe(false);
  });

  it("accepts matching normalized title", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          title: "Learn Advanced TypeScript",
          normalizedTitle:
            "learn advanced typescript",
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Description and notes validation
========================================================= */

describe("Growth path optional text fields", () => {
  const textFields = [
    {
      field: "description",
      maximum: 5000,
    },
    {
      field: "notes",
      maximum: 10000,
    },
  ] as const;

  describe.each(textFields)(
    "$field validation",
    ({ field, maximum }) => {
      it("accepts an omitted field", () => {
        expect(
          growthPathSchema.safeParse(
            createPath(),
          ).success,
        ).toBe(true);

        expect(
          growthPathStepSchema.safeParse(
            createStep(),
          ).success,
        ).toBe(true);
      });

      it("accepts maximum supported length", () => {
        const value = "x".repeat(maximum);

        expect(
          growthPathSchema.safeParse({
            ...createPath(),
            [field]: value,
          }).success,
        ).toBe(true);

        expect(
          growthPathStepSchema.safeParse({
            ...createStep(),
            [field]: value,
          }).success,
        ).toBe(true);
      });

      it("rejects text exceeding maximum length", () => {
        const value = "x".repeat(maximum + 1);

        expect(
          growthPathSchema.safeParse({
            ...createPath(),
            [field]: value,
          }).success,
        ).toBe(false);

        expect(
          growthPathStepSchema.safeParse({
            ...createStep(),
            [field]: value,
          }).success,
        ).toBe(false);
      });

      it.each([
        null,
        123,
        true,
        [],
        {},
      ])("rejects non-string value %j", (value) => {
        expect(
          growthPathSchema.safeParse({
            ...createPath(),
            [field]: value,
          }).success,
        ).toBe(false);

        expect(
          growthPathStepSchema.safeParse({
            ...createStep(),
            [field]: value,
          }).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Favorite validation
========================================================= */

describe("Growth path favorite field", () => {
  it.each([
    true,
    false,
  ])("accepts boolean favorite %s", (favorite) => {
    expect(
      growthPathSchema.safeParse(
        createPath({ favorite }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "true",
    "false",
    0,
    1,
    null,
    undefined,
    [],
    {},
  ])("rejects non-boolean favorite %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        favorite: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Step ordering validation
========================================================= */

describe("Growth path step ordering", () => {
  it.each([
    0,
    1,
    10,
    1000,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid order %s", (order) => {
    expect(
      growthPathStepSchema.safeParse(
        createStep({ order }),
      ).success,
    ).toBe(true);
  });

  it.each([
    -1,
    -100,
    0.5,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    "0",
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    true,
  ])("rejects invalid order %j", (value) => {
    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        order: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Organization reference validation
========================================================= */

describe("Growth path organization references", () => {
  it.each([
    null,
    "",
    "domain-1",
    123,
    true,
    [],
    {},
    { kind: "domain" },
    { id: "domain-1" },
    {
      kind: "unknown",
      id: "domain-1",
    },
    {
      kind: "tag",
      id: "tag-1",
    },
    {
      kind: "domain",
      id: "",
    },
    {
      kind: "category",
      id: "parent/child",
    },
    {
      kind: "subcategory",
      id: null,
    },
    {
      kind: "domain",
      id: "domain-1",
      unexpectedField: true,
    },
  ])("rejects malformed reference %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        organization: value,
      }).success,
    ).toBe(false);
  });

  it("accepts an omitted organization reference", () => {
    expect(
      growthPathSchema.safeParse(
        createPath(),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Path lifecycle status validation
========================================================= */

describe("Growth path lifecycle statuses", () => {
  const validPaths = [
    {
      name: "empty planned path",
      document: createPath(),
    },
    {
      name: "planned path with unstarted steps",
      document: createPath({
        totalSteps: 10,
      }),
    },
    {
      name: "empty active path",
      document: createPath({
        status: "active",
        startedAt: STARTED_AT,
      }),
    },
    {
      name: "active path with partial progress",
      document: createActivePath(),
    },
    {
      name: "active path with complete progress",
      document: createActivePath({
        completedSteps: 3,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "empty paused path",
      document: createPath({
        status: "paused",
        startedAt: STARTED_AT,
      }),
    },
    {
      name: "paused path with partial progress",
      document: createActivePath({
        status: "paused",
      }),
    },
    {
      name: "paused path with complete progress",
      document: createActivePath({
        status: "paused",
        completedSteps: 3,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "completed path",
      document: createCompletedPath(),
    },
    {
      name: "abandoned path that never started",
      document: createPath({
        status: "abandoned",
        totalSteps: 5,
      }),
    },
    {
      name: "abandoned path with a start timestamp",
      document: createPath({
        status: "abandoned",
        startedAt: STARTED_AT,
      }),
    },
    {
      name: "abandoned path with partial progress",
      document: createActivePath({
        status: "abandoned",
      }),
    },
    {
      name: "abandoned path with complete progress",
      document: createActivePath({
        status: "abandoned",
        completedSteps: 3,
        progressBasisPoints: 10000,
      }),
    },
  ];

  it.each(validPaths)(
    "accepts $name",
    ({ document }) => {
      expect(growthPathSchema.parse(document))
        .toEqual(document);
    },
  );

  it.each(validPaths)(
    "accepts archived $name",
    ({ document }) => {
      const archived = {
        ...document,
        archivedAt: ARCHIVED_AT,
      };

      expect(growthPathSchema.parse(archived))
        .toEqual(archived);
    },
  );

  it.each([
    "",
    "unknown",
    "not-started",
    "in-progress",
    "archived",
    "deleted",
    "complete",
    "ACTIVE",
    "active ",
    null,
    undefined,
    0,
    true,
    [],
    {},
  ])("rejects unsupported status %j", (status) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        status,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Planned path lifecycle invariants
========================================================= */

describe("Growth planned path integrity", () => {
  it("rejects a start timestamp", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          startedAt: STARTED_AT,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects a completion timestamp", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          completedAt: COMPLETED_AT,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects mathematically valid partial progress", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          totalSteps: 3,
          completedSteps: 1,
          progressBasisPoints: 3333,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects mathematically valid complete progress", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          totalSteps: 3,
          completedSteps: 3,
          progressBasisPoints: 10000,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects progress even with a start timestamp", () => {
    expect(
      growthPathSchema.safeParse(
        createActivePath({
          status: "planned",
        }),
      ).success,
    ).toBe(false);
  });

  it("does not bypass lifecycle rules when archived", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          startedAt: STARTED_AT,
          archivedAt: ARCHIVED_AT,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Required path start timestamps
========================================================= */

describe("Growth path start requirements", () => {
  it.each([
    "active",
    "paused",
  ] as const)(
    "rejects an empty %s path without a start timestamp",
    (status) => {
      expect(
        growthPathSchema.safeParse(
          createPath({ status }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "active",
    "paused",
    "abandoned",
  ] as const)(
    "rejects progress without a start timestamp for %s",
    (status) => {
      expect(
        growthPathSchema.safeParse(
          omitField(
            createActivePath({ status }),
            "startedAt",
          ),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects a completed path without a start timestamp", () => {
    expect(
      growthPathSchema.safeParse(
        omitField(
          createCompletedPath(),
          "startedAt",
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects archived active paths without a start timestamp", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          status: "active",
          archivedAt: ARCHIVED_AT,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Explicit path completion requirements
========================================================= */

describe("Growth path completion integrity", () => {
  it("rejects completion without any steps", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          totalSteps: 0,
          completedSteps: 0,
          progressBasisPoints: 0,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects completion with incomplete steps", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          totalSteps: 3,
          completedSteps: 2,
          progressBasisPoints: 6666,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects completion without a completion timestamp", () => {
    expect(
      growthPathSchema.safeParse(
        omitField(
          createCompletedPath(),
          "completedAt",
        ),
      ).success,
    ).toBe(false);
  });

  it.each([
    "planned",
    "active",
    "paused",
    "abandoned",
  ] as const)(
    "rejects a completion timestamp for %s status",
    (status) => {
      const path =
        status === "planned"
          ? createPath({ status })
          : createActivePath({ status });

      expect(
        growthPathSchema.safeParse({
          ...path,
          completedAt: COMPLETED_AT,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts completion with exactly one completed step", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          totalSteps: 1,
          completedSteps: 1,
          progressBasisPoints: 10000,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts completion at maximum step capacity", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          totalSteps: 200,
          completedSteps: 200,
          progressBasisPoints: 10000,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects archived completion with incomplete steps", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          totalSteps: 3,
          completedSteps: 2,
          progressBasisPoints: 6666,
          archivedAt: ARCHIVED_AT,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Exact progress projection integrity
========================================================= */

describe("Growth path progress projection integrity", () => {
  it.each([
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 10000],
    [1, 2, 5000],
    [1, 3, 3333],
    [2, 3, 6666],
    [1, 7, 1428],
    [6, 7, 8571],
    [1, 200, 50],
    [199, 200, 9950],
    [200, 200, 10000],
  ])(
    "accepts %i of %i steps with %i basis points",
    (completedSteps, totalSteps, progressBasisPoints) => {
      expect(
        growthPathSchema.safeParse(
          createActivePath({
            totalSteps,
            completedSteps,
            progressBasisPoints,
          }),
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    [0, 0, 10000],
    [0, 1, 1],
    [1, 1, 9999],
    [1, 2, 4999],
    [1, 2, 5001],
    [1, 3, 3334],
    [2, 3, 6667],
    [1, 7, 1429],
    [6, 7, 8572],
    [199, 200, 10000],
    [200, 200, 9999],
    [1, 0, 0],
    [2, 1, 10000],
    [0, 201, 0],
    [201, 201, 10000],
    [-1, 1, 0],
    [0, -1, 0],
    [0.5, 1, 5000],
    [1, 1.5, 6666],
  ])(
    "rejects %i of %i steps with %i basis points",
    (completedSteps, totalSteps, progressBasisPoints) => {
      expect(
        growthPathSchema.safeParse(
          createActivePath({
            totalSteps,
            completedSteps,
            progressBasisPoints,
          }),
        ).success,
      ).toBe(false);
    },
  );

  describe.each([
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
  ])("malformed projection field %s", (field) => {
    it.each([
      null,
      undefined,
      "",
      "1",
      true,
      [],
      {},
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ])("rejects malformed value %j", (value) => {
      expect(
        growthPathSchema.safeParse({
          ...createActivePath(),
          [field]: value,
        }).success,
      ).toBe(false);
    });
  });
});

/* =========================================================
   Step lifecycle integrity
========================================================= */

describe("Growth path step lifecycle integrity", () => {
  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "accepts valid %s step",
    (status) => {
      const step =
        status === "completed"
          ? createCompletedStep()
          : createStep({ status });

      expect(growthPathStepSchema.parse(step))
        .toEqual(step);
    },
  );

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "accepts archived %s step",
    (status) => {
      const step =
        status === "completed"
          ? createCompletedStep({
              archivedAt: ARCHIVED_AT,
            })
          : createStep({
              status,
              archivedAt: ARCHIVED_AT,
            });

      expect(growthPathStepSchema.parse(step))
        .toEqual(step);
    },
  );

  it.each([
    "",
    "unknown",
    "planned",
    "active",
    "paused",
    "abandoned",
    "archived",
    "deleted",
    "COMPLETED",
    "completed ",
    null,
    undefined,
    0,
    true,
    [],
    {},
  ])("rejects unsupported step status %j", (status) => {
    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        status,
      }).success,
    ).toBe(false);
  });

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "rejects completion timestamp for %s step",
    (status) => {
      expect(
        growthPathStepSchema.safeParse(
          createStep({
            status,
            completedAt: COMPLETED_AT,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects a completed step without completion timestamp", () => {
    expect(
      growthPathStepSchema.safeParse(
        omitField(
          createCompletedStep(),
          "completedAt",
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects archived completed step without completion timestamp", () => {
    expect(
      growthPathStepSchema.safeParse(
        omitField(
          createCompletedStep({
            archivedAt: ARCHIVED_AT,
          }),
          "completedAt",
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects archived incomplete step with completion timestamp", () => {
    expect(
      growthPathStepSchema.safeParse(
        createStep({
          status: "in-progress",
          archivedAt: ARCHIVED_AT,
          completedAt: COMPLETED_AT,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Canonical timestamp fixtures
========================================================= */

const invalidPathTimestamps = [
  "",
  " ",
  "2026-12-16",
  "2026-12-16T08:00:00Z",
  "2026-12-16T08:00:00.0Z",
  "2026-12-16T08:00:00.00Z",
  "2026-12-16T08:00:00.0000Z",
  "2026-12-16T08:00:00.000",
  "2026-12-16T09:00:00.000+01:00",
  "2026-12-16T08:00:00.000+00:00",
  "2026-12-16T08:00:00.000z",
  "2026-12-16 08:00:00.000Z",
  "2026-12-16T08:00:00.000Z ",
  "2026-02-29T08:00:00.000Z",
  "2026-02-30T08:00:00.000Z",
  "2026-04-31T08:00:00.000Z",
  "2026-13-01T08:00:00.000Z",
  "2026-00-01T08:00:00.000Z",
  "2026-12-00T08:00:00.000Z",
  "2026-12-16T24:00:00.000Z",
  "2026-12-16T08:60:00.000Z",
  "2026-12-16T08:00:60.000Z",
  "0000-01-01T00:00:00.000Z",
  "not-a-timestamp",
  null,
  123,
  true,
  [],
  {},
  new Date(CREATED_AT),
];

/* =========================================================
   Canonical path timestamps
========================================================= */

describe("Growth path canonical timestamps", () => {
  describe.each([
    "createdAt",
    "updatedAt",
    "startedAt",
    "completedAt",
    "archivedAt",
  ])("timestamp field %s", (field) => {
    it.each(invalidPathTimestamps)(
      "rejects noncanonical timestamp %j",
      (value) => {
        expect(
          growthPathSchema.safeParse({
            ...createCompletedPath({
              archivedAt: ARCHIVED_AT,
            }),
            [field]: value,
          }).success,
        ).toBe(false);
      },
    );
  });

  it.each([
    "createdAt",
    "updatedAt",
  ])("rejects undefined required timestamp %s", (field) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        [field]: undefined,
      }).success,
    ).toBe(false);
  });

  it("accepts a canonical leap-day timestamp", () => {
    const timestamp =
      "2028-02-29T08:00:00.000Z";

    const path = createPath({
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts timestamps spanning calendar years", () => {
    const path = createCompletedPath({
      createdAt: "2025-12-31T23:59:59.999Z",
      startedAt: "2026-01-01T00:00:00.000Z",
      completedAt: "2026-12-31T23:59:59.999Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });
});

/* =========================================================
   Canonical step timestamps
========================================================= */

describe("Growth path step canonical timestamps", () => {
  describe.each([
    "createdAt",
    "updatedAt",
    "completedAt",
    "archivedAt",
  ])("timestamp field %s", (field) => {
    it.each(invalidPathTimestamps)(
      "rejects noncanonical timestamp %j",
      (value) => {
        expect(
          growthPathStepSchema.safeParse({
            ...createCompletedStep({
              archivedAt: ARCHIVED_AT,
            }),
            [field]: value,
          }).success,
        ).toBe(false);
      },
    );
  });

  it.each([
    "createdAt",
    "updatedAt",
  ])("rejects undefined required timestamp %s", (field) => {
    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        [field]: undefined,
      }).success,
    ).toBe(false);
  });

  it("accepts a canonical leap-day timestamp", () => {
    const timestamp =
      "2028-02-29T08:00:00.000Z";

    const step = createCompletedStep({
      createdAt: timestamp,
      completedAt: timestamp,
      updatedAt: timestamp,
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });
});

/* =========================================================
   Path start chronology
========================================================= */

describe("Growth path start chronology", () => {
  describe.each([
    "active",
    "paused",
    "abandoned",
  ] as const)("%s path", (status) => {
    it.each([
      BEFORE_CREATION,
      AFTER_UPDATE,
    ])("rejects out-of-range start %s", (startedAt) => {
      expect(
        growthPathSchema.safeParse(
          createActivePath({
            status,
            startedAt,
          }),
        ).success,
      ).toBe(false);
    });

    it.each([
      CREATED_AT,
      STARTED_AT,
      UPDATED_AT,
    ])("accepts in-range start %s", (startedAt) => {
      expect(
        growthPathSchema.safeParse(
          createActivePath({
            status,
            startedAt,
          }),
        ).success,
      ).toBe(true);
    });
  });

  it("rejects a start one millisecond before creation", () => {
    expect(
      growthPathSchema.safeParse(
        createActivePath({
          startedAt: BEFORE_CREATION,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects a start one millisecond after update", () => {
    expect(
      growthPathSchema.safeParse(
        createActivePath({
          startedAt: AFTER_UPDATE,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Path completion chronology
========================================================= */

describe("Growth path completion chronology", () => {
  it.each([
    BEFORE_CREATION,
    CREATED_AT,
    "2026-12-16T08:59:59.999Z",
    AFTER_UPDATE,
  ])("rejects invalid completion timestamp %s", (completedAt) => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({ completedAt }),
      ).success,
    ).toBe(false);
  });

  it.each([
    STARTED_AT,
    COMPLETED_AT,
    UPDATED_AT,
  ])("accepts valid completion timestamp %s", (completedAt) => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({ completedAt }),
      ).success,
    ).toBe(true);
  });

  it("accepts creation, start and completion at the same instant", () => {
    const path = createCompletedPath({
      createdAt: CREATED_AT,
      startedAt: CREATED_AT,
      completedAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("rejects completion preceding start when both timestamps are canonical", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          startedAt: COMPLETED_AT,
          completedAt: STARTED_AT,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects completion after update when archived", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          completedAt: AFTER_UPDATE,
          archivedAt: ARCHIVED_AT,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Step completion chronology
========================================================= */

describe("Growth path step completion chronology", () => {
  it.each([
    BEFORE_CREATION,
    AFTER_UPDATE,
  ])("rejects out-of-range completion %s", (completedAt) => {
    expect(
      growthPathStepSchema.safeParse(
        createCompletedStep({ completedAt }),
      ).success,
    ).toBe(false);
  });

  it.each([
    CREATED_AT,
    STARTED_AT,
    COMPLETED_AT,
    UPDATED_AT,
  ])("accepts in-range completion %s", (completedAt) => {
    expect(
      growthPathStepSchema.safeParse(
        createCompletedStep({ completedAt }),
      ).success,
    ).toBe(true);
  });

  it("accepts immediate completion", () => {
    const step = createCompletedStep({
      createdAt: CREATED_AT,
      completedAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("rejects invalid completion chronology when archived", () => {
    expect(
      growthPathStepSchema.safeParse(
        createCompletedStep({
          completedAt: BEFORE_CREATION,
          archivedAt: ARCHIVED_AT,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Archive timestamp boundaries
========================================================= */

describe("Growth path archive chronology", () => {
  it.each([
    CREATED_AT,
    STARTED_AT,
    COMPLETED_AT,
    ARCHIVED_AT,
    UPDATED_AT,
  ])("accepts in-range archive timestamp %s", (archivedAt) => {
    expect(
      growthPathSchema.safeParse(
        createPath({ archivedAt }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ archivedAt }),
      ).success,
    ).toBe(true);
  });

  it("accepts immediate archival", () => {
    expect(
      growthPathSchema.safeParse(
        createPath({
          updatedAt: CREATED_AT,
          archivedAt: CREATED_AT,
        }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep({
          updatedAt: CREATED_AT,
          archivedAt: CREATED_AT,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts archival at completion", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          archivedAt: COMPLETED_AT,
        }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createCompletedStep({
          archivedAt: COMPLETED_AT,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts archival at the last update", () => {
    expect(
      growthPathSchema.safeParse(
        createCompletedPath({
          archivedAt: UPDATED_AT,
        }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createCompletedStep({
          archivedAt: UPDATED_AT,
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Target completion date validation
========================================================= */

describe("Growth path target completion dates", () => {
  it.each([
    "2026-01-01",
    "2026-02-28",
    "2026-12-16",
    "2026-12-31",
    "2027-01-01",
    "2028-02-29",
    "2000-02-29",
    "2100-02-28",
  ])("accepts valid calendar date %s", (targetCompletionDate) => {
    expect(
      growthPathSchema.safeParse(
        createPath({ targetCompletionDate }),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep({ targetCompletionDate }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "",
    " ",
    "2026",
    "2026-12",
    "2026-1-01",
    "2026-01-1",
    "16-12-2026",
    "2026/12/16",
    "2026-12-16 ",
    "2026-00-01",
    "2026-13-01",
    "2026-01-00",
    "2026-01-32",
    "2026-02-29",
    "2026-02-30",
    "2026-04-31",
    "1900-02-29",
    "2100-02-29",
    "2026-12-16T08:00:00.000Z",
    null,
    20261216,
    true,
    [],
    {},
    new Date(CREATED_AT),
  ])("rejects invalid calendar date %j", (value) => {
    expect(
      growthPathSchema.safeParse({
        ...createPath(),
        targetCompletionDate: value,
      }).success,
    ).toBe(false);

    expect(
      growthPathStepSchema.safeParse({
        ...createStep(),
        targetCompletionDate: value,
      }).success,
    ).toBe(false);
  });

  it("accepts an omitted target date", () => {
    expect(
      growthPathSchema.safeParse(
        createPath(),
      ).success,
    ).toBe(true);

    expect(
      growthPathStepSchema.safeParse(
        createStep(),
      ).success,
    ).toBe(true);
  });

  it("preserves overdue target dates", () => {
    const targetCompletionDate = "2026-12-01";

    const path = createActivePath({
      targetCompletionDate,
    });

    const step = createStep({
      targetCompletionDate,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("preserves target dates after actual completion", () => {
    const targetCompletionDate = "2027-01-31";

    const path = createCompletedPath({
      targetCompletionDate,
    });

    const step = createCompletedStep({
      targetCompletionDate,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });
});

/* =========================================================
   Association fixtures
========================================================= */

function createAssociationIds(
  count: number,
  prefix = "reference",
): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}-${index + 1}`,
  );
}

const invalidAssociationValues = [
  null,
  undefined,
  "",
  "reference-1",
  123,
  true,
  {},
  { id: "reference-1" },
];

const invalidAssociationIdentifiers = [
  "",
  " ",
  "/",
  "parent/child",
  ".",
  "..",
  "x".repeat(151),
  null,
  undefined,
  123,
  true,
  [],
  {},
];

/* =========================================================
   Path association validation
========================================================= */

describe("Growth path association validation", () => {
  const associationFields = [
    {
      field: "skillIds",
      maximum: 50,
    },
    {
      field: "tagIds",
      maximum: 20,
    },
  ] as const;

  describe.each(associationFields)(
    "$field validation",
    ({ field, maximum }) => {
      it.each([
        0,
        1,
        2,
        10,
      ])("accepts %i unique references", (count) => {
        const document = {
          ...createPath(),
          [field]: createAssociationIds(count),
        };

        expect(growthPathSchema.parse(document))
          .toEqual(document);
      });

      it("accepts maximum association capacity", () => {
        const document = {
          ...createPath(),
          [field]: createAssociationIds(maximum),
        };

        expect(growthPathSchema.parse(document))
          .toEqual(document);
      });

      it("rejects association capacity overflow", () => {
        expect(
          growthPathSchema.safeParse({
            ...createPath(),
            [field]: createAssociationIds(
              maximum + 1,
            ),
          }).success,
        ).toBe(false);
      });

      it.each([
        ["reference-1", "reference-1"],
        [
          "reference-1",
          "reference-2",
          "reference-1",
        ],
        [
          "reference-1",
          "reference-2",
          "reference-2",
        ],
      ].map((ids) => ({ ids })))(
        "rejects duplicate references $ids",
        ({ ids }) => {
          expect(
            growthPathSchema.safeParse({
              ...createPath(),
              [field]: ids,
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidAssociationValues)(
        "rejects non-array association value %j",
        (value) => {
          expect(
            growthPathSchema.safeParse({
              ...createPath(),
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidAssociationIdentifiers)(
        "rejects malformed association identifier %j",
        (value) => {
          expect(
            growthPathSchema.safeParse({
              ...createPath(),
              [field]: [value],
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidAssociationIdentifiers)(
        "rejects malformed identifier among valid references %j",
        (value) => {
          expect(
            growthPathSchema.safeParse({
              ...createPath(),
              [field]: [
                "reference-1",
                value,
                "reference-2",
              ],
            }).success,
          ).toBe(false);
        },
      );

      it("preserves association ordering", () => {
        const ids = [
          "reference-3",
          "reference-1",
          "reference-2",
        ];

        const document = {
          ...createPath(),
          [field]: ids,
        };

        expect(growthPathSchema.parse(document))
          .toEqual(document);
      });

      it("rejects duplicates at maximum capacity", () => {
        const ids = createAssociationIds(maximum);

        ids[maximum - 1] = ids[0];

        expect(
          growthPathSchema.safeParse({
            ...createPath(),
            [field]: ids,
          }).success,
        ).toBe(false);
      });

      it("rejects invalid associations when archived", () => {
        expect(
          growthPathSchema.safeParse({
            ...createPath({
              archivedAt: ARCHIVED_AT,
            }),
            [field]: [
              "reference-1",
              "reference-1",
            ],
          }).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Step association validation
========================================================= */

describe("Growth path step association validation", () => {
  const associationFields = [
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const;

  describe.each(associationFields)(
    "%s validation",
    (field) => {
      it.each([
        0,
        1,
        2,
        10,
        49,
        50,
      ])("accepts %i unique references", (count) => {
        const document = {
          ...createStep(),
          [field]: createAssociationIds(count),
        };

        expect(growthPathStepSchema.parse(document))
          .toEqual(document);
      });

      it.each([
        51,
        52,
        100,
      ])("rejects %i references", (count) => {
        expect(
          growthPathStepSchema.safeParse({
            ...createStep(),
            [field]: createAssociationIds(count),
          }).success,
        ).toBe(false);
      });

      it.each([
        ["reference-1", "reference-1"],
        [
          "reference-1",
          "reference-2",
          "reference-1",
        ],
        [
          "reference-1",
          "reference-2",
          "reference-2",
        ],
      ].map((ids) => ({ ids })))(
        "rejects duplicate references $ids",
        ({ ids }) => {
          expect(
            growthPathStepSchema.safeParse({
              ...createStep(),
              [field]: ids,
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidAssociationValues)(
        "rejects non-array association value %j",
        (value) => {
          expect(
            growthPathStepSchema.safeParse({
              ...createStep(),
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidAssociationIdentifiers)(
        "rejects malformed association identifier %j",
        (value) => {
          expect(
            growthPathStepSchema.safeParse({
              ...createStep(),
              [field]: [value],
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidAssociationIdentifiers)(
        "rejects malformed identifier among valid references %j",
        (value) => {
          expect(
            growthPathStepSchema.safeParse({
              ...createStep(),
              [field]: [
                "reference-1",
                value,
                "reference-2",
              ],
            }).success,
          ).toBe(false);
        },
      );

      it("preserves association ordering", () => {
        const document = {
          ...createStep(),
          [field]: [
            "reference-3",
            "reference-1",
            "reference-2",
          ],
        };

        expect(growthPathStepSchema.parse(document))
          .toEqual(document);
      });

      it("rejects duplicates at maximum capacity", () => {
        const ids = createAssociationIds(50);

        ids[49] = ids[0];

        expect(
          growthPathStepSchema.safeParse({
            ...createStep(),
            [field]: ids,
          }).success,
        ).toBe(false);
      });

      it("rejects invalid associations when archived", () => {
        expect(
          growthPathStepSchema.safeParse({
            ...createStep({
              archivedAt: ARCHIVED_AT,
            }),
            [field]: [
              "reference-1",
              "reference-1",
            ],
          }).success,
        ).toBe(false);
      });

      it("rejects invalid associations when completed", () => {
        expect(
          growthPathStepSchema.safeParse({
            ...createCompletedStep(),
            [field]: [
              "reference-1",
              "reference-1",
            ],
          }).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Step self-dependency validation
========================================================= */

describe("Growth path step self-dependency integrity", () => {
  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "rejects self-dependency for %s step",
    (status) => {
      const step =
        status === "completed"
          ? createCompletedStep()
          : createStep({ status });

      expect(
        growthPathStepSchema.safeParse({
          ...step,
          dependencyIds: [step.id],
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    ["step-1", "step-2", "step-3"],
    ["step-2", "step-1", "step-3"],
    ["step-2", "step-3", "step-1"],
  ].map((dependencyIds) => ({ dependencyIds })))(
    "rejects self-dependency at any position $dependencyIds",
    ({ dependencyIds }) => {
      expect(
        growthPathStepSchema.safeParse(
          createStep({ dependencyIds }),
        ).success,
      ).toBe(false);
    },
  );

  it("uses the actual document identifier", () => {
    expect(
      growthPathStepSchema.safeParse(
        createStep({
          id: "custom-step",
          dependencyIds: ["custom-step"],
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts a different step identifier", () => {
    expect(
      growthPathStepSchema.safeParse(
        createStep({
          id: "custom-step",
          dependencyIds: ["step-1"],
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects self-dependency when archived", () => {
    expect(
      growthPathStepSchema.safeParse(
        createStep({
          archivedAt: ARCHIVED_AT,
          dependencyIds: ["step-1"],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects self-dependency at maximum capacity", () => {
    const dependencyIds = [
      ...createAssociationIds(49),
      "step-1",
    ];

    expect(
      growthPathStepSchema.safeParse(
        createStep({ dependencyIds }),
      ).success,
    ).toBe(false);
  });

  it("accepts maximum capacity without self-dependency", () => {
    const step = createStep({
      dependencyIds: createAssociationIds(50),
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });
});

/* =========================================================
   Independent association namespaces
========================================================= */

describe("Growth path association namespaces", () => {
  it("accepts matching identifiers across path association types", () => {
    const path = createPath({
      skillIds: ["shared-id"],
      tagIds: ["shared-id"],
      organization: {
        kind: "domain",
        id: "shared-id",
      },
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts matching identifiers across step association types", () => {
    const step = createStep({
      dependencyIds: ["shared-id"],
      skillIds: ["shared-id"],
      learningItemIds: ["shared-id"],
      practiceSessionIds: ["shared-id"],
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("does not interpret a skill identifier as a self-dependency", () => {
    const step = createStep({
      skillIds: ["step-1"],
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("does not interpret a learning identifier as a self-dependency", () => {
    const step = createStep({
      learningItemIds: ["step-1"],
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("does not interpret a practice identifier as a self-dependency", () => {
    const step = createStep({
      practiceSessionIds: ["step-1"],
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("accepts all path association arrays at capacity simultaneously", () => {
    const path = createPath({
      skillIds: createAssociationIds(50, "skill"),
      tagIds: createAssociationIds(20, "tag"),
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts all step association arrays at capacity simultaneously", () => {
    const step = createStep({
      dependencyIds: createAssociationIds(
        50,
        "dependency",
      ),

      skillIds: createAssociationIds(
        50,
        "skill",
      ),

      learningItemIds: createAssociationIds(
        50,
        "learning",
      ),

      practiceSessionIds: createAssociationIds(
        50,
        "practice",
      ),
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });
});

/* =========================================================
   Association configuration regression
========================================================= */

describe("Growth path association configuration", () => {
  it("preserves the supported dependency capacity", () => {
    expect(
      GROWTH_PATH_LIMITS.maximumDependenciesPerStep,
    ).toBe(50);
  });

  it("preserves the supported skill association capacity", () => {
    expect(
      GROWTH_PATH_LIMITS.maximumSkillAssociations,
    ).toBe(50);
  });

  it("preserves the supported learning association capacity", () => {
    expect(
      GROWTH_PATH_LIMITS.maximumLearningAssociations,
    ).toBe(50);
  });

  it("preserves the supported practice association capacity", () => {
    expect(
      GROWTH_PATH_LIMITS.maximumPracticeAssociations,
    ).toBe(50);
  });

  it("preserves the supported path step capacity", () => {
    expect(
      GROWTH_PATH_LIMITS.maximumSteps,
    ).toBe(200);
  });
});

/* =========================================================
   Archive lifecycle chronology regression
========================================================= */

describe("Growth path archive lifecycle chronology", () => {
  describe.each([
    "active",
    "paused",
    "abandoned",
  ] as const)("%s path", (status) => {
    it.each([
      CREATED_AT,
      "2026-12-16T08:59:59.999Z",
    ])(
      "rejects archival before start at %s",
      (archivedAt) => {
        expect(
          growthPathSchema.safeParse(
            createActivePath({
              status,
              archivedAt,
            }),
          ).success,
        ).toBe(false);
      },
    );

    it.each([
      STARTED_AT,
      COMPLETED_AT,
      ARCHIVED_AT,
      UPDATED_AT,
    ])(
      "accepts archival at or after start at %s",
      (archivedAt) => {
        const path = createActivePath({
          status,
          archivedAt,
        });

        expect(growthPathSchema.parse(path))
          .toEqual(path);
      },
    );
  });

  it.each([
    CREATED_AT,
    STARTED_AT,
    "2026-12-16T09:59:59.999Z",
  ])(
    "rejects completed path archival before completion at %s",
    (archivedAt) => {
      expect(
        growthPathSchema.safeParse(
          createCompletedPath({
            archivedAt,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    COMPLETED_AT,
    ARCHIVED_AT,
    UPDATED_AT,
  ])(
    "accepts completed path archival at or after completion at %s",
    (archivedAt) => {
      const path = createCompletedPath({
        archivedAt,
      });

      expect(growthPathSchema.parse(path))
        .toEqual(path);
    },
  );

  it("accepts archival of an abandoned path that never started", () => {
    const path = createPath({
      status: "abandoned",
      archivedAt: CREATED_AT,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts archival of a planned path", () => {
    const path = createPath({
      archivedAt: CREATED_AT,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("accepts identical creation, start, completion and archive timestamps", () => {
    const path = createCompletedPath({
      createdAt: CREATED_AT,
      startedAt: CREATED_AT,
      completedAt: CREATED_AT,
      archivedAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });

  it("preserves valid unarchived completed paths", () => {
    const path = createCompletedPath();

    expect(growthPathSchema.parse(path))
      .toEqual(path);
  });
});

describe("Growth path step archive lifecycle chronology", () => {
  it.each([
    CREATED_AT,
    STARTED_AT,
    "2026-12-16T09:59:59.999Z",
  ])(
    "rejects completed step archival before completion at %s",
    (archivedAt) => {
      expect(
        growthPathStepSchema.safeParse(
          createCompletedStep({
            archivedAt,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    COMPLETED_AT,
    ARCHIVED_AT,
    UPDATED_AT,
  ])(
    "accepts completed step archival at or after completion at %s",
    (archivedAt) => {
      const step = createCompletedStep({
        archivedAt,
      });

      expect(growthPathStepSchema.parse(step))
        .toEqual(step);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "accepts archival of %s step without completion timestamp",
    (status) => {
      const step = createStep({
        status,
        archivedAt: CREATED_AT,
      });

      expect(growthPathStepSchema.parse(step))
        .toEqual(step);
    },
  );

  it("accepts identical creation, completion and archive timestamps", () => {
    const step = createCompletedStep({
      createdAt: CREATED_AT,
      completedAt: CREATED_AT,
      archivedAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });

  it("preserves valid unarchived completed steps", () => {
    const step = createCompletedStep();

    expect(growthPathStepSchema.parse(step))
      .toEqual(step);
  });
});
