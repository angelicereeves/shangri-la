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


import {
  getGrowthPathAggregateProjections,
  assertGrowthPathAggregateIntegrity,
} from "./pathAggregateIntegrity";

/* =========================================================
   Combined integrity helpers
========================================================= */

function projections(
  input: ProgressAggregate,
) {
  return getGrowthPathAggregateProjections(
    input,
    EXPECTATION,
  );
}

function assertIntegrity(
  input: ProgressAggregate,
): void {
  assertGrowthPathAggregateIntegrity(
    input,
    EXPECTATION,
  );
}

function expectIntegrityFailure(
  input: ProgressAggregate,
  message?: string,
): void {
  expectError(
    () => projections(input),
    "INTEGRITY_ERROR",
  );

  expectError(
    () => assertIntegrity(input),
    "INTEGRITY_ERROR",
  );

  if (message !== undefined) {
    expect(
      () => projections(input),
    ).toThrow(message);

    expect(
      () => assertIntegrity(input),
    ).toThrow(message);
  }
}

/* =========================================================
   Complete aggregate projections
========================================================= */

describe("Development path combined aggregate projections", () => {
  it("projects an empty aggregate", () => {
    const input = createAggregate();

    expect(projections(input)).toEqual({
      capacity: {
        activeSteps: 0,
        archivedSteps: 0,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity: MAXIMUM_STEPS,
      },

      ordering: [],

      dependencies: new Map(),

      progress: {
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      },
    });

    expect(
      assertIntegrity(input),
    ).toBeUndefined();
  });

  it("projects a mixed aggregate with historical dependencies", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
        "in-progress",
      ]);

    input.steps[0].entity.order = 20;
    input.steps[1].entity.order = 5;
    input.steps[2].entity.order = 5;
    input.steps[3].entity.order = 100;

    input.steps[1].entity.dependencyIds = [
      "step-3",
    ];

    input.steps[3].entity.dependencyIds = [
      "step-1",
      "step-2",
    ];

    expect(projections(input)).toEqual({
      capacity: {
        activeSteps: 3,
        archivedSteps: 1,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity: MAXIMUM_STEPS - 3,
      },

      ordering: [
        {
          stepId: "step-2",
          order: 5,
        },
        {
          stepId: "step-1",
          order: 20,
        },
        {
          stepId: "step-4",
          order: 100,
        },
      ],

      dependencies: new Map([
        ["step-1", []],
        ["step-2", ["step-3"]],
        ["step-3", []],
        ["step-4", ["step-1", "step-2"]],
      ]),

      progress: {
        totalSteps: 3,
        completedSteps: 1,
        progressBasisPoints: 3333,
      },
    });

    expect(
      assertIntegrity(input),
    ).toBeUndefined();
  });

  it("preserves archived history without consuming active capacity", () => {
    const input =
      createConsistentAggregate([
        "archived-not-started",
        "archived-in-progress",
        "archived-completed",
      ]);

    input.steps[0].entity.order = 0;
    input.steps[1].entity.order = 0;
    input.steps[2].entity.order = 0;

    input.steps[2].entity.dependencyIds = [
      "step-1",
      "step-2",
    ];

    const result = projections(input);

    expect(result.capacity).toEqual({
      activeSteps: 0,
      archivedSteps: 3,
      maximumSteps: MAXIMUM_STEPS,
      remainingCapacity: MAXIMUM_STEPS,
    });

    expect(result.ordering).toEqual([]);

    expect(result.dependencies.size).toBe(3);

    expect(result.progress).toEqual({
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("accepts maximum active capacity", () => {
    const input =
      createConsistentAggregate(
        Array.from(
          { length: MAXIMUM_STEPS },
          (_, index) =>
            index % 2 === 0
              ? "completed" as const
              : "not-started" as const,
        ),
      );

    const result = projections(input);

    expect(result.capacity.remainingCapacity).toBe(0);

    expect(result.ordering).toHaveLength(
      MAXIMUM_STEPS,
    );

    expect(result.dependencies.size).toBe(
      MAXIMUM_STEPS,
    );

    expect(result.progress).toEqual({
      totalSteps: MAXIMUM_STEPS,
      completedSteps: MAXIMUM_STEPS / 2,
      progressBasisPoints: 5000,
    });
  });

  it("accepts an archived parent with consistent progress", () => {
    const input =
      createConsistentAggregate(
        [
          "completed",
          "not-started",
        ],
        {
          archivedAt: ARCHIVED_AT,
        },
      );

    expect(
      projections(input).progress,
    ).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });

  it("accepts a completed parent with complete progress", () => {
    const input =
      createConsistentAggregate(
        ["completed"],
        {
          status: "completed",
          completedAt: COMPLETED_AT,
        },
      );

    expect(
      projections(input).progress.progressBasisPoints,
    ).toBe(10000);
  });

  it("does not automatically complete a parent", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    expect(
      projections(input).progress.progressBasisPoints,
    ).toBe(10000);

    expect(input.path.entity.status).toBe(
      "active",
    );

    expect(
      input.path.entity.completedAt,
    ).toBeUndefined();
  });
});

/* =========================================================
   Membership corruption
========================================================= */

describe("Development path combined membership integrity", () => {
  it("rejects foreign parent identity", () => {
    const input = createAggregate();

    input.path = createPath({
      id: "foreign-path",
    });

    expectIntegrityFailure(input);
  });

  it("rejects foreign parent ownership", () => {
    const input = createAggregate();

    input.path = createPath({
      userId: "foreign-user",
    });

    expectIntegrityFailure(input);
  });

  it("rejects foreign step membership", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0] = createStep(0, {
      pathId: "foreign-path",
    });

    expectIntegrityFailure(input);
  });

  it("rejects foreign step ownership", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0] = createStep(0, {
      userId: "foreign-user",
    });

    expectIntegrityFailure(input);
  });

  it("rejects duplicate step identifiers", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[1] = input.steps[0];

    expectIntegrityFailure(
      input,
      "Development path aggregate contains duplicate step identifiers.",
    );
  });

  it("rejects unexpected aggregate wrapper properties", () => {
    const input = createAggregate();

    Object.assign(input, {
      unexpected: true,
    });

    expectIntegrityFailure(input);
  });

  it("rejects malformed archived step documents", () => {
    const input =
      createConsistentAggregate([
        "archived-not-started",
      ]);

    input.steps[0].entity.status =
      "completed";

    expectIntegrityFailure(input);
  });

  it("rejects sparse aggregate collections", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    Reflect.deleteProperty(
      input.steps,
      "0",
    );

    expectIntegrityFailure(input);
  });
});

/* =========================================================
   Independent integrity failures
========================================================= */

describe("Development path combined invariant enforcement", () => {
  it("rejects active capacity overflow", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    expectIntegrityFailure(
      input,
      "Development path aggregate exceeds its maximum active step capacity.",
    );
  });

  it("rejects duplicate active ordering positions", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "completed",
      ]);

    input.steps[1].entity.order =
      input.steps[0].entity.order;

    expectIntegrityFailure(
      input,
      "Development path aggregate contains duplicate active step order values.",
    );
  });

  it("rejects missing active dependency references", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    expectIntegrityFailure(
      input,
      "Development path graph contains a missing dependency.",
    );
  });

  it("rejects missing archived dependency references", () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
      ]);

    input.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    expectIntegrityFailure(
      input,
      "Development path graph contains a missing dependency.",
    );
  });

  it("rejects active dependency cycles", () => {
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

    expectIntegrityFailure(
      input,
      "Development path graph contains a circular dependency.",
    );
  });

  it("rejects cycles involving archived steps", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "archived-completed",
        "archived-not-started",
      ]);

    input.steps[0].entity.dependencyIds = [
      "step-2",
    ];

    input.steps[1].entity.dependencyIds = [
      "step-3",
    ];

    input.steps[2].entity.dependencyIds = [
      "step-1",
    ];

    expectIntegrityFailure(
      input,
      "Development path graph contains a circular dependency.",
    );
  });

  it("rejects stored total step discrepancies", () => {
    const input = createAggregate(1);

    expectIntegrityFailure(
      input,
      "Development path stored total step count is inconsistent with its aggregate.",
    );
  });

  it("rejects stored completed step discrepancies", () => {
    const input = createProgressAggregate(
      ["completed"],
      {
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 1,
        completedSteps: 0,
        progressBasisPoints: 0,
      },
    );

    expectIntegrityFailure(
      input,
      "Development path stored completed step count is inconsistent with its aggregate.",
    );
  });
});

/* =========================================================
   Deterministic validation precedence
========================================================= */

describe("Development path combined integrity precedence", () => {
  it("rejects membership corruption before capacity overflow", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 2,
    );

    input.steps[1] = input.steps[0];

    expectIntegrityFailure(
      input,
      "Development path aggregate contains duplicate step identifiers.",
    );
  });

  it("rejects capacity overflow before ordering corruption", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    input.steps[1].entity.order = 0;

    expectIntegrityFailure(
      input,
      "Development path aggregate exceeds its maximum active step capacity.",
    );
  });

  it("rejects ordering corruption before missing dependencies", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[1].entity.order = 0;

    input.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    expectIntegrityFailure(
      input,
      "Development path aggregate contains duplicate active step order values.",
    );
  });

  it("rejects ordering corruption before progress discrepancies", () => {
    const input = createAggregate(2);

    input.steps[1].entity.order = 0;

    expectIntegrityFailure(
      input,
      "Development path aggregate contains duplicate active step order values.",
    );
  });

  it("rejects missing dependencies before dependency cycles", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
        "not-started",
      ]);

    input.steps[0].entity.dependencyIds = [
      "step-2",
    ];

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    input.steps[2].entity.dependencyIds = [
      "missing-step",
    ];

    expectIntegrityFailure(
      input,
      "Development path graph contains a missing dependency.",
    );
  });

  it("rejects missing dependencies before progress discrepancies", () => {
    const input = createAggregate(1);

    input.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    expectIntegrityFailure(
      input,
      "Development path graph contains a missing dependency.",
    );
  });

  it("rejects dependency cycles before progress discrepancies", () => {
    const input = createAggregate(2);

    input.steps[0].entity.dependencyIds = [
      "step-2",
    ];

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    expectIntegrityFailure(
      input,
      "Development path graph contains a circular dependency.",
    );
  });

  it("rejects total discrepancies before completed discrepancies", () => {
    const input = createProgressAggregate(
      [
        "completed",
        "not-started",
      ],
      {
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 1,
        completedSteps: 0,
        progressBasisPoints: 0,
      },
    );

    expectIntegrityFailure(
      input,
      "Development path stored total step count is inconsistent with its aggregate.",
    );
  });
});

/* =========================================================
   Projection isolation
========================================================= */

describe("Development path combined projection isolation", () => {
  it("does not mutate valid aggregates", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
      ]);

    input.steps[1].entity.dependencyIds = [
      "step-3",
    ];

    const before = structuredClone(input);

    projections(input);
    assertIntegrity(input);

    expect(input).toEqual(before);
  });

  it("does not repair invalid aggregates", () => {
    const input = createAggregate(2);

    const before = structuredClone(input);

    expectIntegrityFailure(input);

    expect(input).toEqual(before);
  });

  it("returns independent projections across repeated calls", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    const first = projections(input);
    const second = projections(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.capacity).not.toBe(
      second.capacity,
    );

    expect(first.ordering).not.toBe(
      second.ordering,
    );

    expect(first.dependencies).not.toBe(
      second.dependencies,
    );

    expect(first.progress).not.toBe(
      second.progress,
    );

    expect(
      first.dependencies.get("step-2"),
    ).not.toBe(
      second.dependencies.get("step-2"),
    );
  });

  it("does not expose stored dependency arrays through projections", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    const result = projections(input);

    const dependencies =
      result.dependencies.get(
        "step-2",
      ) as string[];

    dependencies.push("unexpected-step");

    expect(
      input.steps[1].entity.dependencyIds,
    ).toEqual(["step-1"]);

    expect(
      projections(input).dependencies.get(
        "step-2",
      ),
    ).toEqual(["step-1"]);
  });

  it("is independent of collection ordering", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
      ]);

    input.steps[1].entity.dependencyIds = [
      "step-1",
      "step-3",
    ];

    const before = projections(input);

    input.steps.reverse();

    expect(
      projections(input),
    ).toEqual(before);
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
      assertIntegrity(input),
    ).toBeUndefined();
  });
});

/* =========================================================
   Historical collection boundaries
========================================================= */

describe("Development path combined historical integrity", () => {
  it.each([500, 1000, 2000, 5000])(
    "validates an aggregate containing %i archived steps",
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

      for (
        let index = 1;
        index < input.steps.length;
        index += 1
      ) {
        input.steps[index].entity.dependencyIds = [
          `step-${index}`,
        ];
      }

      const result = projections(input);

      expect(result.capacity.archivedSteps).toBe(
        count,
      );

      expect(result.capacity.activeSteps).toBe(2);

      expect(result.ordering).toHaveLength(2);

      expect(result.dependencies.size).toBe(
        count + 2,
      );

      expect(result.progress).toEqual({
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      });
    },
    30000,
  );

  it.each([500, 1000, 2000, 5000])(
    "rejects a cycle through %i archived steps",
    (count) => {
      const input = createAggregate(
        0,
        count,
      );

      for (
        let index = 0;
        index < input.steps.length;
        index += 1
      ) {
        input.steps[index].entity.dependencyIds = [
          `step-${(index + 1) % count + 1}`,
        ];
      }

      expectIntegrityFailure(
        input,
        "Development path graph contains a circular dependency.",
      );
    },
    30000,
  );
});

/* =========================================================
   Combined validation responsibility boundaries
========================================================= */

describe("Development path combined integrity scope", () => {
  it("cannot independently establish collection completeness", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "archived-completed",
      ]);

    input.steps.pop();

    expect(
      assertIntegrity(input),
    ).toBeUndefined();
  });

  it("does not authorize lifecycle transitions", () => {
    const input =
      createProgressAggregate(
        ["in-progress"],
        {
          totalSteps: 1,
        },
      );

    expect(input.path.entity.status).toBe(
      "planned",
    );

    expect(
      assertIntegrity(input),
    ).toBeUndefined();
  });
});
