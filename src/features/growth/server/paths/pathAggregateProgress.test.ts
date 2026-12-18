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
   Basic aggregate progress
========================================================= */

describe("Development path aggregate progress", () => {
  const cases: ReadonlyArray<{
    label: string;
    states: readonly ProgressStepState[];
    totalSteps: number;
    completedSteps: number;
    progressBasisPoints: number;
  }> = [
    {
      label: "empty aggregate",
      states: [],
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    {
      label: "one not-started step",
      states: ["not-started"],
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    {
      label: "one in-progress step",
      states: ["in-progress"],
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    {
      label: "one completed step",
      states: ["completed"],
      totalSteps: 1,
      completedSteps: 1,
      progressBasisPoints: 10000,
    },
    {
      label: "half completed",
      states: [
        "completed",
        "not-started",
      ],
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    },
    {
      label: "one third completed",
      states: [
        "completed",
        "not-started",
        "in-progress",
      ],
      totalSteps: 3,
      completedSteps: 1,
      progressBasisPoints: 3333,
    },
    {
      label: "two thirds completed",
      states: [
        "completed",
        "completed",
        "in-progress",
      ],
      totalSteps: 3,
      completedSteps: 2,
      progressBasisPoints: 6666,
    },
    {
      label: "all completed",
      states: [
        "completed",
        "completed",
        "completed",
      ],
      totalSteps: 3,
      completedSteps: 3,
      progressBasisPoints: 10000,
    },
    {
      label: "all in progress",
      states: [
        "in-progress",
        "in-progress",
        "in-progress",
      ],
      totalSteps: 3,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    {
      label: "one seventh completed",
      states: [
        "completed",
        "not-started",
        "not-started",
        "not-started",
        "not-started",
        "not-started",
        "not-started",
      ],
      totalSteps: 7,
      completedSteps: 1,
      progressBasisPoints: 1428,
    },
  ];

  it.each(cases)(
    "projects $label",
    ({
      states,
      totalSteps,
      completedSteps,
      progressBasisPoints,
    }) => {
      expect(
        project(
          createProgressAggregate(states),
        ),
      ).toEqual({
        totalSteps,
        completedSteps,
        progressBasisPoints,
      });
    },
  );
});

/* =========================================================
   Archived step contribution
========================================================= */

describe("Development path archived progress", () => {
  it.each([
    "archived-not-started",
    "archived-in-progress",
    "archived-completed",
  ] as const)(
    "excludes %s from both counters",
    (state) => {
      expect(
        project(
          createProgressAggregate([state]),
        ),
      ).toEqual({
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      });
    },
  );

  it("excludes every archived lifecycle state", () => {
    const input = createProgressAggregate([
      "archived-not-started",
      "archived-in-progress",
      "archived-completed",
    ]);

    expect(project(input)).toEqual({
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("excludes archived completed steps from the numerator", () => {
    const input = createProgressAggregate([
      "not-started",
      "archived-completed",
    ]);

    expect(project(input)).toEqual({
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("excludes archived incomplete steps from the denominator", () => {
    const input = createProgressAggregate([
      "completed",
      "archived-not-started",
      "archived-in-progress",
    ]);

    expect(project(input)).toEqual({
      totalSteps: 1,
      completedSteps: 1,
      progressBasisPoints: 10000,
    });
  });

  it("projects mixed active and archived states", () => {
    const input = createProgressAggregate([
      "not-started",
      "in-progress",
      "completed",
      "archived-not-started",
      "archived-in-progress",
      "archived-completed",
    ]);

    expect(project(input)).toEqual({
      totalSteps: 3,
      completedSteps: 1,
      progressBasisPoints: 3333,
    });
  });

  it("preserves progress for an archived parent", () => {
    const input = createProgressAggregate(
      [
        "completed",
        "not-started",
      ],
      {
        status: "active",
        startedAt: CREATED_AT,
        archivedAt: ARCHIVED_AT,
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      },
    );

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });
});

/* =========================================================
   Independence from stored parent counters
========================================================= */

describe("Development path independent progress projection", () => {
  it("calculates progress despite understated stored counters", () => {
    const input = createProgressAggregate([
      "completed",
      "not-started",
    ]);

    expect(input.path.entity.totalSteps).toBe(0);

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });

  it("calculates progress despite overstated stored counters", () => {
    const input = createProgressAggregate(
      ["not-started"],
      {
        totalSteps: 100,
      },
    );

    expect(project(input)).toEqual({
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("calculates progress despite inaccurate stored completion", () => {
    const input = createProgressAggregate(
      [
        "not-started",
        "not-started",
      ],
      {
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      },
    );

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("does not automatically complete a path", () => {
    const input = createProgressAggregate(
      ["completed"],
      {
        status: "active",
        startedAt: CREATED_AT,
      },
    );

    expect(
      project(input).progressBasisPoints,
    ).toBe(10000);

    expect(input.path.entity.status).toBe(
      "active",
    );

    expect(
      input.path.entity.completedAt,
    ).toBeUndefined();
  });

  it("does not automatically start a path", () => {
    const input = createProgressAggregate([
      "in-progress",
    ]);

    expect(project(input)).toEqual({
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    });

    expect(input.path.entity.status).toBe(
      "planned",
    );

    expect(
      input.path.entity.startedAt,
    ).toBeUndefined();
  });
});

/* =========================================================
   Active step capacity boundaries
========================================================= */

describe("Development path progress capacity", () => {
  it.each([0, 1, 50, 199, 200])(
    "projects %i active incomplete steps",
    (count) => {
      const input = createAggregate(count);

      expect(project(input)).toEqual({
        totalSteps: count,
        completedSteps: 0,
        progressBasisPoints: 0,
      });
    },
  );

  it.each([201, 202, 250])(
    "rejects %i active steps",
    (count) => {
      const input = createAggregate(count);

      expectError(
        () => project(input),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("accepts maximum active capacity with archived history", () => {
    const input = createAggregate(
      MAXIMUM_STEPS,
      500,
    );

    expect(project(input)).toEqual({
      totalSteps: MAXIMUM_STEPS,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("accepts maximum completed capacity", () => {
    const input = createProgressAggregate(
      Array.from(
        { length: MAXIMUM_STEPS },
        () => "completed" as const,
      ),
    );

    expect(project(input)).toEqual({
      totalSteps: MAXIMUM_STEPS,
      completedSteps: MAXIMUM_STEPS,
      progressBasisPoints: 10000,
    });
  });

  it("projects one completed step at maximum capacity", () => {
    const input = createProgressAggregate([
      "completed",
      ...Array.from(
        { length: MAXIMUM_STEPS - 1 },
        () => "not-started" as const,
      ),
    ]);

    expect(project(input)).toEqual({
      totalSteps: MAXIMUM_STEPS,
      completedSteps: 1,
      progressBasisPoints: 50,
    });
  });
});

/* =========================================================
   Stored membership and integrity
========================================================= */

describe("Development path progress integrity", () => {
  it("rejects duplicate step identifiers", () => {
    const input = createAggregate(2);

    input.steps[1] = input.steps[0];

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a foreign path step", () => {
    const input = createAggregate(1);

    input.steps[0] = createStep(0, {
      pathId: "foreign-path",
    });

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a foreign owner step", () => {
    const input = createAggregate(1);

    input.steps[0] = createStep(0, {
      userId: "foreign-user",
    });

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects malformed parent progress", () => {
    const input = createAggregate(1);

    input.path.entity.progressBasisPoints = 1;

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects completed steps without completion timestamps", () => {
    const input = createAggregate(1);

    input.steps[0].entity.status = "completed";

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects malformed archived steps", () => {
    const input = createAggregate(0, 1);

    input.steps[0].entity.status = "completed";

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Projection isolation and determinism
========================================================= */

describe("Development path progress projection isolation", () => {
  it("does not mutate the supplied aggregate", () => {
    const input = createProgressAggregate([
      "completed",
      "in-progress",
      "archived-completed",
    ]);

    const before = structuredClone(input);

    project(input);

    expect(input).toEqual(before);
  });

  it("returns independent projection objects", () => {
    const input = createAggregate(2);

    const first = project(input);
    const second = project(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("is independent of collection ordering", () => {
    const input = createProgressAggregate([
      "completed",
      "not-started",
      "in-progress",
      "archived-completed",
    ]);

    const expected = project(input);

    input.steps.reverse();

    expect(project(input)).toEqual(expected);
  });

  it("accepts frozen aggregate structures", () => {
    const input = createProgressAggregate([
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

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });

  it("does not mutate input when projection fails", () => {
    const input = createAggregate(201);

    const before = structuredClone(input);

    expectError(
      () => project(input),
      "INTEGRITY_ERROR",
    );

    expect(input).toEqual(before);
  });
});

/* =========================================================
   Projection responsibility boundaries
========================================================= */

describe("Development path progress projection scope", () => {
  it("does not enforce aggregate ordering uniqueness", () => {
    const input = createAggregate(2);

    input.steps[1].entity.order = 0;

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("does not enforce dependency reference existence", () => {
    const input = createAggregate(2);

    input.steps[1].entity.dependencyIds = [
      "missing-step",
    ];

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("does not enforce aggregate dependency acyclicity", () => {
    const input = createAggregate(2);

    input.steps[0].entity.dependencyIds = [
      "step-2",
    ];

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });
});

/* =========================================================
   Independent progress reference implementation
========================================================= */

function referenceProgress(
  states: readonly ProgressStepState[],
) {
  const active = states.filter(
    (state) => !state.startsWith("archived-"),
  );

  const completed = active.filter(
    (state) => state === "completed",
  );

  return {
    totalSteps: active.length,

    completedSteps: completed.length,

    progressBasisPoints:
      active.length === 0
        ? 0
        : Math.floor(
            (completed.length * 10000) /
              active.length,
          ),
  };
}

/* =========================================================
   Exhaustive permitted progress ratios

   Every completed step count from zero through the
   corresponding total step count is verified.
========================================================= */

describe("Development path exhaustive progress ratios", () => {
  for (
    let total = 0;
    total <= MAXIMUM_STEPS;
    total += 1
  ) {
    for (
      let completed = 0;
      completed <= total;
      completed += 1
    ) {
      it(
        `projects ${completed} completed out of ${total} steps`,
        () => {
          const states: ProgressStepState[] =
            Array.from(
              { length: total },
              (_, index) =>
                index < completed
                  ? "completed"
                  : index % 2 === 0
                    ? "not-started"
                    : "in-progress",
            );

          const input =
            createProgressAggregate(states);

          expect(project(input)).toEqual(
            referenceProgress(states),
          );
        },
      );
    }
  }
});

/* =========================================================
   Exhaustive lifecycle state combinations

   Each step can occupy one of six combinations of
   lifecycle status and archival state.
========================================================= */

const ALL_PROGRESS_STATES: readonly ProgressStepState[] = [
  "not-started",
  "in-progress",
  "completed",
  "archived-not-started",
  "archived-in-progress",
  "archived-completed",
];

function enumerateProgressStates(
  count: number,
  index: number,
): ProgressStepState[] {
  const states: ProgressStepState[] = [];

  let remaining = index;

  for (
    let position = 0;
    position < count;
    position += 1
  ) {
    states.push(
      ALL_PROGRESS_STATES[
        remaining % ALL_PROGRESS_STATES.length
      ],
    );

    remaining = Math.floor(
      remaining / ALL_PROGRESS_STATES.length,
    );
  }

  return states;
}

describe("Development path exhaustive lifecycle progress", () => {
  for (const count of [1, 2, 3, 4, 5]) {
    const combinations =
      ALL_PROGRESS_STATES.length ** count;

    for (
      let index = 0;
      index < combinations;
      index += 1
    ) {
      it(
        `projects ${count} lifecycle states, combination ${index}`,
        () => {
          const states =
            enumerateProgressStates(
              count,
              index,
            );

          const input =
            createProgressAggregate(states);

          expect(project(input)).toEqual(
            referenceProgress(states),
          );
        },
      );
    }
  }
});

/* =========================================================
   Large historical collections
========================================================= */

describe("Development path historical progress boundaries", () => {
  it.each([500, 1000, 2000, 5000])(
    "excludes %i archived steps",
    (count) => {
      const states: ProgressStepState[] =
        Array.from(
          { length: count },
          (_, index) =>
            ALL_PROGRESS_STATES[
              3 + (index % 3)
            ],
        );

      expect(
        project(
          createProgressAggregate(states),
        ),
      ).toEqual({
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      });
    },
  );

  it.each([500, 1000, 2000, 5000])(
    "preserves active progress with %i archived steps",
    (count) => {
      const states: ProgressStepState[] = [
        "completed",
        "not-started",
        "in-progress",

        ...Array.from(
          { length: count },
          (_, index) =>
            ALL_PROGRESS_STATES[
              3 + (index % 3)
            ],
        ),
      ];

      expect(
        project(
          createProgressAggregate(states),
        ),
      ).toEqual({
        totalSteps: 3,
        completedSteps: 1,
        progressBasisPoints: 3333,
      });
    },
  );

  it.each([500, 1000, 2000, 5000])(
    "accepts maximum active capacity with %i archived steps",
    (count) => {
      const states: ProgressStepState[] = [
        ...Array.from(
          { length: MAXIMUM_STEPS },
          (_, index): ProgressStepState =>
            index % 2 === 0
              ? "completed"
              : "in-progress",
        ),

        ...Array.from(
          { length: count },
          (_, index) =>
            ALL_PROGRESS_STATES[
              3 + (index % 3)
            ],
        ),
      ];

      expect(
        project(
          createProgressAggregate(states),
        ),
      ).toEqual({
        totalSteps: MAXIMUM_STEPS,
        completedSteps: MAXIMUM_STEPS / 2,
        progressBasisPoints: 5000,
      });
    },
  );

  it.each([500, 1000, 2000, 5000])(
    "rejects active capacity overflow with %i archived steps",
    (count) => {
      const input = createAggregate(
        MAXIMUM_STEPS + 1,
        count,
      );

      expectError(
        () => project(input),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Parent lifecycle independence
========================================================= */

describe("Development path progress parent lifecycle", () => {
  const parentStates: ReadonlyArray<{
    label: string;
    overrides: Partial<GrowthPath>;
  }> = [
    {
      label: "planned",
      overrides: {
        status: "planned",
      },
    },
    {
      label: "active",
      overrides: {
        status: "active",
        startedAt: CREATED_AT,
      },
    },
    {
      label: "paused",
      overrides: {
        status: "paused",
        startedAt: CREATED_AT,
      },
    },
    {
      label: "abandoned",
      overrides: {
        status: "abandoned",
        startedAt: CREATED_AT,
      },
    },
    {
      label: "completed",
      overrides: {
        status: "completed",
        startedAt: CREATED_AT,
        completedAt: COMPLETED_AT,
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      },
    },
  ];

  for (const archived of [false, true]) {
    it.each(parentStates)(
      `projects $label parent with archived=${archived}`,
      ({ overrides }) => {
        const input = createProgressAggregate(
          [
            "completed",
            "not-started",
            "archived-completed",
          ],
          {
            ...overrides,

            ...(archived
              ? { archivedAt: ARCHIVED_AT }
              : {}),
          },
        );

        const before =
          structuredClone(input.path.entity);

        expect(project(input)).toEqual({
          totalSteps: 2,
          completedSteps: 1,
          progressBasisPoints: 5000,
        });

        expect(input.path.entity).toEqual(
          before,
        );
      },
    );
  }
});

/* =========================================================
   Projection collection order invariance
========================================================= */

describe("Development path progress ordering invariance", () => {
  const states: ProgressStepState[] = [
    "completed",
    "not-started",
    "in-progress",
    "archived-completed",
    "archived-not-started",
    "archived-in-progress",
  ];

  function permutations<T>(
    values: readonly T[],
  ): T[][] {
    if (values.length === 0) {
      return [[]];
    }

    return values.flatMap(
      (value, index) =>
        permutations(
          values.filter(
            (_, position) =>
              position !== index,
          ),
        ).map(
          (remaining) => [
            value,
            ...remaining,
          ],
        ),
    );
  }

  const orders = permutations([
    0, 1, 2, 3, 4, 5,
  ]);

  for (
    let index = 0;
    index < orders.length;
    index += 1
  ) {
    it(
      `preserves progress for collection permutation ${index}`,
      () => {
        const input =
          createProgressAggregate(states);

        const reordered = {
          path: input.path,

          steps: orders[index].map(
            (position) =>
              input.steps[position],
          ),
        };

        expect(project(reordered)).toEqual(
          referenceProgress(states),
        );
      },
    );
  }
});

/* =========================================================
   Projection result independence
========================================================= */

describe("Development path progress result isolation", () => {
  it("does not share state between projections", () => {
    const input = createProgressAggregate([
      "completed",
      "not-started",
    ]);

    const first = project(input);

    const mutable = first as {
      totalSteps: number;
      completedSteps: number;
      progressBasisPoints: number;
    };

    mutable.totalSteps = 999;
    mutable.completedSteps = 999;
    mutable.progressBasisPoints = 999;

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });

  it("reflects subsequent valid step status changes", () => {
    const input = createProgressAggregate([
      "not-started",
      "not-started",
    ]);

    const before = project(input);

    input.steps[0] = createStep(0, {
      status: "completed",
      completedAt: COMPLETED_AT,
    });

    expect(project(input)).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });

    expect(before).toEqual({
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("reflects subsequent archival changes", () => {
    const input = createProgressAggregate([
      "completed",
      "not-started",
    ]);

    const before = project(input);

    input.steps[0] = createStep(0, {
      status: "completed",
      completedAt: COMPLETED_AT,
      archivedAt: ARCHIVED_AT,
    });

    expect(project(input)).toEqual({
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    });

    expect(before).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });
});
