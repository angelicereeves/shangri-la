import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  goalRevisionSchema,
  type ParsedGoalRevision,
} from "./goalRevision";

import {
  goalConfigurationRevisionSchema,
} from "./goalConfigurationRevision";

import {
  goalMeasurementRevisionSchema,
} from "./goalMeasurementRevision";

import {
  goalPlanningRevisionSchema,
} from "./goalPlanningRevision";

import {
  goalStructuralRevisionSchema,
} from "./goalStructuralRevision";

import type {
  GoalRevision,
  GoalRevisionBase,
  GoalConfigurationRevision,
  GoalMeasurementRevision,
  GoalPlanningRevision,
  GoalStructuralRevision,
} from "@/types/goalRevision";

/* =========================================================
   Test fixtures
   ========================================================= */

function createRevisionBase(
  overrides: Partial<GoalRevisionBase> = {},
): GoalRevisionBase {
  return {
    id: "revision-1",
    userId: "user-1",
    goalId: "goal-1",
    revision: 1,
    previousRevision: null,
    operationId: "operation-1",
    effectiveDateKey: "2026-12-08",
    createdAt: "2026-12-08T09:00:00.000Z",
    ...overrides,
  };
}

function createConfigurationRevision(
  overrides: Partial<GoalConfigurationRevision> = {},
): GoalConfigurationRevision {
  return {
    ...createRevisionBase(),

    type: "configuration",

    title: "Learn guitar",

    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,

    associations: {
      visionIds: [],
      valueIds: [],
      aspirationIds: [],
      tags: [],
    },

    ...overrides,
  };
}

function createMeasurementRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return {
    ...createRevisionBase(),

    type: "measurement",

    configuration: {
      type: "completion",
    },

    transition: {
      type: "initial",

      initialState: {
        type: "completion",
        isComplete: false,
      },
    },

    structuralVersion: 1,
    historyVersion: 1,

    ...overrides,
  };
}

function createPlanningRevision(
  overrides: Partial<GoalPlanningRevision> = {},
): GoalPlanningRevision {
  return {
    ...createRevisionBase(),

    type: "planning",

    configuration: {
      type: "open_ended",
      linearPacingEnabled: false,
    },

    ...overrides,
  };
}

function createStructuralRevision(
  overrides: Partial<GoalStructuralRevision> = {},
): GoalStructuralRevision {
  return {
    ...createRevisionBase(),

    type: "structure",

    structuralVersion: 1,

    milestones: [],
    actions: [],

    ...overrides,
  };
}

/* =========================================================
   Validation helpers
   ========================================================= */

function expectValidRevision(
  revision: GoalRevision,
): void {
  const result =
    goalRevisionSchema.safeParse(revision);

  if (!result.success) {
    throw new Error(
      JSON.stringify(
        result.error.issues,
        null,
        2,
      ),
    );
  }

  expect(result.success).toBe(true);
  expect(result.data).toEqual(revision);
}

/* =========================================================
   Valid revision dispatch
   ========================================================= */

describe("goalRevisionSchema: valid revision dispatch", () => {
  it("accepts a configuration revision", () => {
    expectValidRevision(
      createConfigurationRevision(),
    );
  });

  it("accepts a measurement revision", () => {
    expectValidRevision(
      createMeasurementRevision(),
    );
  });

  it("accepts a planning revision", () => {
    expectValidRevision(
      createPlanningRevision(),
    );
  });

  it("accepts a structural revision", () => {
    expectValidRevision(
      createStructuralRevision(),
    );
  });

  it("preserves the configuration discriminator", () => {
    const result = goalRevisionSchema.parse(
      createConfigurationRevision(),
    );

    expect(result.type).toBe("configuration");
  });

  it("preserves the measurement discriminator", () => {
    const result = goalRevisionSchema.parse(
      createMeasurementRevision(),
    );

    expect(result.type).toBe("measurement");
  });

  it("preserves the planning discriminator", () => {
    const result = goalRevisionSchema.parse(
      createPlanningRevision(),
    );

    expect(result.type).toBe("planning");
  });

  it("preserves the structural discriminator", () => {
    const result = goalRevisionSchema.parse(
      createStructuralRevision(),
    );

    expect(result.type).toBe("structure");
  });
});

/* =========================================================
   Specialized validator equivalence
   ========================================================= */

describe("goalRevisionSchema: specialized validator equivalence", () => {
  it("matches the configuration validator output", () => {
    const revision =
      createConfigurationRevision();

    expect(
      goalRevisionSchema.parse(revision),
    ).toEqual(
      goalConfigurationRevisionSchema.parse(
        revision,
      ),
    );
  });

  it("matches the measurement validator output", () => {
    const revision =
      createMeasurementRevision();

    expect(
      goalRevisionSchema.parse(revision),
    ).toEqual(
      goalMeasurementRevisionSchema.parse(
        revision,
      ),
    );
  });

  it("matches the planning validator output", () => {
    const revision =
      createPlanningRevision();

    expect(
      goalRevisionSchema.parse(revision),
    ).toEqual(
      goalPlanningRevisionSchema.parse(
        revision,
      ),
    );
  });

  it("matches the structural validator output", () => {
    const revision =
      createStructuralRevision();

    expect(
      goalRevisionSchema.parse(revision),
    ).toEqual(
      goalStructuralRevisionSchema.parse(
        revision,
      ),
    );
  });
});

/* =========================================================
   Subsequent revision dispatch
   ========================================================= */

describe("goalRevisionSchema: subsequent revisions", () => {
  it("accepts a subsequent configuration revision", () => {
    expectValidRevision(
      createConfigurationRevision({
        revision: 2,
        previousRevision: 1,
      }),
    );
  });

  it("accepts a subsequent measurement revision", () => {
    expectValidRevision(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),
    );
  });

  it("accepts a subsequent planning revision", () => {
    expectValidRevision(
      createPlanningRevision({
        revision: 2,
        previousRevision: 1,
      }),
    );
  });

  it("accepts a subsequent structural revision", () => {
    expectValidRevision(
      createStructuralRevision({
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,
      }),
    );
  });
});

/* =========================================================
   Optional historical metadata
   ========================================================= */

describe("goalRevisionSchema: optional historical metadata", () => {
  it("preserves a configuration revision reason", () => {
    expectValidRevision(
      createConfigurationRevision({
        revision: 2,
        previousRevision: 1,
        reasonId: "reason-1",
      }),
    );
  });

  it("preserves a measurement revision reason", () => {
    expectValidRevision(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },

        reasonId: "reason-1",
      }),
    );
  });

  it("preserves a planning revision reason", () => {
    expectValidRevision(
      createPlanningRevision({
        revision: 2,
        previousRevision: 1,
        reasonId: "reason-1",
      }),
    );
  });

  it("preserves a structural revision reason", () => {
    expectValidRevision(
      createStructuralRevision({
        revision: 2,
        previousRevision: 1,
        reasonId: "reason-1",
      }),
    );
  });
});

/* =========================================================
   Mixed revision dispatch
   ========================================================= */

describe("goalRevisionSchema: mixed revision dispatch", () => {
  it("validates all four revision types sequentially", () => {
    const revisions: GoalRevision[] = [
      createConfigurationRevision(),
      createMeasurementRevision(),
      createPlanningRevision(),
      createStructuralRevision(),
    ];

    for (const revision of revisions) {
      expectValidRevision(revision);
    }
  });

  it("validates revision types in reverse order", () => {
    const revisions: GoalRevision[] = [
      createStructuralRevision(),
      createPlanningRevision(),
      createMeasurementRevision(),
      createConfigurationRevision(),
    ];

    for (const revision of revisions) {
      expectValidRevision(revision);
    }
  });

  it("supports repeated dispatch to the same revision type", () => {
    const revision =
      createConfigurationRevision();

    for (let index = 0; index < 5; index++) {
      expectValidRevision(revision);
    }
  });

  it("preserves distinct historical revision identities", () => {
    const revisions: GoalRevision[] = [
      createConfigurationRevision({
        id: "configuration-1",
      }),

      createMeasurementRevision({
        id: "measurement-1",
      }),

      createPlanningRevision({
        id: "planning-1",
      }),

      createStructuralRevision({
        id: "structure-1",
      }),
    ];

    const parsed = revisions.map(
      (revision) =>
        goalRevisionSchema.parse(revision),
    );

    expect(
      parsed.map((revision) => revision.id),
    ).toEqual([
      "configuration-1",
      "measurement-1",
      "planning-1",
      "structure-1",
    ]);
  });
});

/* =========================================================
   Invalid revision validation helper
   ========================================================= */

function expectInvalidRevision(
  revision: unknown,
  expectedPath?: string,
): void {
  const result =
    goalRevisionSchema.safeParse(revision);

  expect(result.success).toBe(false);

  if (result.success) {
    throw new Error(
      "Expected historical revision validation to fail.",
    );
  }

  expect(result.error.issues.length)
    .toBeGreaterThan(0);

  if (expectedPath !== undefined) {
    expect(
      result.error.issues.some(
        (issue) =>
          issue.path.join(".") === expectedPath,
      ),
    ).toBe(true);
  }
}

/* =========================================================
   Invalid root documents
   ========================================================= */

describe("goalRevisionSchema: invalid root documents", () => {
  it.each([
    null,
    undefined,
    true,
    false,
    0,
    1,
    "",
    "configuration",
    [],
    [createConfigurationRevision()],
    new Date(),
    new Map(),
    new Set(),
  ])("rejects invalid root document %#", (value) => {
    expectInvalidRevision(value);
  });

  it("rejects an empty object", () => {
    expectInvalidRevision({});
  });

  it("rejects a shared revision base without a discriminator", () => {
    expectInvalidRevision(
      createRevisionBase(),
      "type",
    );
  });

  it("rejects a nested revision document", () => {
    expectInvalidRevision({
      revision: createConfigurationRevision(),
    });
  });
});

/* =========================================================
   Missing revision discriminators
   ========================================================= */

describe("goalRevisionSchema: missing discriminators", () => {
  const revisions: GoalRevision[] = [
    createConfigurationRevision(),
    createMeasurementRevision(),
    createPlanningRevision(),
    createStructuralRevision(),
  ];

  it.each(revisions)(
    "rejects a $type revision without its discriminator",
    (revision) => {
      const document: Record<string, unknown> = {
        ...revision,
      };

      delete document.type;

      expectInvalidRevision(
        document,
        "type",
      );
    },
  );
});

/* =========================================================
   Invalid revision discriminators
   ========================================================= */

describe("goalRevisionSchema: invalid discriminators", () => {
  it.each([
    undefined,
    null,
    true,
    false,
    0,
    1,
    [],
    {},
    "",
    "unknown",
    "Configuration",
    "MEASUREMENT",
    "Planning",
    "Structure",
    "structural",
    "config",
    " configuration",
    "configuration ",
    "measurement\n",
    "progress",
    "original",
    "correction",
    "void",
    "restore",
  ])("rejects invalid discriminator %#", (type) => {
    expectInvalidRevision(
      {
        ...createConfigurationRevision(),
        type,
      },
      "type",
    );
  });
});

/* =========================================================
   Incomplete discriminated documents
   ========================================================= */

describe("goalRevisionSchema: incomplete documents", () => {
  it.each([
    "configuration",
    "measurement",
    "planning",
    "structure",
  ])(
    "rejects a discriminator-only %s document",
    (type) => {
      expectInvalidRevision({ type });
    },
  );

  it.each([
    "configuration",
    "measurement",
    "planning",
    "structure",
  ])(
    "rejects a %s document containing only shared metadata",
    (type) => {
      expectInvalidRevision({
        ...createRevisionBase(),
        type,
      });
    },
  );
});

/* =========================================================
   Strict root property validation
   ========================================================= */

describe("goalRevisionSchema: strict root properties", () => {
  const revisions: GoalRevision[] = [
    createConfigurationRevision(),
    createMeasurementRevision(),
    createPlanningRevision(),
    createStructuralRevision(),
  ];

  it.each(revisions)(
    "rejects unknown properties on $type revisions",
    (revision) => {
      expectInvalidRevision({
        ...revision,
        unexpectedProperty: true,
      });
    },
  );

  it.each(revisions)(
    "rejects unsupported metadata on $type revisions",
    (revision) => {
      expectInvalidRevision({
        ...revision,
        metadata: {},
      });
    },
  );

  it.each(revisions)(
    "rejects unsupported schema versions on $type revisions",
    (revision) => {
      expectInvalidRevision({
        ...revision,
        schemaVersion: 1,
      });
    },
  );

  it.each(revisions)(
    "rejects unknown properties with undefined values on $type revisions",
    (revision) => {
      expectInvalidRevision({
        ...revision,
        unexpectedProperty: undefined,
      });
    },
  );
});

/* =========================================================
   Separate historical document contracts
   ========================================================= */

describe("goalRevisionSchema: separate historical contracts", () => {
  it("rejects a progress record revision", () => {
    expectInvalidRevision({
      id: "progress-revision-1",
      userId: "user-1",
      goalId: "goal-1",
      recordId: "record-1",
      operationId: "operation-1",
      revision: 1,
      revisionType: "original",
      measurementRevision: 1,
      effectiveDateKey: "2026-12-08",
      operation: {
        type: "set_value",
        value: 100,
      },
      status: "effective",
      createdAt: "2026-12-08T09:00:00.000Z",
    });
  });

  it("rejects a historical event discriminator", () => {
    expectInvalidRevision(
      {
        ...createRevisionBase(),
        type: "goal_created",
        category: "creation",
      },
      "type",
    );
  });

  it("rejects a measurement transition as a standalone revision", () => {
    expectInvalidRevision(
      {
        type: "initial",
        initialState: {
          type: "completion",
          isComplete: false,
        },
      },
      "type",
    );
  });

  it("rejects a measurement configuration as a standalone revision", () => {
    expectInvalidRevision(
      {
        type: "completion",
      },
      "type",
    );
  });

  it("rejects a planning configuration as a standalone revision", () => {
    expectInvalidRevision(
      {
        type: "open_ended",
        linearPacingEnabled: false,
      },
      "type",
    );
  });

  it("rejects a milestone allocation as a standalone revision", () => {
    expectInvalidRevision(
      {
        type: "equal",
        applicableMilestoneIds: [],
      },
      "type",
    );
  });
});

/* =========================================================
   Rejection without coercion
   ========================================================= */

describe("goalRevisionSchema: rejection without coercion", () => {
  it("rejects serialized JSON instead of parsing it implicitly", () => {
    expectInvalidRevision(
      JSON.stringify(
        createConfigurationRevision(),
      ),
    );
  });

  it("rejects an array containing valid historical revisions", () => {
    expectInvalidRevision([
      createConfigurationRevision(),
      createMeasurementRevision(),
      createPlanningRevision(),
      createStructuralRevision(),
    ]);
  });

  it("rejects a string revision number", () => {
    expectInvalidRevision(
      {
        ...createConfigurationRevision(),
        revision: "1",
      },
      "revision",
    );
  });

  it("rejects a numeric goal identifier", () => {
    expectInvalidRevision(
      {
        ...createConfigurationRevision(),
        goalId: 123,
      },
      "goalId",
    );
  });

  it("rejects a string structural version", () => {
    expectInvalidRevision(
      {
        ...createStructuralRevision(),
        structuralVersion: "1",
      },
      "structuralVersion",
    );
  });

  it("rejects a numeric boolean substitute", () => {
    expectInvalidRevision(
      {
        ...createPlanningRevision(),
        configuration: {
          type: "open_ended",
          linearPacingEnabled: 0,
        },
      },
      "configuration.linearPacingEnabled",
    );
  });
});

/* =========================================================
   Specialized validator integration helpers
   ========================================================= */

const revisionIntegrationCases = [
  {
    type: "configuration" as const,
    create: createConfigurationRevision,
    schema: goalConfigurationRevisionSchema,
  },
  {
    type: "measurement" as const,
    create: createMeasurementRevision,
    schema: goalMeasurementRevisionSchema,
  },
  {
    type: "planning" as const,
    create: createPlanningRevision,
    schema: goalPlanningRevisionSchema,
  },
  {
    type: "structure" as const,
    create: createStructuralRevision,
    schema: goalStructuralRevisionSchema,
  },
];

type SpecializedRevisionSchema =
  (typeof revisionIntegrationCases)[number]["schema"];

/**
 * Verifies that unified validation preserves the
 * selected specialized validator's rejection behavior
 * and complete error diagnostics.
 */
function expectEquivalentRejection(
  document: unknown,
  specializedSchema: SpecializedRevisionSchema,
): void {
  const specialized =
    specializedSchema.safeParse(document);

  const unified =
    goalRevisionSchema.safeParse(document);

  expect(specialized.success).toBe(false);
  expect(unified.success).toBe(false);

  if (specialized.success || unified.success) {
    throw new Error(
      "Expected both revision validators to reject the document.",
    );
  }

  expect(specialized.error.issues.length)
    .toBeGreaterThan(0);

  expect(unified.error.issues).toEqual(
    specialized.error.issues,
  );
}

/* =========================================================
   Shared required metadata integration
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type required metadata integration",
  ({ create, schema }) => {
    it.each([
      "id",
      "userId",
      "goalId",
      "revision",
      "previousRevision",
      "operationId",
      "effectiveDateKey",
      "createdAt",
    ])("rejects a missing %s property", (field) => {
      const document: Record<string, unknown> = {
        ...create(),
      };

      delete document[field];

      expectEquivalentRejection(
        document,
        schema,
      );
    });
  },
);

/* =========================================================
   Shared invalid metadata integration
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type invalid metadata integration",
  ({ create, schema }) => {
    it.each([
      ["id", ""],
      ["id", null],
      ["userId", ""],
      ["userId", 123],
      ["goalId", ""],
      ["goalId", null],
      ["operationId", ""],
      ["operationId", false],
      ["reasonId", ""],
      ["reasonId", null],
      ["effectiveDateKey", "2026-02-30"],
      ["effectiveDateKey", "not-a-date"],
      ["createdAt", "not-a-timestamp"],
      ["createdAt", null],
    ] as const)(
      "preserves rejection diagnostics for invalid %s: %s",
      (field, value) => {
        expectEquivalentRejection(
          {
            ...create(),
            [field]: value,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Shared revision number integration
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type revision number integration",
  ({ create, schema }) => {
    it.each([
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
    ])("rejects invalid revision number %#", (revision) => {
      expectEquivalentRejection(
        {
          ...create(),
          revision,
        },
        schema,
      );
    });

    it.each([
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
    ])(
      "rejects invalid predecessor number %#",
      (previousRevision) => {
        expectEquivalentRejection(
          {
            ...create(),
            previousRevision,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Shared revision sequence integration
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type revision sequence integration",
  ({ create, schema }) => {
    it("rejects a predecessor on the first revision", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revision: 1,
          previousRevision: 1,
        },
        schema,
      );
    });

    it("rejects a missing predecessor on a subsequent revision", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revision: 2,
          previousRevision: null,
        },
        schema,
      );
    });

    it("rejects a predecessor equal to the current revision", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revision: 3,
          previousRevision: 3,
        },
        schema,
      );
    });

    it("rejects a predecessor greater than the current revision", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revision: 3,
          previousRevision: 4,
        },
        schema,
      );
    });

    it("rejects a nonconsecutive predecessor", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revision: 5,
          previousRevision: 2,
        },
        schema,
      );
    });

    it("preserves the shared sequence refinement error", () => {
      const result =
        goalRevisionSchema.safeParse({
          ...create(),
          revision: 1,
          previousRevision: 1,
        });

      expect(result.success).toBe(false);

      if (result.success) {
        throw new Error(
          "Expected revision sequence validation to fail.",
        );
      }

      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "custom",
            path: ["previousRevision"],
            message:
              "The first revision cannot have a predecessor.",
          }),
        ]),
      );
    });
  },
);

/* =========================================================
   Multiple shared metadata failures
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type combined metadata failures",
  ({ create, schema }) => {
    it("preserves multiple invalid metadata diagnostics", () => {
      expectEquivalentRejection(
        {
          ...create(),
          id: "",
          userId: "",
          goalId: "",
          operationId: "",
          effectiveDateKey: "invalid",
          createdAt: "invalid",
        },
        schema,
      );
    });

    it("preserves combined revision and predecessor failures", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revision: -1,
          previousRevision: -2,
        },
        schema,
      );
    });

    it("preserves strict property and metadata failures", () => {
      expectEquivalentRejection(
        {
          ...create(),
          userId: "",
          unexpectedProperty: true,
        },
        schema,
      );
    });
  },
);

/* =========================================================
   Configuration revision integration
   ========================================================= */

describe("goalRevisionSchema: configuration integration", () => {
  it.each([
    "title",
    "measurementRevision",
    "planningRevision",
    "structuralVersion",
    "associations",
  ])("rejects a missing %s property", (field) => {
    const document: Record<string, unknown> = {
      ...createConfigurationRevision(),
    };

    delete document[field];

    expectEquivalentRejection(
      document,
      goalConfigurationRevisionSchema,
    );
  });

  it.each([
    "",
    "   ",
    null,
    undefined,
    123,
    true,
    [],
    {},
  ])("rejects an invalid title %#", (title) => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),
        title,
      },
      goalConfigurationRevisionSchema,
    );
  });
});

/* =========================================================
   Configuration revision reference integration
   ========================================================= */

describe.each([
  "measurementRevision",
  "planningRevision",
  "structuralVersion",
])(
  "goalRevisionSchema: configuration %s integration",
  (field) => {
    it.each([
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
    ])("rejects invalid reference %#", (value) => {
      expectEquivalentRejection(
        {
          ...createConfigurationRevision(),
          [field]: value,
        },
        goalConfigurationRevisionSchema,
      );
    });
  },
);

/* =========================================================
   Independent configuration revision references
   ========================================================= */

describe("goalRevisionSchema: independent configuration references", () => {
  it("accepts independent historical revision counters", () => {
    expectValidRevision(
      createConfigurationRevision({
        revision: 10,
        previousRevision: 9,
        measurementRevision: 3,
        planningRevision: 5,
        structuralVersion: 7,
      }),
    );
  });

  it("accepts referenced counters greater than the configuration revision", () => {
    expectValidRevision(
      createConfigurationRevision({
        revision: 2,
        previousRevision: 1,
        measurementRevision: 10,
        planningRevision: 20,
        structuralVersion: 30,
      }),
    );
  });

  it("accepts referenced counters below the configuration revision", () => {
    expectValidRevision(
      createConfigurationRevision({
        revision: 100,
        previousRevision: 99,
        measurementRevision: 1,
        planningRevision: 1,
        structuralVersion: 1,
      }),
    );
  });

  it("accepts the maximum safe integer reference counters", () => {
    expectValidRevision(
      createConfigurationRevision({
        measurementRevision: Number.MAX_SAFE_INTEGER,
        planningRevision: Number.MAX_SAFE_INTEGER,
        structuralVersion: Number.MAX_SAFE_INTEGER,
      }),
    );
  });

  it("does not require referenced revision documents to be loaded", () => {
    const revision = createConfigurationRevision({
      revision: 50,
      previousRevision: 49,
      measurementRevision: 12,
      planningRevision: 18,
      structuralVersion: 25,
    });

    expectValidRevision(revision);
  });
});

/* =========================================================
   Configuration association integration
   ========================================================= */

describe("goalRevisionSchema: configuration associations", () => {
  it("accepts populated historical associations", () => {
    expectValidRevision(
      createConfigurationRevision({
        associations: {
          categoryId: "category-1",
          visionIds: ["vision-1", "vision-2"],
          valueIds: ["value-1", "value-2"],
          aspirationIds: ["aspiration-1"],
          tags: ["learning", "music"],
        },
      }),
    );
  });

  it("accepts empty historical associations", () => {
    expectValidRevision(
      createConfigurationRevision(),
    );
  });

  it.each([
    null,
    undefined,
    true,
    false,
    123,
    "",
    [],
  ])("rejects malformed associations %#", (associations) => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),
        associations,
      },
      goalConfigurationRevisionSchema,
    );
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ])("rejects missing association property %s", (field) => {
    const revision =
      createConfigurationRevision();

    const associations: Record<string, unknown> = {
      ...revision.associations,
    };

    delete associations[field];

    expectEquivalentRejection(
      {
        ...revision,
        associations,
      },
      goalConfigurationRevisionSchema,
    );
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ])("rejects a non-array association property %s", (field) => {
    const revision =
      createConfigurationRevision();

    expectEquivalentRejection(
      {
        ...revision,
        associations: {
          ...revision.associations,
          [field]: "invalid",
        },
      },
      goalConfigurationRevisionSchema,
    );
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ])("rejects invalid entries in %s", (field) => {
    const revision =
      createConfigurationRevision();

    expectEquivalentRejection(
      {
        ...revision,
        associations: {
          ...revision.associations,
          [field]: [null, 123, false],
        },
      },
      goalConfigurationRevisionSchema,
    );
  });

  it.each([
    "",
    null,
    123,
    false,
    [],
    {},
  ])("rejects an invalid category identifier %#", (categoryId) => {
    const revision =
      createConfigurationRevision();

    expectEquivalentRejection(
      {
        ...revision,
        associations: {
          ...revision.associations,
          categoryId,
        },
      },
      goalConfigurationRevisionSchema,
    );
  });

  it("rejects unknown association properties", () => {
    const revision =
      createConfigurationRevision();

    expectEquivalentRejection(
      {
        ...revision,
        associations: {
          ...revision.associations,
          unexpectedProperty: true,
        },
      },
      goalConfigurationRevisionSchema,
    );
  });
});

/* =========================================================
   Combined configuration integration failures
   ========================================================= */

describe("goalRevisionSchema: combined configuration failures", () => {
  it("preserves title and revision reference diagnostics", () => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),
        title: "",
        measurementRevision: 0,
        planningRevision: -1,
        structuralVersion: 1.5,
      },
      goalConfigurationRevisionSchema,
    );
  });

  it("preserves association and metadata diagnostics", () => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),
        userId: "",
        associations: {
          visionIds: null,
          valueIds: false,
          aspirationIds: 123,
          tags: "invalid",
        },
      },
      goalConfigurationRevisionSchema,
    );
  });

  it("preserves sequence and configuration reference diagnostics", () => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),
        revision: 5,
        previousRevision: 2,
        measurementRevision: 0,
        planningRevision: -1,
      },
      goalConfigurationRevisionSchema,
    );
  });

  it("preserves strict object and configuration diagnostics", () => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),
        title: "",
        unexpectedProperty: true,
      },
      goalConfigurationRevisionSchema,
    );
  });
});

/* =========================================================
   Measurement revision integration
   ========================================================= */

describe("goalRevisionSchema: measurement integration", () => {
  it.each([
    "configuration",
    "transition",
    "structuralVersion",
    "historyVersion",
  ])("rejects a missing %s property", (field) => {
    const document: Record<string, unknown> = {
      ...createMeasurementRevision(),
    };

    delete document[field];

    expectEquivalentRejection(
      document,
      goalMeasurementRevisionSchema,
    );
  });

  it.each([
    null,
    undefined,
    true,
    false,
    123,
    "",
    [],
    {},
  ])("rejects malformed configuration %#", (configuration) => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),
        configuration,
      },
      goalMeasurementRevisionSchema,
    );
  });

  it.each([
    null,
    undefined,
    true,
    false,
    123,
    "",
    [],
    {},
  ])("rejects malformed transition %#", (transition) => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),
        transition,
      },
      goalMeasurementRevisionSchema,
    );
  });
});

/* =========================================================
   Measurement version integration
   ========================================================= */

describe.each([
  "structuralVersion",
  "historyVersion",
])(
  "goalRevisionSchema: measurement %s integration",
  (field) => {
    it.each([
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
    ])("rejects invalid version %#", (value) => {
      expectEquivalentRejection(
        {
          ...createMeasurementRevision(),
          [field]: value,
        },
        goalMeasurementRevisionSchema,
      );
    });
  },
);

describe("goalRevisionSchema: independent measurement versions", () => {
  it("accepts independent structural and history versions", () => {
    expectValidRevision(
      createMeasurementRevision({
        structuralVersion: 5,
        historyVersion: 10,
      }),
    );
  });

  it("accepts versions below the measurement revision", () => {
    expectValidRevision(
      createMeasurementRevision({
        revision: 20,
        previousRevision: 19,

        structuralVersion: 3,
        historyVersion: 5,

        transition: {
          type: "inherited",
          sourceRevision: 19,
        },
      }),
    );
  });

  it("accepts maximum safe integer versions", () => {
    expectValidRevision(
      createMeasurementRevision({
        structuralVersion: Number.MAX_SAFE_INTEGER,
        historyVersion: Number.MAX_SAFE_INTEGER,
      }),
    );
  });
});

/* =========================================================
   Initial measurement transition integration
   ========================================================= */

describe("goalRevisionSchema: initial measurement transitions", () => {
  it("accepts an initial completion measurement", () => {
    expectValidRevision(
      createMeasurementRevision(),
    );
  });

  it("accepts an initially completed measurement state", () => {
    expectValidRevision(
      createMeasurementRevision({
        transition: {
          type: "initial",
          initialState: {
            type: "completion",
            isComplete: true,
          },
        },
      }),
    );
  });

  it("rejects an inherited transition on the first revision", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects an explicit reset on the first revision", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        transition: {
          type: "explicit_reset",
          initialState: {
            type: "completion",
            isComplete: false,
          },
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects an initial transition on a subsequent revision", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves the initial transition refinement diagnostic", () => {
    const result = goalRevisionSchema.safeParse(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,
      }),
    );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected initial transition validation to fail.",
      );
    }

    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "custom",
          path: ["transition", "type"],
          message:
            "Initial transitions are restricted to the first revision.",
        }),
      ]),
    );
  });
});

/* =========================================================
   Inherited measurement transition integration
   ========================================================= */

describe("goalRevisionSchema: inherited measurement transitions", () => {
  it("accepts an inherited transition from the preceding revision", () => {
    expectValidRevision(
      createMeasurementRevision({
        revision: 5,
        previousRevision: 4,

        transition: {
          type: "inherited",
          sourceRevision: 4,
        },
      }),
    );
  });

  it.each([
    1,
    2,
    3,
    5,
    6,
    100,
  ])("rejects a nonmatching source revision %s", (sourceRevision) => {
    expectEquivalentRejection(
      createMeasurementRevision({
        revision: 5,
        previousRevision: 4,

        transition: {
          type: "inherited",
          sourceRevision,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves the inherited source refinement diagnostic", () => {
    const result = goalRevisionSchema.safeParse(
      createMeasurementRevision({
        revision: 5,
        previousRevision: 4,

        transition: {
          type: "inherited",
          sourceRevision: 2,
        },
      }),
    );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected inherited transition validation to fail.",
      );
    }

    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "custom",
          path: ["transition", "sourceRevision"],
          message:
            "The source must be the immediately preceding measurement revision.",
        }),
      ]),
    );
  });
});

/* =========================================================
   Converted measurement transition integration
   ========================================================= */

function createConvertedMeasurementRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision: 2,
    previousRevision: 1,

    configuration: {
      type: "numerical",
      mode: "increase",
      unit: "pages",
      decimalPlaces: 0,
      baseline: 0,
      target: 100,
    },

    transition: {
      type: "converted",
      sourceRevision: 1,
      numerator: 2,
      denominator: 1,
      roundingMode: "reject",
    },

    ...overrides,
  });
}

describe("goalRevisionSchema: converted measurement transitions", () => {
  it("accepts a numerical conversion", () => {
    expectValidRevision(
      createConvertedMeasurementRevision(),
    );
  });

  it.each([
    "reject",
    "half_up",
    "toward_zero",
  ] as const)(
    "accepts conversion rounding mode %s",
    (roundingMode) => {
      expectValidRevision(
        createConvertedMeasurementRevision({
          transition: {
            type: "converted",
            sourceRevision: 1,
            numerator: 2,
            denominator: 3,
            roundingMode,
          },
        }),
      );
    },
  );

  it("rejects conversion into a completion measurement", () => {
    expectEquivalentRejection(
      createConvertedMeasurementRevision({
        configuration: {
          type: "completion",
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects conversion into a percentage measurement", () => {
    expectEquivalentRejection(
      createConvertedMeasurementRevision({
        configuration: {
          type: "percentage",
          startingPercentage: 0,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects conversion from a nonmatching source revision", () => {
    expectEquivalentRejection(
      createConvertedMeasurementRevision({
        transition: {
          type: "converted",
          sourceRevision: 2,
          numerator: 2,
          denominator: 1,
          roundingMode: "reject",
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects an invalid conversion numerator %#", (numerator) => {
    expectEquivalentRejection(
      createConvertedMeasurementRevision({
        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator,
          denominator: 1,
          roundingMode: "reject",
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects an invalid conversion denominator %#", (denominator) => {
    expectEquivalentRejection(
      createConvertedMeasurementRevision({
        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator: 1,
          denominator,
          roundingMode: "reject",
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects an unsupported rounding mode", () => {
    expectEquivalentRejection(
      {
        ...createConvertedMeasurementRevision(),

        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator: 1,
          denominator: 2,
          roundingMode: "nearest",
        },
      },
      goalMeasurementRevisionSchema,
    );
  });
});

/* =========================================================
   Explicit reset integration
   ========================================================= */

describe("goalRevisionSchema: explicit measurement resets", () => {
  it("accepts a compatible explicit reset", () => {
    expectValidRevision(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "explicit_reset",
          initialState: {
            type: "completion",
            isComplete: false,
          },
        },
      }),
    );
  });

  it("rejects an incompatible explicit reset state", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "explicit_reset",
          initialState: {
            type: "percentage",
            currentPercentage: 5000,
          },
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects an incompatible initial measurement state", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        transition: {
          type: "initial",
          initialState: {
            type: "percentage",
            currentPercentage: 5000,
          },
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves the measurement compatibility refinement", () => {
    const result = goalRevisionSchema.safeParse(
      createMeasurementRevision({
        transition: {
          type: "initial",
          initialState: {
            type: "percentage",
            currentPercentage: 5000,
          },
        },
      }),
    );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected measurement compatibility validation to fail.",
      );
    }

    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "custom",
          path: ["transition", "initialState"],
          message: expect.stringContaining(
            "Measurement state is incompatible",
          ),
        }),
      ]),
    );
  });
});

/* =========================================================
   Milestone measurement revision fixtures
   ========================================================= */

function createMilestoneMeasurementRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    configuration: {
      type: "milestone",
      weightingMode: "equal",
    },

    transition: {
      type: "initial",
      initialState: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    },

    milestoneAllocation: {
      type: "equal",
      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
      ],
    },

    ...overrides,
  });
}

/* =========================================================
   Derived measurement transition integration
   ========================================================= */

describe("goalRevisionSchema: derived measurement transitions", () => {
  it("accepts a compatible derived milestone transition", () => {
    expectValidRevision(
      createMilestoneMeasurementRevision({
        revision: 2,
        previousRevision: 1,
        structuralVersion: 5,

        transition: {
          type: "derived",
          structuralVersion: 5,
        },
      }),
    );
  });

  it("rejects a mismatched derived structural version", () => {
    expectEquivalentRejection(
      createMilestoneMeasurementRevision({
        revision: 2,
        previousRevision: 1,
        structuralVersion: 5,

        transition: {
          type: "derived",
          structuralVersion: 4,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects a derived transition for completion measurement", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "derived",
          structuralVersion: 1,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects a derived transition on the first revision", () => {
    expectEquivalentRejection(
      createMilestoneMeasurementRevision({
        transition: {
          type: "derived",
          structuralVersion: 1,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });
});

/* =========================================================
   Measurement allocation integration
   ========================================================= */

describe("goalRevisionSchema: measurement allocations", () => {
  it("accepts a compatible equal allocation", () => {
    expectValidRevision(
      createMilestoneMeasurementRevision(),
    );
  });

  it("rejects allocation on a completion measurement", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects a missing milestone allocation", () => {
    const document: Record<string, unknown> = {
      ...createMilestoneMeasurementRevision(),
    };

    delete document.milestoneAllocation;

    expectEquivalentRejection(
      document,
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects an allocation weighting mode mismatch", () => {
    expectEquivalentRejection(
      createMilestoneMeasurementRevision({
        milestoneAllocation: {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 5000,
            },
            {
              milestoneId: "milestone-2",
              weight: 5000,
            },
          ],
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects an applicable milestone count mismatch", () => {
    expectEquivalentRejection(
      createMilestoneMeasurementRevision({
        transition: {
          type: "initial",
          initialState: {
            type: "milestone",
            applicableMilestoneCount: 3,
            completedMilestoneCount: 0,
            completedWeight: null,
          },
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects duplicate allocated milestone identifiers", () => {
    expectEquivalentRejection(
      createMilestoneMeasurementRevision({
        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-1",
          ],
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves the applicable milestone count refinement", () => {
    const result = goalRevisionSchema.safeParse(
      createMilestoneMeasurementRevision({
        transition: {
          type: "initial",
          initialState: {
            type: "milestone",
            applicableMilestoneCount: 3,
            completedMilestoneCount: 0,
            completedWeight: null,
          },
        },
      }),
    );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected milestone allocation validation to fail.",
      );
    }

    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "custom",
          path: [
            "transition",
            "initialState",
            "applicableMilestoneCount",
          ],
          message:
            "Applicable milestone count must match the allocation snapshot.",
        }),
      ]),
    );
  });
});

/* =========================================================
   Custom measurement allocation integration
   ========================================================= */

function createCustomMilestoneMeasurementRevision(
  completedWeight = 3000,
): GoalMeasurementRevision {
  return createMilestoneMeasurementRevision({
    configuration: {
      type: "milestone",
      weightingMode: "custom",
    },

    transition: {
      type: "initial",
      initialState: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight,
      },
    },

    milestoneAllocation: {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: 3000,
        },
        {
          milestoneId: "milestone-2",
          weight: 7000,
        },
      ],
    },
  });
}

describe("goalRevisionSchema: custom measurement allocations", () => {
  it.each([
    3000,
    7000,
  ])("accepts feasible completed weight %s", (weight) => {
    expectValidRevision(
      createCustomMilestoneMeasurementRevision(
        weight,
      ),
    );
  });

  it.each([
    1000,
    2000,
    8000,
    9000,
  ])("rejects completed weight outside feasible bounds %s", (weight) => {
    expectEquivalentRejection(
      createCustomMilestoneMeasurementRevision(
        weight,
      ),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves the completed weight feasibility refinement", () => {
    const result = goalRevisionSchema.safeParse(
      createCustomMilestoneMeasurementRevision(
        1000,
      ),
    );

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error(
        "Expected completed weight validation to fail.",
      );
    }

    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "custom",
          path: [
            "transition",
            "initialState",
            "completedWeight",
          ],
          message:
            "Completed weight is impossible for the declared number of completed milestones.",
        }),
      ]),
    );
  });
});

/* =========================================================
   Combined measurement integration failures
   ========================================================= */

describe("goalRevisionSchema: combined measurement failures", () => {
  it("preserves version and configuration failures", () => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),
        structuralVersion: 0,
        historyVersion: -1,
        configuration: null,
      },
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves sequence and transition failures", () => {
    expectEquivalentRejection(
      createMeasurementRevision({
        revision: 5,
        previousRevision: 2,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves derived version and allocation failures", () => {
    expectEquivalentRejection(
      createMilestoneMeasurementRevision({
        revision: 2,
        previousRevision: 1,
        structuralVersion: 5,

        transition: {
          type: "derived",
          structuralVersion: 4,
        },

        milestoneAllocation: undefined,
      }),
      goalMeasurementRevisionSchema,
    );
  });

  it("preserves strict object and measurement failures", () => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),
        configuration: null,
        unexpectedProperty: true,
      },
      goalMeasurementRevisionSchema,
    );
  });
});

/* =========================================================
   Planning revision integration
   ========================================================= */

describe("goalRevisionSchema: planning integration", () => {
  it("rejects a missing planning configuration", () => {
    const document: Record<string, unknown> = {
      ...createPlanningRevision(),
    };

    delete document.configuration;

    expectEquivalentRejection(
      document,
      goalPlanningRevisionSchema,
    );
  });

  it.each([
    null,
    undefined,
    true,
    false,
    123,
    "",
    [],
    {},
  ])("rejects malformed planning configuration %#", (configuration) => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),
        configuration,
      },
      goalPlanningRevisionSchema,
    );
  });

  it.each([
    null,
    undefined,
    true,
    false,
    123,
    "",
    "unknown",
    "OPEN_ENDED",
    "open-ended",
    "measurement",
    "configuration",
    "structure",
  ])("rejects invalid planning discriminator %#", (type) => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration: {
          type,
          linearPacingEnabled: false,
        },
      },
      goalPlanningRevisionSchema,
    );
  });
});

/* =========================================================
   Open-ended planning integration
   ========================================================= */

describe("goalRevisionSchema: open-ended planning", () => {
  it("accepts open-ended planning without pacing", () => {
    expectValidRevision(
      createPlanningRevision(),
    );
  });

  it("accepts open-ended planning with valid dates", () => {
    expectValidRevision(
      createPlanningRevision({
        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          plannedStartDate: "2026-12-01",
          targetDate: "2026-12-31",
        },
      }),
    );
  });

  it("accepts linear pacing with a defined planning interval", () => {
    expectValidRevision(
      createPlanningRevision({
        configuration: {
          type: "open_ended",
          linearPacingEnabled: true,
          plannedStartDate: "2026-12-01",
          targetDate: "2026-12-31",
        },
      }),
    );
  });

  it("rejects a missing pacing configuration", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration: {
          type: "open_ended",
        },
      },
      goalPlanningRevisionSchema,
    );
  });

  it.each([
    null,
    undefined,
    0,
    1,
    "true",
    "false",
    [],
    {},
  ])("rejects invalid pacing value %#", (linearPacingEnabled) => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration: {
          type: "open_ended",
          linearPacingEnabled,
        },
      },
      goalPlanningRevisionSchema,
    );
  });

  it("rejects unknown open-ended planning properties", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          unexpectedProperty: true,
        },
      },
      goalPlanningRevisionSchema,
    );
  });
});

/* =========================================================
   Open-ended planning date integration
   ========================================================= */

describe.each([
  "plannedStartDate",
  "targetDate",
])(
  "goalRevisionSchema: planning %s integration",
  (field) => {
    it.each([
      "",
      "invalid",
      "2026-02-30",
      "2026-13-01",
      "2026-00-01",
      "2026-12-32",
      "2026-12-08T09:00:00.000Z",
      null,
      123,
      true,
    ])("rejects invalid planning date %#", (value) => {
      expectEquivalentRejection(
        {
          ...createPlanningRevision(),

          configuration: {
            type: "open_ended",
            linearPacingEnabled: false,
            [field]: value,
          },
        },
        goalPlanningRevisionSchema,
      );
    });
  },
);

describe("goalRevisionSchema: planning date consistency", () => {
  it("rejects a target date preceding the planned start date", () => {
    expectEquivalentRejection(
      createPlanningRevision({
        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          plannedStartDate: "2026-12-31",
          targetDate: "2026-12-01",
        },
      }),
      goalPlanningRevisionSchema,
    );
  });

  it("preserves historical planning dates", () => {
    expectValidRevision(
      createPlanningRevision({
        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          plannedStartDate: "2020-01-01",
          targetDate: "2020-12-31",
        },
      }),
    );
  });

  it("preserves future planning dates", () => {
    expectValidRevision(
      createPlanningRevision({
        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          plannedStartDate: "2030-01-01",
          targetDate: "2030-12-31",
        },
      }),
    );
  });
});

/* =========================================================
   Bounded planning integration
   ========================================================= */

describe.each([
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "annual",
  "multi_year",
  "custom",
])(
  "goalRevisionSchema: %s planning integration",
  (type) => {
    it("rejects an incomplete bounded configuration", () => {
      expectEquivalentRejection(
        {
          ...createPlanningRevision(),

          configuration: {
            type,
          },
        },
        goalPlanningRevisionSchema,
      );
    });

    it("rejects invalid bounded planning dates", () => {
      expectEquivalentRejection(
        {
          ...createPlanningRevision(),

          configuration: {
            type,
            periodStartDate: "invalid",
            periodEndDate: "invalid",
          },
        },
        goalPlanningRevisionSchema,
      );
    });

    it("rejects unsupported bounded planning properties", () => {
      expectEquivalentRejection(
        {
          ...createPlanningRevision(),

          configuration: {
            type,
            periodStartDate: "2026-12-01",
            periodEndDate: "2026-12-31",
            unexpectedProperty: true,
          },
        },
        goalPlanningRevisionSchema,
      );
    });
  },
);

/* =========================================================
   Independent historical planning revisions
   ========================================================= */

describe("goalRevisionSchema: independent planning history", () => {
  it("accepts a subsequent planning revision", () => {
    expectValidRevision(
      createPlanningRevision({
        revision: 10,
        previousRevision: 9,
      }),
    );
  });

  it("accepts the maximum safe revision number", () => {
    expectValidRevision(
      createPlanningRevision({
        revision: Number.MAX_SAFE_INTEGER,
        previousRevision:
          Number.MAX_SAFE_INTEGER - 1,
      }),
    );
  });

  it("does not require a predecessor document to be loaded", () => {
    expectValidRevision(
      createPlanningRevision({
        revision: 100,
        previousRevision: 99,
      }),
    );
  });

  it("accepts independently configured historical planning revisions", () => {
    const first = createPlanningRevision({
      id: "planning-1",

      configuration: {
        type: "open_ended",
        linearPacingEnabled: false,
      },
    });

    const second = createPlanningRevision({
      id: "planning-2",
      revision: 2,
      previousRevision: 1,

      configuration: {
        type: "open_ended",
        linearPacingEnabled: true,
        plannedStartDate: "2026-12-01",
        targetDate: "2026-12-31",
      },
    });

    expectValidRevision(first);
    expectValidRevision(second);
    expectValidRevision(first);
  });
});

/* =========================================================
   Combined planning integration failures
   ========================================================= */

describe("goalRevisionSchema: combined planning failures", () => {
  it("preserves sequence and planning configuration failures", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),
        revision: 5,
        previousRevision: 2,

        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          plannedStartDate: "2026-12-31",
          targetDate: "2026-12-01",
        },
      },
      goalPlanningRevisionSchema,
    );
  });

  it("preserves metadata and planning failures", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),
        userId: "",
        goalId: "",

        configuration: {
          type: "open_ended",
          linearPacingEnabled: null,
        },
      },
      goalPlanningRevisionSchema,
    );
  });

  it("preserves nested strict property failures", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          unexpectedProperty: true,
        },

        unexpectedRootProperty: true,
      },
      goalPlanningRevisionSchema,
    );
  });

  it("preserves multiple invalid planning date diagnostics", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration: {
          type: "open_ended",
          linearPacingEnabled: false,
          plannedStartDate: "invalid-start",
          targetDate: "invalid-target",
        },
      },
      goalPlanningRevisionSchema,
    );
  });
});

/* =========================================================
   Structural revision fixtures
   ========================================================= */

function createPopulatedStructuralRevision(
  overrides: Partial<GoalStructuralRevision> = {},
): GoalStructuralRevision {
  return createStructuralRevision({
    milestones: [
      {
        milestoneId: "milestone-1",
        dependencyIds: [],
        isApplicable: true,
        isArchived: false,
      },
      {
        milestoneId: "milestone-2",
        dependencyIds: ["milestone-1"],
        isApplicable: true,
        isArchived: false,
      },
    ],

    actions: [
      {
        actionId: "action-1",
        milestoneId: "milestone-1",
        isRequired: true,
        isApplicable: true,
        isArchived: false,
      },
      {
        actionId: "action-2",
        milestoneId: null,
        isRequired: false,
        isApplicable: true,
        isArchived: false,
      },
    ],

    ...overrides,
  });
}

/* =========================================================
   Structural revision integration
   ========================================================= */

describe("goalRevisionSchema: structural integration", () => {
  it("accepts an empty structural snapshot", () => {
    expectValidRevision(
      createStructuralRevision(),
    );
  });

  it("accepts a populated structural snapshot", () => {
    expectValidRevision(
      createPopulatedStructuralRevision(),
    );
  });

  it.each([
    "structuralVersion",
    "milestones",
    "actions",
  ])("rejects a missing %s property", (field) => {
    const document: Record<string, unknown> = {
      ...createStructuralRevision(),
    };

    delete document[field];

    expectEquivalentRejection(
      document,
      goalStructuralRevisionSchema,
    );
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
  ])("rejects invalid structural version %#", (structuralVersion) => {
    expectEquivalentRejection(
      {
        ...createStructuralRevision(),
        structuralVersion,
      },
      goalStructuralRevisionSchema,
    );
  });
});

/* =========================================================
   Structural collection integration
   ========================================================= */

describe.each([
  "milestones",
  "actions",
])(
  "goalRevisionSchema: structural %s collection",
  (field) => {
    it.each([
      null,
      undefined,
      true,
      false,
      123,
      "",
      {},
    ])("rejects malformed collection %#", (value) => {
      expectEquivalentRejection(
        {
          ...createStructuralRevision(),
          [field]: value,
        },
        goalStructuralRevisionSchema,
      );
    });

    it.each([
      null,
      undefined,
      true,
      false,
      123,
      "",
      {},
    ])("rejects malformed collection entry %#", (value) => {
      expectEquivalentRejection(
        {
          ...createStructuralRevision(),
          [field]: [value],
        },
        goalStructuralRevisionSchema,
      );
    });
  },
);

/* =========================================================
   Milestone identity integration
   ========================================================= */

describe("goalRevisionSchema: milestone identities", () => {
  it("rejects duplicate milestone identifiers", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          ...revision.milestones,
          revision.milestones[0],
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it.each([
    "",
    null,
    undefined,
    123,
    false,
  ])("rejects invalid milestone identifier %#", (milestoneId) => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            milestoneId,
          },
        ],

        actions: [],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects unknown milestone properties", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            unexpectedProperty: true,
          },
          revision.milestones[1],
        ],
      },
      goalStructuralRevisionSchema,
    );
  });
});

/* =========================================================
   Milestone dependency integration
   ========================================================= */

describe("goalRevisionSchema: milestone dependencies", () => {
  it("accepts an acyclic dependency graph", () => {
    expectValidRevision(
      createPopulatedStructuralRevision(),
    );
  });

  it("accepts dependencies regardless of array ordering", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectValidRevision({
      ...revision,

      milestones: [
        ...revision.milestones,
      ].reverse(),
    });
  });

  it("rejects a missing dependency target", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          revision.milestones[0],
          {
            ...revision.milestones[1],
            dependencyIds: ["missing-milestone"],
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects a self-referencing dependency", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            dependencyIds: ["milestone-1"],
          },
          revision.milestones[1],
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects duplicate dependencies", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          revision.milestones[0],
          {
            ...revision.milestones[1],

            dependencyIds: [
              "milestone-1",
              "milestone-1",
            ],
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects a two-milestone dependency cycle", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            dependencyIds: ["milestone-2"],
          },
          {
            ...revision.milestones[1],
            dependencyIds: ["milestone-1"],
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects a three-milestone dependency cycle", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            dependencyIds: ["milestone-3"],
          },
          revision.milestones[1],
          {
            milestoneId: "milestone-3",
            dependencyIds: ["milestone-2"],
            isApplicable: true,
            isArchived: false,
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it.each([
    null,
    undefined,
    "",
    123,
    {},
    true,
  ])("rejects malformed dependency collection %#", (dependencyIds) => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            dependencyIds,
          },
          revision.milestones[1],
        ],
      },
      goalStructuralRevisionSchema,
    );
  });
});

/* =========================================================
   Action identity and relationship integration
   ========================================================= */

describe("goalRevisionSchema: structural actions", () => {
  it("accepts milestone-linked actions", () => {
    expectValidRevision(
      createPopulatedStructuralRevision(),
    );
  });

  it("accepts standalone actions", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectValidRevision({
      ...revision,
      milestones: [],
      actions: [revision.actions[1]],
    });
  });

  it("rejects duplicate action identifiers", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        actions: [
          ...revision.actions,
          revision.actions[0],
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects an action with a missing parent milestone", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        actions: [
          {
            ...revision.actions[0],
            milestoneId: "missing-milestone",
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects a missing action parent property", () => {
    const revision =
      createPopulatedStructuralRevision();

    const action: Record<string, unknown> = {
      ...revision.actions[0],
    };

    delete action.milestoneId;

    expectEquivalentRejection(
      {
        ...revision,
        actions: [action],
      },
      goalStructuralRevisionSchema,
    );
  });

  it.each([
    "",
    null,
    undefined,
    123,
    false,
  ])("rejects invalid action identifier %#", (actionId) => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        actions: [
          {
            ...revision.actions[0],
            actionId,
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("rejects unknown action properties", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        actions: [
          {
            ...revision.actions[0],
            unexpectedProperty: true,
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });
});

/* =========================================================
   Structural flag integration
   ========================================================= */

describe.each([
  "isApplicable",
  "isArchived",
])(
  "goalRevisionSchema: milestone %s integration",
  (field) => {
    it.each([
      null,
      undefined,
      0,
      1,
      "true",
      "false",
    ])("rejects invalid flag %#", (value) => {
      const revision =
        createPopulatedStructuralRevision();

      expectEquivalentRejection(
        {
          ...revision,

          milestones: [
            {
              ...revision.milestones[0],
              [field]: value,
            },
            revision.milestones[1],
          ],
        },
        goalStructuralRevisionSchema,
      );
    });
  },
);

describe.each([
  "isRequired",
  "isApplicable",
  "isArchived",
])(
  "goalRevisionSchema: action %s integration",
  (field) => {
    it.each([
      null,
      undefined,
      0,
      1,
      "true",
      "false",
    ])("rejects invalid flag %#", (value) => {
      const revision =
        createPopulatedStructuralRevision();

      expectEquivalentRejection(
        {
          ...revision,

          actions: [
            {
              ...revision.actions[0],
              [field]: value,
            },
          ],
        },
        goalStructuralRevisionSchema,
      );
    });
  },
);

/* =========================================================
   Historical archival and applicability integration
   ========================================================= */

describe("goalRevisionSchema: historical structural flags", () => {
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])(
    "preserves milestone applicability %s and archival %s",
    (isApplicable, isArchived) => {
      const revision =
        createPopulatedStructuralRevision();

      expectValidRevision({
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            isApplicable,
            isArchived,
          },
          revision.milestones[1],
        ],
      });
    },
  );

  it.each([
    [true, true, true],
    [true, true, false],
    [true, false, true],
    [true, false, false],
    [false, true, true],
    [false, true, false],
    [false, false, true],
    [false, false, false],
  ])(
    "preserves action required %s, applicable %s, archived %s",
    (isRequired, isApplicable, isArchived) => {
      const revision =
        createPopulatedStructuralRevision();

      expectValidRevision({
        ...revision,

        actions: [
          {
            ...revision.actions[0],
            isRequired,
            isApplicable,
            isArchived,
          },
        ],
      });
    },
  );

  it("preserves references to archived milestones", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectValidRevision({
      ...revision,

      milestones: [
        {
          ...revision.milestones[0],
          isArchived: true,
        },
        revision.milestones[1],
      ],
    });
  });
});

/* =========================================================
   Structural allocation integration
   ========================================================= */

describe("goalRevisionSchema: structural allocations", () => {
  it("accepts a structural revision without allocation", () => {
    expectValidRevision(
      createPopulatedStructuralRevision(),
    );
  });

  it("accepts matching equal allocation membership", () => {
    expectValidRevision(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
          ],
        },
      }),
    );
  });

  it("accepts matching custom allocation membership", () => {
    expectValidRevision(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",
              weight: 3000,
            },
            {
              milestoneId: "milestone-2",
              weight: 7000,
            },
          ],
        },
      }),
    );
  });

  it("rejects missing applicable milestone membership", () => {
    expectEquivalentRejection(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
      goalStructuralRevisionSchema,
    );
  });

  it("rejects unknown allocated milestone identifiers", () => {
    expectEquivalentRejection(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "missing-milestone",
          ],
        },
      }),
      goalStructuralRevisionSchema,
    );
  });

  it("rejects duplicate allocated milestone identifiers", () => {
    expectEquivalentRejection(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "milestone-1",
          ],
        },
      }),
      goalStructuralRevisionSchema,
    );
  });

  it("rejects an allocated inapplicable milestone", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            isApplicable: false,
          },
          revision.milestones[1],
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
          ],
        },
      },
      goalStructuralRevisionSchema,
    );
  });

  it("accepts an allocated archived but applicable milestone", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectValidRevision({
      ...revision,

      milestones: [
        {
          ...revision.milestones[0],
          isArchived: true,
          isApplicable: true,
        },
        revision.milestones[1],
      ],

      milestoneAllocation: {
        type: "equal",

        applicableMilestoneIds: [
          "milestone-1",
          "milestone-2",
        ],
      },
    });
  });

  it("accepts allocation excluding an inapplicable milestone", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectValidRevision({
      ...revision,

      milestones: [
        {
          ...revision.milestones[0],
          isApplicable: false,
        },
        revision.milestones[1],
      ],

      milestoneAllocation: {
        type: "equal",

        applicableMilestoneIds: [
          "milestone-2",
        ],
      },
    });
  });

  it("rejects invalid custom allocation weight totals", () => {
    expectEquivalentRejection(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",
              weight: 3000,
            },
            {
              milestoneId: "milestone-2",
              weight: 3000,
            },
          ],
        },
      }),
      goalStructuralRevisionSchema,
    );
  });
});

/* =========================================================
   Independent structural version integration
   ========================================================= */

describe("goalRevisionSchema: independent structural versions", () => {
  it("accepts a structural version above the revision number", () => {
    expectValidRevision(
      createPopulatedStructuralRevision({
        revision: 2,
        previousRevision: 1,
        structuralVersion: 10,
      }),
    );
  });

  it("accepts a structural version below the revision number", () => {
    expectValidRevision(
      createPopulatedStructuralRevision({
        revision: 10,
        previousRevision: 9,
        structuralVersion: 2,
      }),
    );
  });

  it("accepts the maximum safe structural version", () => {
    expectValidRevision(
      createPopulatedStructuralRevision({
        structuralVersion: Number.MAX_SAFE_INTEGER,
      }),
    );
  });
});

/* =========================================================
   Combined structural integration failures
   ========================================================= */

describe("goalRevisionSchema: combined structural failures", () => {
  it("preserves sequence and dependency diagnostics", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,
        revision: 5,
        previousRevision: 2,

        milestones: [
          {
            ...revision.milestones[0],
            dependencyIds: ["missing-milestone"],
          },
          revision.milestones[1],
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("preserves dependency and action relationship diagnostics", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          {
            ...revision.milestones[0],
            dependencyIds: ["missing-milestone"],
          },
          revision.milestones[1],
        ],

        actions: [
          {
            ...revision.actions[0],
            milestoneId: "missing-parent",
          },
        ],
      },
      goalStructuralRevisionSchema,
    );
  });

  it("preserves structural integrity and allocation diagnostics", () => {
    const revision =
      createPopulatedStructuralRevision();

    expectEquivalentRejection(
      {
        ...revision,

        milestones: [
          ...revision.milestones,
          revision.milestones[0],
        ],

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      },
      goalStructuralRevisionSchema,
    );
  });

  it("preserves strict object and structural diagnostics", () => {
    expectEquivalentRejection(
      {
        ...createStructuralRevision(),
        structuralVersion: 0,
        unexpectedProperty: true,
      },
      goalStructuralRevisionSchema,
    );
  });
});

/* =========================================================
   Cross-type contamination fixtures
   ========================================================= */

const revisionSpecificPayloads = [
  {
    type: "configuration" as const,

    payload: {
      title: "Learn guitar",
      measurementRevision: 1,
      planningRevision: 1,
      structuralVersion: 1,

      associations: {
        visionIds: [],
        valueIds: [],
        aspirationIds: [],
        tags: [],
      },
    },
  },
  {
    type: "measurement" as const,

    payload: {
      configuration: {
        type: "completion",
      },

      transition: {
        type: "initial",

        initialState: {
          type: "completion",
          isComplete: false,
        },
      },

      structuralVersion: 1,
      historyVersion: 1,
    },
  },
  {
    type: "planning" as const,

    payload: {
      configuration: {
        type: "open_ended",
        linearPacingEnabled: false,
      },
    },
  },
  {
    type: "structure" as const,

    payload: {
      structuralVersion: 1,
      milestones: [],
      actions: [],
    },
  },
];

/* =========================================================
   Revision discriminator substitution
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type discriminator substitution",
  ({ type, create }) => {
    const incompatibleTypes =
      revisionIntegrationCases.filter(
        (candidate) => candidate.type !== type,
      );

    it.each(incompatibleTypes)(
      "rejects substitution with the $type discriminator",
      ({ type: substitutedType, schema }) => {
        expectEquivalentRejection(
          {
            ...create(),
            type: substitutedType,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Cross-type payload contamination
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type payload contamination",
  ({ type, create, schema }) => {
    const incompatiblePayloads =
      revisionSpecificPayloads.filter(
        (candidate) => candidate.type !== type,
      );

    it.each(incompatiblePayloads)(
      "rejects contamination with a $type payload",
      ({ payload }) => {
        expectEquivalentRejection(
          {
            ...create(),
            ...payload,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Configuration-specific property isolation
   ========================================================= */

describe.each(
  revisionIntegrationCases.filter(
    ({ type }) => type !== "configuration",
  ),
)(
  "goalRevisionSchema: configuration property isolation from $type",
  ({ create, schema }) => {
    it.each([
      ["title", "Learn guitar"],
      ["measurementRevision", 1],
      ["planningRevision", 1],
      [
        "associations",
        {
          visionIds: [],
          valueIds: [],
          aspirationIds: [],
          tags: [],
        },
      ],
    ] as const)(
      "rejects configuration-specific property %s",
      (field, value) => {
        expectEquivalentRejection(
          {
            ...create(),
            [field]: value,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Measurement-specific property isolation
   ========================================================= */

describe.each(
  revisionIntegrationCases.filter(
    ({ type }) => type !== "measurement",
  ),
)(
  "goalRevisionSchema: measurement property isolation from $type",
  ({ create, schema }) => {
    it.each([
      [
        "transition",
        {
          type: "initial",

          initialState: {
            type: "completion",
            isComplete: false,
          },
        },
      ],
      ["historyVersion", 1],
    ] as const)(
      "rejects measurement-specific property %s",
      (field, value) => {
        expectEquivalentRejection(
          {
            ...create(),
            [field]: value,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Structural-specific property isolation
   ========================================================= */

describe.each(
  revisionIntegrationCases.filter(
    ({ type }) => type !== "structure",
  ),
)(
  "goalRevisionSchema: structural property isolation from $type",
  ({ create, schema }) => {
    it.each([
      ["milestones", []],
      ["actions", []],
    ] as const)(
      "rejects structural-specific property %s",
      (field, value) => {
        expectEquivalentRejection(
          {
            ...create(),
            [field]: value,
          },
          schema,
        );
      },
    );
  },
);

/* =========================================================
   Nested configuration discriminator isolation
   ========================================================= */

describe("goalRevisionSchema: nested discriminator isolation", () => {
  it("rejects planning configuration in a measurement revision", () => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),

        configuration:
          createPlanningRevision().configuration,
      },
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects measurement configuration in a planning revision", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration:
          createMeasurementRevision().configuration,
      },
      goalPlanningRevisionSchema,
    );
  });

  it("rejects a measurement transition as measurement configuration", () => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),

        configuration:
          createMeasurementRevision().transition,
      },
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects a measurement configuration as a transition", () => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),

        transition:
          createMeasurementRevision().configuration,
      },
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects a complete planning revision as nested configuration", () => {
    expectEquivalentRejection(
      {
        ...createMeasurementRevision(),

        configuration:
          createPlanningRevision(),
      },
      goalMeasurementRevisionSchema,
    );
  });

  it("rejects a complete measurement revision as nested configuration", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        configuration:
          createMeasurementRevision(),
      },
      goalPlanningRevisionSchema,
    );
  });
});

/* =========================================================
   Shared property eligibility
   ========================================================= */

describe("goalRevisionSchema: shared property eligibility", () => {
  it("accepts structuralVersion on configuration revisions", () => {
    expectValidRevision(
      createConfigurationRevision({
        structuralVersion: 10,
      }),
    );
  });

  it("accepts structuralVersion on measurement revisions", () => {
    expectValidRevision(
      createMeasurementRevision({
        structuralVersion: 10,
      }),
    );
  });

  it("accepts structuralVersion on structural revisions", () => {
    expectValidRevision(
      createStructuralRevision({
        structuralVersion: 10,
      }),
    );
  });

  it("rejects structuralVersion on planning revisions", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),
        structuralVersion: 10,
      },
      goalPlanningRevisionSchema,
    );
  });

  it("accepts milestoneAllocation on eligible measurement revisions", () => {
    expectValidRevision(
      createMilestoneMeasurementRevision(),
    );
  });

  it("accepts milestoneAllocation on structural revisions", () => {
    expectValidRevision(
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
          ],
        },
      }),
    );
  });

  it("rejects milestoneAllocation on configuration revisions", () => {
    expectEquivalentRejection(
      {
        ...createConfigurationRevision(),

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      },
      goalConfigurationRevisionSchema,
    );
  });

  it("rejects milestoneAllocation on planning revisions", () => {
    expectEquivalentRejection(
      {
        ...createPlanningRevision(),

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      },
      goalPlanningRevisionSchema,
    );
  });
});

/* =========================================================
   Mixed historical document contamination
   ========================================================= */

describe.each(revisionIntegrationCases)(
  "goalRevisionSchema: $type mixed historical documents",
  ({ create, schema }) => {
    it("rejects a progress record revision discriminator", () => {
      expectEquivalentRejection(
        {
          ...create(),
          revisionType: "original",
        },
        schema,
      );
    });

    it("rejects a progress record identifier", () => {
      expectEquivalentRejection(
        {
          ...create(),
          recordId: "record-1",
        },
        schema,
      );
    });

    it("rejects a progress record operation", () => {
      expectEquivalentRejection(
        {
          ...create(),

          operation: {
            type: "set_value",
            value: 100,
          },
        },
        schema,
      );
    });

    it("rejects a progress record status", () => {
      expectEquivalentRejection(
        {
          ...create(),
          status: "effective",
        },
        schema,
      );
    });

    it("rejects a document combining every revision payload", () => {
      const combinedPayload =
        Object.assign(
          {},
          ...revisionSpecificPayloads.map(
            ({ payload }) => payload,
          ),
        );

      expectEquivalentRejection(
        {
          ...create(),
          ...combinedPayload,
        },
        schema,
      );
    });
  },
);

/* =========================================================
   Historical immutability helpers
   ========================================================= */

function deepFreezeRevision<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreezeRevision(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Historical validation fixtures
   ========================================================= */

const historicalRevisionCases = [
  {
    type: "configuration" as const,

    create: () =>
      createConfigurationRevision({
        associations: {
          categoryId: "category-1",
          visionIds: ["vision-1"],
          valueIds: ["value-1"],
          aspirationIds: ["aspiration-1"],
          tags: ["learning", "music"],
        },
      }),
  },
  {
    type: "measurement" as const,

    create: () =>
      createCustomMilestoneMeasurementRevision(),
  },
  {
    type: "planning" as const,

    create: () =>
      createPlanningRevision({
        configuration: {
          type: "open_ended",
          linearPacingEnabled: true,
          plannedStartDate: "2026-12-01",
          targetDate: "2026-12-31",
        },
      }),
  },
  {
    type: "structure" as const,

    create: () =>
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
          ],
        },
      }),
  },
];

/* =========================================================
   Input immutability
   ========================================================= */

describe.each(historicalRevisionCases)(
  "goalRevisionSchema: $type input immutability",
  ({ create }) => {
    it("does not mutate the input during successful validation", () => {
      const revision = create();

      const original =
        structuredClone(revision);

      goalRevisionSchema.parse(revision);

      expect(revision).toEqual(original);
    });

    it("does not mutate the input during failed validation", () => {
      const revision = {
        ...create(),
        revision: 5,
        previousRevision: 2,
      };

      const original =
        structuredClone(revision);

      expectInvalidRevision(revision);

      expect(revision).toEqual(original);
    });

    it("accepts deeply frozen historical documents", () => {
      const revision =
        deepFreezeRevision(create());

      expectValidRevision(revision);
    });

    it("rejects deeply frozen invalid documents without throwing", () => {
      const revision =
        deepFreezeRevision({
          ...create(),
          revision: 0,
        });

      expectInvalidRevision(revision);
    });

    it("returns an independent parsed document", () => {
      const revision = create();

      const parsed =
        goalRevisionSchema.parse(revision);

      expect(parsed).toEqual(revision);
      expect(parsed).not.toBe(revision);
    });

    it("does not mutate the input when parsed metadata changes", () => {
      const revision = create();

      const original =
        structuredClone(revision);

      const parsed =
        goalRevisionSchema.parse(revision);

      parsed.id = "modified-revision";
      parsed.goalId = "modified-goal";
      parsed.userId = "modified-user";

      expect(revision).toEqual(original);
    });

    it("does not retain changes to previously parsed output", () => {
      const revision = create();

      const first =
        goalRevisionSchema.parse(revision);

      first.id = "modified-revision";

      const second =
        goalRevisionSchema.parse(revision);

      expect(second).toEqual(revision);
      expect(second.id).not.toBe(first.id);
    });
  },
);

/* =========================================================
   Nested configuration isolation
   ========================================================= */

describe("goalRevisionSchema: nested configuration immutability", () => {
  it("returns independent configuration associations", () => {
    const revision =
      createConfigurationRevision();

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "configuration") {
      throw new Error(
        "Expected a configuration revision.",
      );
    }

    expect(parsed.associations)
      .not.toBe(revision.associations);

    expect(parsed.associations.tags)
      .not.toBe(revision.associations.tags);
  });

  it("isolates mutations to parsed association arrays", () => {
    const revision =
      createConfigurationRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "configuration") {
      throw new Error(
        "Expected a configuration revision.",
      );
    }

    parsed.associations.visionIds.push(
      "modified-vision",
    );

    parsed.associations.valueIds.push(
      "modified-value",
    );

    parsed.associations.aspirationIds.push(
      "modified-aspiration",
    );

    parsed.associations.tags.push(
      "modified-tag",
    );

    expect(revision).toEqual(original);
  });
});

/* =========================================================
   Nested measurement isolation
   ========================================================= */

describe("goalRevisionSchema: nested measurement immutability", () => {
  it("returns independent measurement configuration and transition objects", () => {
    const revision =
      createMeasurementRevision();

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "measurement") {
      throw new Error(
        "Expected a measurement revision.",
      );
    }

    expect(parsed.configuration)
      .not.toBe(revision.configuration);

    expect(parsed.transition)
      .not.toBe(revision.transition);
  });

  it("isolates mutations to parsed initial measurement state", () => {
    const revision =
      createMeasurementRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (
      parsed.type !== "measurement" ||
      parsed.transition.type !== "initial" ||
      parsed.transition.initialState.type !== "completion"
    ) {
      throw new Error(
        "Expected an initial completion measurement.",
      );
    }

    parsed.transition.initialState.isComplete =
      true;

    expect(revision).toEqual(original);
  });

  it("isolates mutations to equal milestone allocations", () => {
    const revision =
      createMilestoneMeasurementRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (
      parsed.type !== "measurement" ||
      parsed.milestoneAllocation?.type !== "equal"
    ) {
      throw new Error(
        "Expected an equal measurement allocation.",
      );
    }

    parsed.milestoneAllocation
      .applicableMilestoneIds
      .push("modified-milestone");

    expect(revision).toEqual(original);
  });

  it("isolates mutations to custom milestone weights", () => {
    const revision =
      createCustomMilestoneMeasurementRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (
      parsed.type !== "measurement" ||
      parsed.milestoneAllocation?.type !== "custom"
    ) {
      throw new Error(
        "Expected a custom measurement allocation.",
      );
    }

    parsed.milestoneAllocation.weights[0].weight =
      1000;

    expect(revision).toEqual(original);
  });
});

/* =========================================================
   Nested planning isolation
   ========================================================= */

describe("goalRevisionSchema: nested planning immutability", () => {
  it("returns an independent planning configuration", () => {
    const revision =
      createPlanningRevision();

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "planning") {
      throw new Error(
        "Expected a planning revision.",
      );
    }

    expect(parsed.configuration)
      .not.toBe(revision.configuration);
  });

  it("isolates mutations to parsed planning configuration", () => {
    const revision =
      createPlanningRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (
      parsed.type !== "planning" ||
      parsed.configuration.type !== "open_ended"
    ) {
      throw new Error(
        "Expected open-ended planning.",
      );
    }

    parsed.configuration.linearPacingEnabled =
      true;

    parsed.configuration.plannedStartDate =
      "2030-01-01";

    parsed.configuration.targetDate =
      "2030-12-31";

    expect(revision).toEqual(original);
  });
});

/* =========================================================
   Nested structural isolation
   ========================================================= */

describe("goalRevisionSchema: nested structural immutability", () => {
  it("returns independent milestone and action collections", () => {
    const revision =
      createPopulatedStructuralRevision();

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "structure") {
      throw new Error(
        "Expected a structural revision.",
      );
    }

    expect(parsed.milestones)
      .not.toBe(revision.milestones);

    expect(parsed.actions)
      .not.toBe(revision.actions);

    expect(parsed.milestones[0])
      .not.toBe(revision.milestones[0]);

    expect(parsed.actions[0])
      .not.toBe(revision.actions[0]);
  });

  it("isolates mutations to parsed milestone dependencies", () => {
    const revision =
      createPopulatedStructuralRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "structure") {
      throw new Error(
        "Expected a structural revision.",
      );
    }

    parsed.milestones[1].dependencyIds.push(
      "modified-dependency",
    );

    expect(revision).toEqual(original);
  });

  it("isolates mutations to parsed structural flags", () => {
    const revision =
      createPopulatedStructuralRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "structure") {
      throw new Error(
        "Expected a structural revision.",
      );
    }

    parsed.milestones[0].isArchived = true;
    parsed.milestones[0].isApplicable = false;

    parsed.actions[0].isRequired = false;
    parsed.actions[0].isArchived = true;
    parsed.actions[0].isApplicable = false;

    expect(revision).toEqual(original);
  });

  it("isolates mutations to parsed action relationships", () => {
    const revision =
      createPopulatedStructuralRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (parsed.type !== "structure") {
      throw new Error(
        "Expected a structural revision.",
      );
    }

    parsed.actions[0].milestoneId =
      "modified-parent";

    expect(revision).toEqual(original);
  });

  it("isolates mutations to parsed structural allocation", () => {
    const revision =
      createPopulatedStructuralRevision({
        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
          ],
        },
      });

    const original =
      structuredClone(revision);

    const parsed =
      goalRevisionSchema.parse(revision);

    if (
      parsed.type !== "structure" ||
      parsed.milestoneAllocation?.type !== "equal"
    ) {
      throw new Error(
        "Expected an equal structural allocation.",
      );
    }

    parsed.milestoneAllocation
      .applicableMilestoneIds
      .push("modified-milestone");

    expect(revision).toEqual(original);
  });
});

/* =========================================================
   Deterministic historical validation
   ========================================================= */

describe.each(historicalRevisionCases)(
  "goalRevisionSchema: $type deterministic validation",
  ({ create }) => {
    it("produces equivalent results across repeated successful validation", () => {
      const revision = create();

      const first =
        goalRevisionSchema.parse(revision);

      for (let index = 0; index < 10; index++) {
        expect(
          goalRevisionSchema.parse(revision),
        ).toEqual(first);
      }
    });

    it("produces equivalent diagnostics across repeated failed validation", () => {
      const revision = {
        ...create(),
        revision: 5,
        previousRevision: 2,
      };

      const first =
        goalRevisionSchema.safeParse(revision);

      expect(first.success).toBe(false);

      if (first.success) {
        throw new Error(
          "Expected historical validation to fail.",
        );
      }

      for (let index = 0; index < 10; index++) {
        const result =
          goalRevisionSchema.safeParse(revision);

        expect(result.success).toBe(false);

        if (result.success) {
          throw new Error(
            "Expected repeated validation to fail.",
          );
        }

        expect(result.error.issues)
          .toEqual(first.error.issues);
      }
    });

    it("accepts a valid document after rejecting an invalid document", () => {
      const revision = create();

      expectInvalidRevision({
        ...revision,
        revision: 0,
      });

      expectValidRevision(revision);
    });

    it("rejects an invalid document after accepting a valid document", () => {
      const revision = create();

      expectValidRevision(revision);

      expectInvalidRevision({
        ...revision,
        revision: 0,
      });
    });
  },
);

/* =========================================================
   Independent historical revision streams
   ========================================================= */

describe("goalRevisionSchema: independent historical streams", () => {
  it("validates historical revisions in reverse chronological order", () => {
    const first =
      createConfigurationRevision({
        id: "configuration-1",
        title: "Original goal",
      });

    const second =
      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,
        title: "Updated goal",
      });

    expectValidRevision(second);
    expectValidRevision(first);
  });

  it("preserves historical configuration after validating newer configuration", () => {
    const first =
      createConfigurationRevision({
        id: "configuration-1",
        title: "Original goal",
      });

    const second =
      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,
        title: "Updated goal",
      });

    const original =
      goalRevisionSchema.parse(first);

    expectValidRevision(second);

    expect(
      goalRevisionSchema.parse(first),
    ).toEqual(original);
  });

  it("preserves historical measurement after a later explicit reset", () => {
    const first =
      createMeasurementRevision();

    const second =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "explicit_reset",
          initialState: {
            type: "completion",
            isComplete: true,
          },
        },
      });

    const original =
      goalRevisionSchema.parse(first);

    expectValidRevision(second);

    expect(
      goalRevisionSchema.parse(first),
    ).toEqual(original);
  });

  it("preserves historical planning after later date changes", () => {
    const first =
      createPlanningRevision();

    const second =
      createPlanningRevision({
        id: "planning-2",
        revision: 2,
        previousRevision: 1,

        configuration: {
          type: "open_ended",
          linearPacingEnabled: true,
          plannedStartDate: "2030-01-01",
          targetDate: "2030-12-31",
        },
      });

    const original =
      goalRevisionSchema.parse(first);

    expectValidRevision(second);

    expect(
      goalRevisionSchema.parse(first),
    ).toEqual(original);
  });

  it("preserves historical structure after later archival changes", () => {
    const first =
      createPopulatedStructuralRevision();

    const second =
      createPopulatedStructuralRevision({
        id: "structure-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,
      });

    second.milestones[0].isArchived = true;
    second.actions[0].isArchived = true;

    const original =
      goalRevisionSchema.parse(first);

    expectValidRevision(second);

    expect(
      goalRevisionSchema.parse(first),
    ).toEqual(original);
  });

  it("validates different users independently", () => {
    const first =
      createConfigurationRevision({
        userId: "user-1",
      });

    const second =
      createConfigurationRevision({
        userId: "user-2",
      });

    expectValidRevision(first);
    expectValidRevision(second);
    expectValidRevision(first);
  });

  it("validates different goals independently", () => {
    const first =
      createConfigurationRevision({
        goalId: "goal-1",
      });

    const second =
      createConfigurationRevision({
        goalId: "goal-2",
      });

    expectValidRevision(first);
    expectValidRevision(second);
    expectValidRevision(first);
  });

  it("preserves independent counters across revision streams", () => {
    const revisions: GoalRevision[] = [
      createConfigurationRevision({
        revision: 10,
        previousRevision: 9,
        measurementRevision: 3,
        planningRevision: 5,
        structuralVersion: 7,
      }),

      createMeasurementRevision({
        revision: 3,
        previousRevision: 2,
        structuralVersion: 7,
        historyVersion: 20,

        transition: {
          type: "inherited",
          sourceRevision: 2,
        },
      }),

      createPlanningRevision({
        revision: 5,
        previousRevision: 4,
      }),

      createStructuralRevision({
        revision: 4,
        previousRevision: 3,
        structuralVersion: 7,
      }),
    ];

    const original =
      structuredClone(revisions);

    for (const revision of revisions) {
      expectValidRevision(revision);
    }

    expect(revisions).toEqual(original);
  });

  it("does not retain validation state across mixed revision types", () => {
    const revisions =
      historicalRevisionCases.map(
        ({ create }) => create(),
      );

    for (let index = 0; index < 5; index++) {
      for (const revision of revisions) {
        expectValidRevision(revision);

        expectInvalidRevision({
          ...revision,
          revision: 0,
        });
      }
    }
  });
});

/* =========================================================
   Compile-time domain compatibility
   ========================================================= */

describe("goalRevisionSchema: compile-time domain compatibility", () => {
  it("produces output assignable to the domain revision contract", () => {
    expectTypeOf<ParsedGoalRevision>()
      .toExtend<GoalRevision>();
  });

  it("accepts the domain revision contract as compatible output", () => {
    expectTypeOf<GoalRevision>()
      .toExtend<ParsedGoalRevision>();
  });

  it("preserves the complete revision discriminator union", () => {
    expectTypeOf<ParsedGoalRevision["type"]>()
      .toEqualTypeOf<
        | "configuration"
        | "measurement"
        | "planning"
        | "structure"
      >();
  });

  it("preserves the shared revision base contract", () => {
    expectTypeOf<ParsedGoalRevision>()
      .toExtend<GoalRevisionBase>();
  });
});

/* =========================================================
   Specialized revision output contracts
   ========================================================= */

type ParsedConfigurationRevision = Extract<
  ParsedGoalRevision,
  { type: "configuration" }
>;

type ParsedMeasurementRevision = Extract<
  ParsedGoalRevision,
  { type: "measurement" }
>;

type ParsedPlanningRevision = Extract<
  ParsedGoalRevision,
  { type: "planning" }
>;

type ParsedStructuralRevision = Extract<
  ParsedGoalRevision,
  { type: "structure" }
>;

describe("goalRevisionSchema: specialized output contracts", () => {
  it("preserves configuration output compatibility", () => {
    expectTypeOf<ParsedConfigurationRevision>()
      .toExtend<GoalConfigurationRevision>();

    expectTypeOf<GoalConfigurationRevision>()
      .toExtend<ParsedConfigurationRevision>();
  });

  it("preserves measurement output compatibility", () => {
    expectTypeOf<ParsedMeasurementRevision>()
      .toExtend<GoalMeasurementRevision>();

    expectTypeOf<GoalMeasurementRevision>()
      .toExtend<ParsedMeasurementRevision>();
  });

  it("preserves planning output compatibility", () => {
    expectTypeOf<ParsedPlanningRevision>()
      .toExtend<GoalPlanningRevision>();

    expectTypeOf<GoalPlanningRevision>()
      .toExtend<ParsedPlanningRevision>();
  });

  it("preserves structural output compatibility", () => {
    expectTypeOf<ParsedStructuralRevision>()
      .toExtend<GoalStructuralRevision>();

    expectTypeOf<GoalStructuralRevision>()
      .toExtend<ParsedStructuralRevision>();
  });
});

/* =========================================================
   Specialized schema output equivalence
   ========================================================= */

describe("goalRevisionSchema: specialized schema output equivalence", () => {
  it("preserves the specialized configuration schema output", () => {
    expectTypeOf<ParsedConfigurationRevision>()
      .toEqualTypeOf<
        ReturnType<
          typeof goalConfigurationRevisionSchema.parse
        >
      >();
  });

  it("preserves the specialized measurement schema output", () => {
    expectTypeOf<ParsedMeasurementRevision>()
      .toEqualTypeOf<
        ReturnType<
          typeof goalMeasurementRevisionSchema.parse
        >
      >();
  });

  it("preserves the specialized planning schema output", () => {
    expectTypeOf<ParsedPlanningRevision>()
      .toEqualTypeOf<
        ReturnType<
          typeof goalPlanningRevisionSchema.parse
        >
      >();
  });

  it("preserves the specialized structural schema output", () => {
    expectTypeOf<ParsedStructuralRevision>()
      .toEqualTypeOf<
        ReturnType<
          typeof goalStructuralRevisionSchema.parse
        >
      >();
  });
});

/* =========================================================
   Shared metadata type contracts
   ========================================================= */

describe("goalRevisionSchema: shared metadata type contracts", () => {
  it("preserves historical identifier types", () => {
    expectTypeOf<ParsedGoalRevision["id"]>()
      .toEqualTypeOf<string>();

    expectTypeOf<ParsedGoalRevision["userId"]>()
      .toEqualTypeOf<string>();

    expectTypeOf<ParsedGoalRevision["goalId"]>()
      .toEqualTypeOf<string>();

    expectTypeOf<ParsedGoalRevision["operationId"]>()
      .toEqualTypeOf<string>();
  });

  it("preserves revision sequence types", () => {
    expectTypeOf<ParsedGoalRevision["revision"]>()
      .toEqualTypeOf<number>();

    expectTypeOf<ParsedGoalRevision["previousRevision"]>()
      .toEqualTypeOf<number | null>();
  });

  it("preserves historical date types", () => {
    expectTypeOf<ParsedGoalRevision["effectiveDateKey"]>()
      .toEqualTypeOf<
        GoalRevisionBase["effectiveDateKey"]
      >();

    expectTypeOf<ParsedGoalRevision["createdAt"]>()
      .toEqualTypeOf<
        GoalRevisionBase["createdAt"]
      >();
  });

  it("preserves optional historical reason identifiers", () => {
    expectTypeOf<ParsedGoalRevision["reasonId"]>()
      .toEqualTypeOf<string | undefined>();
  });
});

/* =========================================================
   Discriminator-based type narrowing
   ========================================================= */

describe("goalRevisionSchema: discriminator-based narrowing", () => {
  it("narrows configuration revisions", () => {
    const parsed = goalRevisionSchema.parse(
      createConfigurationRevision(),
    );

    if (parsed.type !== "configuration") {
      throw new Error(
        "Expected a configuration revision.",
      );
    }

    expectTypeOf(parsed)
      .toEqualTypeOf<ParsedConfigurationRevision>();

    expectTypeOf(parsed.title)
      .toEqualTypeOf<string>();

    expectTypeOf(parsed.associations)
      .toExtend<
        GoalConfigurationRevision["associations"]
      >();
  });

  it("narrows measurement revisions", () => {
    const parsed = goalRevisionSchema.parse(
      createMeasurementRevision(),
    );

    if (parsed.type !== "measurement") {
      throw new Error(
        "Expected a measurement revision.",
      );
    }

    expectTypeOf(parsed)
      .toEqualTypeOf<ParsedMeasurementRevision>();

    expectTypeOf(parsed.configuration)
      .toExtend<
        GoalMeasurementRevision["configuration"]
      >();

    expectTypeOf(parsed.transition)
      .toExtend<
        GoalMeasurementRevision["transition"]
      >();
  });

  it("narrows planning revisions", () => {
    const parsed = goalRevisionSchema.parse(
      createPlanningRevision(),
    );

    if (parsed.type !== "planning") {
      throw new Error(
        "Expected a planning revision.",
      );
    }

    expectTypeOf(parsed)
      .toEqualTypeOf<ParsedPlanningRevision>();

    expectTypeOf(parsed.configuration)
      .toExtend<
        GoalPlanningRevision["configuration"]
      >();
  });

  it("narrows structural revisions", () => {
    const parsed = goalRevisionSchema.parse(
      createStructuralRevision(),
    );

    if (parsed.type !== "structure") {
      throw new Error(
        "Expected a structural revision.",
      );
    }

    expectTypeOf(parsed)
      .toEqualTypeOf<ParsedStructuralRevision>();

    expectTypeOf(parsed.milestones)
      .toExtend<
        GoalStructuralRevision["milestones"]
      >();

    expectTypeOf(parsed.actions)
      .toExtend<
        GoalStructuralRevision["actions"]
      >();
  });
});

/* =========================================================
   Compile-time revision property isolation
   ========================================================= */

describe("goalRevisionSchema: compile-time property isolation", () => {
  it("excludes measurement-specific fields from configuration revisions", () => {
    expectTypeOf<
      Extract<
        keyof ParsedConfigurationRevision,
        "transition" | "historyVersion"
      >
    >().toBeNever();
  });

  it("excludes configuration-specific fields from measurement revisions", () => {
    expectTypeOf<
      Extract<
        keyof ParsedMeasurementRevision,
        | "title"
        | "associations"
        | "planningRevision"
      >
    >().toBeNever();
  });

  it("excludes structural fields from planning revisions", () => {
    expectTypeOf<
      Extract<
        keyof ParsedPlanningRevision,
        | "milestones"
        | "actions"
        | "structuralVersion"
        | "milestoneAllocation"
      >
    >().toBeNever();
  });

  it("excludes measurement and planning configuration from structural revisions", () => {
    expectTypeOf<
      Extract<
        keyof ParsedStructuralRevision,
        | "configuration"
        | "transition"
        | "historyVersion"
      >
    >().toBeNever();
  });

  it("excludes progress record revision discriminators", () => {
    expectTypeOf<
      Extract<
        ParsedGoalRevision["type"],
        | "original"
        | "correction"
        | "void"
        | "restore"
      >
    >().toBeNever();
  });
});

/* =========================================================
   Public parsing interface contracts
   ========================================================= */

describe("goalRevisionSchema: public parsing contracts", () => {
  it("returns the unified output contract from parse", () => {
    expectTypeOf<
      ReturnType<typeof goalRevisionSchema.parse>
    >().toEqualTypeOf<ParsedGoalRevision>();
  });

  it("returns the unified output contract after successful safeParse", () => {
    const result = goalRevisionSchema.safeParse(
      createConfigurationRevision(),
    );

    if (!result.success) {
      throw new Error(
        "Expected successful historical validation.",
      );
    }

    expectTypeOf(result.data)
      .toEqualTypeOf<ParsedGoalRevision>();
  });

  it("supports exhaustive revision discriminator handling", () => {
    function identifyRevision(
      revision: ParsedGoalRevision,
    ): string {
      switch (revision.type) {
        case "configuration":
          return revision.title;

        case "measurement":
          return revision.configuration.type;

        case "planning":
          return revision.configuration.type;

        case "structure":
          return String(revision.structuralVersion);

        default: {
          expectTypeOf(revision).toBeNever();

          const exhaustive: never = revision;

          return exhaustive;
        }
      }
    }

    expect(
      identifyRevision(
        goalRevisionSchema.parse(
          createConfigurationRevision(),
        ),
      ),
    ).toBe("Learn guitar");

    expect(
      identifyRevision(
        goalRevisionSchema.parse(
          createMeasurementRevision(),
        ),
      ),
    ).toBe("completion");

    expect(
      identifyRevision(
        goalRevisionSchema.parse(
          createPlanningRevision(),
        ),
      ),
    ).toBe("open_ended");

    expect(
      identifyRevision(
        goalRevisionSchema.parse(
          createStructuralRevision(),
        ),
      ),
    ).toBe("1");
  });
});

/* =========================================================
   Positive bounded planning integration
   ========================================================= */

const boundedPlanningIntegrationConfigurations = [
  {
    type: "daily",
    periodStartDate: "2026-12-07",
    periodEndDate: "2026-12-07",
    linearPacingEnabled: false,
  },
  {
    type: "weekly",
    periodStartDate: "2026-12-07",
    periodEndDate: "2026-12-13",
    weekStartsOn: "monday",
    linearPacingEnabled: false,
  },
  {
    type: "monthly",
    periodStartDate: "2026-12-01",
    periodEndDate: "2026-12-31",
    linearPacingEnabled: false,
  },
  {
    type: "quarterly",
    periodStartDate: "2026-10-01",
    periodEndDate: "2026-12-31",
    linearPacingEnabled: false,
  },
  {
    type: "annual",
    periodStartDate: "2026-01-01",
    periodEndDate: "2026-12-31",
    linearPacingEnabled: false,
  },
  {
    type: "multi_year",
    periodStartDate: "2026-01-01",
    periodEndDate: "2028-12-31",
    linearPacingEnabled: false,
  },
  {
    type: "custom",
    periodStartDate: "2026-12-07",
    periodEndDate: "2027-03-15",
    linearPacingEnabled: false,
  },
] as const satisfies readonly GoalPlanningRevision["configuration"][];

describe.each(boundedPlanningIntegrationConfigurations)(
  "goalRevisionSchema: positive $type planning integration",
  (configuration) => {
    it("accepts a valid initial planning revision", () => {
      const revision = createPlanningRevision({
        configuration,
      });

      expectValidRevision(revision);
    });

    it("matches the specialized planning validator output", () => {
      const revision = createPlanningRevision({
        configuration,
      });

      expect(
        goalRevisionSchema.parse(revision),
      ).toEqual(
        goalPlanningRevisionSchema.parse(revision),
      );
    });

    it("preserves the nested planning discriminator and configuration", () => {
      const revision = createPlanningRevision({
        configuration,
      });

      const parsed = goalRevisionSchema.parse(revision);

      expect(parsed.type).toBe("planning");

      if (parsed.type !== "planning") {
        throw new Error("Expected a planning revision.");
      }

      expect(parsed.configuration.type).toBe(
        configuration.type,
      );

      expect(parsed.configuration).toEqual(
        configuration,
      );
    });

    it("accepts a subsequent historical planning revision", () => {
      const revision = createPlanningRevision({
        id: "planning-revision-5",
        revision: 5,
        previousRevision: 4,
        configuration,
      });

      expectValidRevision(revision);
    });
  },
);