import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import type {
  GrowthLoadedPath,
  GrowthLoadedPathStep,
} from "./pathPersistence";

import {
  getGrowthPathAggregateProgress,
  getGrowthPathConsistentProgress,
  assertGrowthPathAggregateProgress,
} from "./pathAggregateProgress";

vi.mock("server-only", () => ({}));

/* =========================================================
   Test configuration
========================================================= */

const USER_ID = "user-1";
const PATH_ID = "path-1";

const CREATED_AT =
  "2026-12-16T08:00:00.000Z";

const COMPLETED_AT =
  "2026-12-16T10:00:00.000Z";

const ARCHIVED_AT =
  "2026-12-16T11:00:00.000Z";

const UPDATED_AT =
  "2026-12-16T12:00:00.000Z";

const MAXIMUM_STEPS =
  GROWTH_PATH_LIMITS.maximumSteps;

const EXPECTATION = {
  userId: USER_ID,
  pathId: PATH_ID,
} as const;

/* =========================================================
   Canonical fixtures
========================================================= */

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthLoadedPath {
  const entity = growthPathSchema.parse({
    id: PATH_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: 7,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Learn TypeScript",
    normalizedTitle: "learn typescript",
    status: "planned",
    favorite: false,
    tagIds: [],
    skillIds: [],
    totalSteps: 0,
    completedSteps: 0,
    progressBasisPoints: 0,
    eventSequence: 1,
    ...overrides,
  });

  return {
    entity,

    reference: {
      id: entity.id,

      path: growthDocumentPathString(
        entity.userId,
        COLLECTIONS.GROWTH_PATHS,
        entity.id,
      ),
    } as DocumentReference,
  };
}

function createStep(
  index: number,
  overrides: Partial<GrowthPathStep> = {},
): GrowthLoadedPathStep {
  const entity = growthPathStepSchema.parse({
    id: `step-${index + 1}`,
    userId: USER_ID,
    pathId: PATH_ID,
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: `Practice TypeScript ${index + 1}`,
    status: "not-started",
    order: index,
    dependencyIds: [],
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  });

  return {
    entity,

    reference: {
      id: entity.id,

      path: growthDocumentPathString(
        entity.userId,
        COLLECTIONS.GROWTH_PATH_STEPS,
        entity.id,
      ),
    } as DocumentReference,
  };
}

function createAggregate(
  activeSteps = 0,
  archivedSteps = 0,
  pathOverrides: Partial<GrowthPath> = {},
) {
  const active = Array.from(
    { length: activeSteps },
    (_, index) => createStep(index),
  );

  const archived = Array.from(
    { length: archivedSteps },
    (_, index) =>
      createStep(activeSteps + index, {
        archivedAt: ARCHIVED_AT,
      }),
  );

  return {
    path: createPath(pathOverrides),
    steps: [...active, ...archived],
  };
}

function expectError(
  operation: () => unknown,
  code: string,
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Progress projection fixtures
========================================================= */

type ProgressStepState =
  | "not-started"
  | "in-progress"
  | "completed"
  | "archived-not-started"
  | "archived-in-progress"
  | "archived-completed";

function createProgressAggregate(
  states: readonly ProgressStepState[],
  pathOverrides: Partial<GrowthPath> = {},
) {
  return {
    path: createPath(pathOverrides),

    steps: states.map((state, index) => {
      const archived =
        state.startsWith("archived-");

      const status = (
        archived
          ? state.slice("archived-".length)
          : state
      ) as GrowthPathStep["status"];

      return createStep(index, {
        status,

        ...(status === "completed"
          ? { completedAt: COMPLETED_AT }
          : {}),

        ...(archived
          ? { archivedAt: ARCHIVED_AT }
          : {}),
      });
    }),
  };
}

type ProgressAggregate =
  ReturnType<typeof createProgressAggregate>;

function project(
  input: ProgressAggregate,
) {
  return getGrowthPathAggregateProgress(
    input,
    EXPECTATION,
  );
}

/* =========================================================
   Consistency test helpers
========================================================= */

function consistentProgress(
  input: ProgressAggregate,
) {
  return getGrowthPathConsistentProgress(
    input,
    EXPECTATION,
  );
}

function assertConsistent(
  input: ProgressAggregate,
): void {
  assertGrowthPathAggregateProgress(
    input,
    EXPECTATION,
  );
}

function expectInconsistent(
  input: ProgressAggregate,
): void {
  expectError(
    () => consistentProgress(input),
    "INTEGRITY_ERROR",
  );

  expectError(
    () => assertConsistent(input),
    "INTEGRITY_ERROR",
  );
}

function createConsistentAggregate(
  states: readonly ProgressStepState[],
  overrides: Partial<GrowthPath> = {},
): ProgressAggregate {
  const active = states.filter(
    (state) => !state.startsWith("archived-"),
  );

  const completed = active.filter(
    (state) => state === "completed",
  );

  return createProgressAggregate(
    states,
    {
      status: "active",
      startedAt: CREATED_AT,

      totalSteps: active.length,

      completedSteps: completed.length,

      progressBasisPoints:
        active.length === 0
          ? 0
          : Math.floor(
              (completed.length * 10000) /
                active.length,
            ),

      ...overrides,
    },
  );
}

/* =========================================================
   Consistent aggregate progress
========================================================= */

describe("Development path consistent progress", () => {
  const cases: ReadonlyArray<{
    label: string;
    states: readonly ProgressStepState[];
  }> = [
    {
      label: "empty aggregate",
      states: [],
    },
    {
      label: "not-started step",
      states: ["not-started"],
    },
    {
      label: "in-progress step",
      states: ["in-progress"],
    },
    {
      label: "completed step",
      states: ["completed"],
    },
    {
      label: "partial completion",
      states: [
        "completed",
        "not-started",
        "in-progress",
      ],
    },
    {
      label: "complete progress",
      states: [
        "completed",
        "completed",
      ],
    },
    {
      label: "archived history only",
      states: [
        "archived-not-started",
        "archived-in-progress",
        "archived-completed",
      ],
    },
    {
      label: "mixed active and archived steps",
      states: [
        "completed",
        "not-started",
        "in-progress",
        "archived-completed",
        "archived-not-started",
        "archived-in-progress",
      ],
    },
  ];

  it.each(cases)(
    "accepts $label",
    ({ states }) => {
      const input =
        createConsistentAggregate(states);

      const stored = input.path.entity;

      expect(
        consistentProgress(input),
      ).toEqual({
        totalSteps: stored.totalSteps,
        completedSteps: stored.completedSteps,
        progressBasisPoints:
          stored.progressBasisPoints,
      });

      expect(
        assertConsistent(input),
      ).toBeUndefined();
    },
  );
});

/* =========================================================
   Stored total step discrepancies
========================================================= */

describe("Development path inconsistent total step counts", () => {
  it.each([
    [0, 1],
    [0, 200],
    [1, 0],
    [1, 2],
    [2, 1],
    [50, 49],
    [50, 51],
    [199, 200],
    [200, 199],
    [200, 0],
  ])(
    "rejects stored total %i with actual total %i",
    (storedTotal, actualTotal) => {
      const input = createAggregate(
        actualTotal,
        0,
        {
          totalSteps: storedTotal,
        },
      );

      expectInconsistent(input);
    },
  );
});

/* =========================================================
   Stored completion discrepancies
========================================================= */

describe("Development path inconsistent completed step counts", () => {
  it.each([
    [1, 0, 1],
    [1, 1, 0],
    [2, 0, 1],
    [2, 1, 0],
    [2, 1, 2],
    [2, 2, 1],
    [3, 1, 2],
    [3, 2, 1],
    [100, 49, 50],
    [100, 50, 49],
    [200, 199, 200],
    [200, 200, 199],
  ])(
    "rejects total %i, stored completed %i, actual completed %i",
    (total, storedCompleted, actualCompleted) => {
      const states: ProgressStepState[] =
        Array.from(
          { length: total },
          (_, index) =>
            index < actualCompleted
              ? "completed"
              : "not-started",
        );

      const input = createProgressAggregate(
        states,
        {
          status: "active",
          startedAt: CREATED_AT,

          totalSteps: total,

          completedSteps: storedCompleted,

          progressBasisPoints: Math.floor(
            (storedCompleted * 10000) / total,
          ),
        },
      );

      expectInconsistent(input);
    },
  );
});

/* =========================================================
   Identical percentages with different counts
========================================================= */

describe("Development path percentage equivalence", () => {
  it.each([
    [2, 1, 4, 2],
    [4, 2, 2, 1],
    [3, 1, 6, 2],
    [3, 2, 6, 4],
    [1, 1, 200, 200],
    [200, 200, 1, 1],
    [1, 0, 200, 0],
    [200, 0, 1, 0],
  ])(
    "rejects stored %i/%i against actual %i/%i despite equal percentages",
    (
      storedTotal,
      storedCompleted,
      actualTotal,
      actualCompleted,
    ) => {
      const states: ProgressStepState[] =
        Array.from(
          { length: actualTotal },
          (_, index) =>
            index < actualCompleted
              ? "completed"
              : "not-started",
        );

      const input = createProgressAggregate(
        states,
        {
          status: "active",
          startedAt: CREATED_AT,

          totalSteps: storedTotal,

          completedSteps: storedCompleted,

          progressBasisPoints: Math.floor(
            (storedCompleted * 10000) /
              storedTotal,
          ),
        },
      );

      expect(
        project(input).progressBasisPoints,
      ).toBe(
        input.path.entity.progressBasisPoints,
      );

      expectInconsistent(input);
    },
  );
});

/* =========================================================
   Archival-related inconsistencies
========================================================= */

describe("Development path archival progress consistency", () => {
  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "rejects stale counters after archiving a %s step",
    (state) => {
      const input =
        createConsistentAggregate([state]);

      input.steps[0] = createStep(0, {
        status: state,

        ...(state === "completed"
          ? { completedAt: COMPLETED_AT }
          : {}),

        archivedAt: ARCHIVED_AT,
      });

      expectInconsistent(input);
    },
  );

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "rejects stale counters after restoring a %s step",
    (state) => {
      const archivedState =
        `archived-${state}` as ProgressStepState;

      const input =
        createConsistentAggregate([
          archivedState,
        ]);

      input.steps[0] = createStep(0, {
        status: state,

        ...(state === "completed"
          ? { completedAt: COMPLETED_AT }
          : {}),
      });

      expectInconsistent(input);
    },
  );

  it("rejects archived steps included in both counters", () => {
    const input = createProgressAggregate(
      [
        "completed",
        "archived-completed",
      ],
      {
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 2,
        completedSteps: 2,
        progressBasisPoints: 10000,
      },
    );

    expectInconsistent(input);
  });

  it("rejects archived incomplete steps included in the denominator", () => {
    const input = createProgressAggregate(
      [
        "completed",
        "archived-not-started",
      ],
      {
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      },
    );

    expectInconsistent(input);
  });

  it("rejects archived completed steps included in the numerator", () => {
    const input = createProgressAggregate(
      [
        "not-started",
        "archived-completed",
      ],
      {
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      },
    );

    expectInconsistent(input);
  });
});

/* =========================================================
   Parent lifecycle compatibility
========================================================= */

describe("Development path lifecycle progress consistency", () => {
  for (const archived of [false, true]) {
    it.each([
      "planned",
      "active",
      "paused",
      "completed",
      "abandoned",
    ] as const)(
      `accepts consistent %s parent with archived=${archived}`,
      (status) => {
        const states: ProgressStepState[] =
          status === "planned"
            ? ["not-started"]
            : status === "completed"
              ? ["completed"]
              : [
                  "completed",
                  "not-started",
                ];

        const input =
          createConsistentAggregate(
            states,
            {
              status,

              ...(status === "planned"
                ? { startedAt: undefined }
                : {}),

              ...(status === "completed"
                ? { completedAt: COMPLETED_AT }
                : {}),

              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            },
          );

        if (status === "planned") {
          delete input.path.entity.startedAt;
        }

        expect(
          consistentProgress(input),
        ).toEqual(project(input));

        expect(
          assertConsistent(input),
        ).toBeUndefined();
      },
    );
  }

  it("accepts complete progress without completed lifecycle status", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    expect(
      consistentProgress(input).progressBasisPoints,
    ).toBe(10000);

    expect(input.path.entity.status).toBe(
      "active",
    );

    expect(
      input.path.entity.completedAt,
    ).toBeUndefined();
  });

  it("rejects a completed parent with missing completed steps", () => {
    const input = createProgressAggregate(
      ["not-started"],
      {
        status: "completed",
        startedAt: CREATED_AT,
        completedAt: COMPLETED_AT,
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      },
    );

    expectInconsistent(input);
  });
});

/* =========================================================
   Stored corruption propagation
========================================================= */

describe("Development path progress consistency integrity", () => {
  it("rejects malformed stored basis points", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    input.path.entity.progressBasisPoints = 4999;

    expectInconsistent(input);
  });

  it("rejects negative stored counters", () => {
    const input =
      createConsistentAggregate([]);

    input.path.entity.totalSteps = -1;

    expectInconsistent(input);
  });

  it("rejects fractional stored counters", () => {
    const input =
      createConsistentAggregate([]);

    input.path.entity.completedSteps = 0.5;

    expectInconsistent(input);
  });

  it("rejects nonfinite stored progress", () => {
    const input =
      createConsistentAggregate([]);

    input.path.entity.progressBasisPoints =
      Number.NaN;

    expectInconsistent(input);
  });

  it("rejects duplicate step identifiers", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[1] = input.steps[0];

    expectInconsistent(input);
  });

  it("rejects foreign path membership", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0] = createStep(0, {
      pathId: "foreign-path",
    });

    expectInconsistent(input);
  });

  it("rejects foreign owner membership", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0] = createStep(0, {
      userId: "foreign-user",
    });

    expectInconsistent(input);
  });

  it("rejects corrupted archived history", () => {
    const input =
      createConsistentAggregate([
        "archived-not-started",
      ]);

    input.steps[0].entity.status =
      "completed";

    expectInconsistent(input);
  });

  it("rejects stored active capacity overflow", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    expectInconsistent(input);
  });
});

/* =========================================================
   Historical collection boundaries
========================================================= */

describe("Development path historical progress consistency", () => {
  it.each([500, 1000, 2000, 5000])(
    "accepts consistent progress with %i archived steps",
    (count) => {
      const states: ProgressStepState[] = [
        "completed",
        "not-started",

        ...Array.from(
          { length: count },
          () => "archived-completed" as const,
        ),
      ];

      const input =
        createConsistentAggregate(states);

      expect(
        consistentProgress(input),
      ).toEqual({
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      });
    },
  );

  it.each([500, 1000, 2000, 5000])(
    "rejects inconsistent progress with %i archived steps",
    (count) => {
      const input = createAggregate(
        1,
        count,
        {
          totalSteps: 2,
        },
      );

      expectInconsistent(input);
    },
  );
});

/* =========================================================
   Consistency isolation
========================================================= */

describe("Development path progress consistency isolation", () => {
  it("does not mutate consistent aggregates", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
      ]);

    const before = structuredClone(input);

    consistentProgress(input);
    assertConsistent(input);

    expect(input).toEqual(before);
  });

  it("does not repair inconsistent aggregates", () => {
    const input = createAggregate(3);

    const before = structuredClone(input);

    expectInconsistent(input);

    expect(input).toEqual(before);
  });

  it("returns independent progress objects", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    const first = consistentProgress(input);
    const second = consistentProgress(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("is independent of collection ordering", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "in-progress",
        "archived-completed",
      ]);

    const expected =
      consistentProgress(input);

    input.steps.reverse();

    expect(
      consistentProgress(input),
    ).toEqual(expected);
  });

  it("accepts frozen aggregate structures", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    for (const step of input.steps) {
      Object.freeze(step.entity);
      Object.freeze(step);
    }

    Object.freeze(input.path.entity);
    Object.freeze(input.path);
    Object.freeze(input.steps);
    Object.freeze(input);

    expect(
      consistentProgress(input),
    ).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });
});

/* =========================================================
   Consistency responsibility boundaries
========================================================= */

describe("Development path progress consistency scope", () => {
  it("does not enforce ordering uniqueness", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[1].entity.order = 0;

    expect(
      assertConsistent(input),
    ).toBeUndefined();
  });

  it("does not enforce dependency reference existence", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    expect(
      assertConsistent(input),
    ).toBeUndefined();
  });

  it("does not enforce dependency acyclicity", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[0].entity.dependencyIds = [
      "step-2",
    ];

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    expect(
      assertConsistent(input),
    ).toBeUndefined();
  });

  it("cannot detect omitted archived history from progress alone", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "archived-completed",
      ]);

    input.steps.pop();

    expect(
      assertConsistent(input),
    ).toBeUndefined();
  });
});
