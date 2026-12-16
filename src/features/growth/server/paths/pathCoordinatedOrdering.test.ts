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
  planGrowthPathCoordinatedReorder,
  planGrowthPathCoordinatedRestoration,
} from "./pathCoordinatedOrdering";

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
   Coordinated reorder no-op behavior
========================================================= */

describe("Development path coordinated reorder no-op", () => {
  it.each([
    0,
    1,
    5,
    100,
    Number.MAX_SAFE_INTEGER,
  ])(
    "preserves unchanged order %i",
    (order) => {
      const input = {
        path: createPath(),
        steps: [
          createStep(0, { order }),
        ],
      };

      expect(
        planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          "step-1",
          order,
        ),
      ).toEqual({
        stepId: "step-1",
        previousOrder: order,
        resultingOrder: order,
        changed: false,
        changes: [],
      });
    },
  );
});

/* =========================================================
   Unoccupied reorder destinations
========================================================= */

describe("Development path unoccupied coordinated reorder", () => {
  it.each([
    [0, 5],
    [1, 10],
    [2, 100],
    [4, Number.MAX_SAFE_INTEGER],
  ])(
    "moves order %i to unoccupied order %i",
    (previousOrder, resultingOrder) => {
      const input = createAggregate(5, 5);

      const stepId = `step-${previousOrder + 1}`;

      expect(
        planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          stepId,
          resultingOrder,
        ),
      ).toEqual({
        stepId,
        previousOrder,
        resultingOrder,
        changed: true,
        changes: [
          {
            stepId,
            previousOrder,
            resultingOrder,
          },
        ],
      });
    },
  );

  it("moves backward into an unoccupied position", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 10 }),
        createStep(1, { order: 20 }),
        createStep(2, { order: 30 }),
      ],
    };

    expect(
      planGrowthPathCoordinatedReorder(
        input,
        EXPECTATION,
        "step-3",
        5,
      ),
    ).toEqual({
      stepId: "step-3",
      previousOrder: 30,
      resultingOrder: 5,
      changed: true,
      changes: [
        {
          stepId: "step-3",
          previousOrder: 30,
          resultingOrder: 5,
        },
      ],
    });
  });
});

/* =========================================================
   Forward occupied reorder destinations
========================================================= */

describe("Development path coordinated forward movement", () => {
  it.each([
    [0, 1],
    [0, 2],
    [0, 4],
    [1, 3],
    [2, 4],
    [0, MAXIMUM_STEPS - 1],
  ])(
    "rotates occupied orders from %i through %i",
    (previousOrder, resultingOrder) => {
      const input = createAggregate(
        MAXIMUM_STEPS,
        5,
      );

      const stepId = `step-${previousOrder + 1}`;

      const expectedChanges = Array.from(
        {
          length:
            resultingOrder - previousOrder,
        },
        (_, index) => {
          const order =
            previousOrder + index + 1;

          return {
            stepId: `step-${order + 1}`,
            previousOrder: order,
            resultingOrder: order - 1,
          };
        },
      );

      expectedChanges.push({
        stepId,
        previousOrder,
        resultingOrder,
      });

      expect(
        planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          stepId,
          resultingOrder,
        ),
      ).toEqual({
        stepId,
        previousOrder,
        resultingOrder,
        changed: true,
        changes: expectedChanges,
      });
    },
  );
});

/* =========================================================
   Backward occupied reorder destinations
========================================================= */

describe("Development path coordinated backward movement", () => {
  it.each([
    [1, 0],
    [2, 0],
    [4, 0],
    [3, 1],
    [4, 2],
    [MAXIMUM_STEPS - 1, 0],
  ])(
    "rotates occupied orders backward from %i to %i",
    (previousOrder, resultingOrder) => {
      const input = createAggregate(
        MAXIMUM_STEPS,
        5,
      );

      const stepId = `step-${previousOrder + 1}`;

      const expectedChanges = Array.from(
        {
          length:
            previousOrder - resultingOrder,
        },
        (_, index) => {
          const order =
            previousOrder - index - 1;

          return {
            stepId: `step-${order + 1}`,
            previousOrder: order,
            resultingOrder: order + 1,
          };
        },
      );

      expectedChanges.push({
        stepId,
        previousOrder,
        resultingOrder,
      });

      expect(
        planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          stepId,
          resultingOrder,
        ),
      ).toEqual({
        stepId,
        previousOrder,
        resultingOrder,
        changed: true,
        changes: expectedChanges,
      });
    },
  );
});

/* =========================================================
   Sparse occupied ordering
========================================================= */

describe("Development path coordinated sparse ordering", () => {
  function createSparseAggregate() {
    return {
      path: createPath(),

      steps: [
        createStep(0, { order: 0 }),
        createStep(1, { order: 10 }),
        createStep(2, { order: 50 }),
        createStep(3, { order: 100 }),
      ],
    };
  }

  it("rotates existing sparse positions forward", () => {
    expect(
      planGrowthPathCoordinatedReorder(
        createSparseAggregate(),
        EXPECTATION,
        "step-1",
        50,
      ).changes,
    ).toEqual([
      {
        stepId: "step-2",
        previousOrder: 10,
        resultingOrder: 0,
      },
      {
        stepId: "step-3",
        previousOrder: 50,
        resultingOrder: 10,
      },
      {
        stepId: "step-1",
        previousOrder: 0,
        resultingOrder: 50,
      },
    ]);
  });

  it("rotates existing sparse positions backward", () => {
    expect(
      planGrowthPathCoordinatedReorder(
        createSparseAggregate(),
        EXPECTATION,
        "step-4",
        10,
      ).changes,
    ).toEqual([
      {
        stepId: "step-3",
        previousOrder: 50,
        resultingOrder: 100,
      },
      {
        stepId: "step-2",
        previousOrder: 10,
        resultingOrder: 50,
      },
      {
        stepId: "step-4",
        previousOrder: 100,
        resultingOrder: 10,
      },
    ]);
  });

  it("changes only the target for an unoccupied sparse destination", () => {
    expect(
      planGrowthPathCoordinatedReorder(
        createSparseAggregate(),
        EXPECTATION,
        "step-1",
        25,
      ).changes,
    ).toEqual([
      {
        stepId: "step-1",
        previousOrder: 0,
        resultingOrder: 25,
      },
    ]);
  });

  it("does not include archived siblings in rotations", () => {
    const input = createSparseAggregate();

    input.steps.push(
      createStep(4, {
        order: 10,
        archivedAt: ARCHIVED_AT,
      }),

      createStep(5, {
        order: 50,
        archivedAt: ARCHIVED_AT,
      }),
    );

    const plan = planGrowthPathCoordinatedReorder(
      input,
      EXPECTATION,
      "step-1",
      50,
    );

    expect(
      plan.changes.map(
        (change) => change.stepId,
      ),
    ).toEqual([
      "step-2",
      "step-3",
      "step-1",
    ]);
  });
});

/* =========================================================
   Historical restoration without collisions
========================================================= */

describe("Development path unoccupied restoration planning", () => {
  it.each([
    0,
    1,
    5,
    100,
    Number.MAX_SAFE_INTEGER,
  ])(
    "preserves unoccupied historical order %i",
    (order) => {
      const input = {
        path: createPath(),

        steps: [
          createStep(0, {
            order,
            archivedAt: ARCHIVED_AT,
          }),
        ],
      };

      expect(
        planGrowthPathCoordinatedRestoration(
          input,
          EXPECTATION,
          "step-1",
        ),
      ).toEqual({
        stepId: "step-1",
        restorationOrder: order,
        changes: [],
      });
    },
  );

  it.each([0, 2, 4])(
    "restores a vacant position %i",
    (order) => {
      const input = createAggregate(5);

      input.steps[order] = createStep(order, {
        archivedAt: ARCHIVED_AT,
      });

      expect(
        planGrowthPathCoordinatedRestoration(
          input,
          EXPECTATION,
          `step-${order + 1}`,
        ),
      ).toEqual({
        stepId: `step-${order + 1}`,
        restorationOrder: order,
        changes: [],
      });
    },
  );
});

/* =========================================================
   Historical restoration with collisions
========================================================= */

describe("Development path occupied restoration planning", () => {
  it.each([
    [1, 0],
    [5, 0],
    [5, 2],
    [5, 4],
    [50, 25],
    [MAXIMUM_STEPS - 1, 0],
  ])(
    "frees order %i-step aggregate at position %i",
    (count, restorationOrder) => {
      const input = createAggregate(count);

      const stepId = `step-${count + 1}`;

      input.steps.push(
        createStep(count, {
          order: restorationOrder,
          archivedAt: ARCHIVED_AT,
        }),
      );

      const expectedChanges = Array.from(
        {
          length: count - restorationOrder,
        },
        (_, index) => {
          const order = count - index - 1;

          return {
            stepId: `step-${order + 1}`,
            previousOrder: order,
            resultingOrder: order + 1,
          };
        },
      );

      expect(
        planGrowthPathCoordinatedRestoration(
          input,
          EXPECTATION,
          stepId,
        ),
      ).toEqual({
        stepId,
        restorationOrder,
        changes: expectedChanges,
      });
    },
  );

  it("stops shifting siblings at the first available gap", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 0 }),
        createStep(1, { order: 1 }),
        createStep(2, { order: 2 }),
        createStep(3, { order: 5 }),

        createStep(4, {
          order: 1,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expect(
      planGrowthPathCoordinatedRestoration(
        input,
        EXPECTATION,
        "step-5",
      ),
    ).toEqual({
      stepId: "step-5",
      restorationOrder: 1,
      changes: [
        {
          stepId: "step-3",
          previousOrder: 2,
          resultingOrder: 3,
        },
        {
          stepId: "step-2",
          previousOrder: 1,
          resultingOrder: 2,
        },
      ],
    });
  });

  it("preserves other archived siblings", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 1 }),

        createStep(1, {
          order: 1,
          archivedAt: ARCHIVED_AT,
        }),

        createStep(2, {
          order: 2,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expect(
      planGrowthPathCoordinatedRestoration(
        input,
        EXPECTATION,
        "step-2",
      ),
    ).toEqual({
      stepId: "step-2",
      restorationOrder: 1,
      changes: [
        {
          stepId: "step-1",
          previousOrder: 1,
          resultingOrder: 2,
        },
      ],
    });
  });
});

/* =========================================================
   Numerical exhaustion
========================================================= */

describe("Development path coordinated ordering exhaustion", () => {
  const maximum = Number.MAX_SAFE_INTEGER;

  it("rotates occupied maximum order without overflow", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 0 }),
        createStep(1, { order: maximum }),
      ],
    };

    expect(
      planGrowthPathCoordinatedReorder(
        input,
        EXPECTATION,
        "step-1",
        maximum,
      ).changes,
    ).toEqual([
      {
        stepId: "step-2",
        previousOrder: maximum,
        resultingOrder: 0,
      },
      {
        stepId: "step-1",
        previousOrder: 0,
        resultingOrder: maximum,
      },
    ]);
  });

  it("shifts a sibling into the maximum available order", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, {
          order: maximum - 1,
        }),

        createStep(1, {
          order: maximum - 1,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expect(
      planGrowthPathCoordinatedRestoration(
        input,
        EXPECTATION,
        "step-2",
      ).changes,
    ).toEqual([
      {
        stepId: "step-1",
        previousOrder: maximum - 1,
        resultingOrder: maximum,
      },
    ]);
  });

  it.each([0, 1, 2, 5])(
    "rejects exhausted restoration chain of distance %i",
    (distance) => {
      const restorationOrder =
        maximum - distance;

      const input = {
        path: createPath(),

        steps: [
          ...Array.from(
            { length: distance + 1 },
            (_, index) =>
              createStep(index, {
                order: restorationOrder + index,
              }),
          ),

          createStep(distance + 1, {
            order: restorationOrder,
            archivedAt: ARCHIVED_AT,
          }),
        ],
      };

      const before = structuredClone(input);

      expectError(
        () =>
          planGrowthPathCoordinatedRestoration(
            input,
            EXPECTATION,
            `step-${distance + 2}`,
          ),
        "LIMIT_EXCEEDED",
      );

      expect(input).toEqual(before);
    },
  );
});

/* =========================================================
   Target lifecycle restrictions
========================================================= */

describe("Development path coordinated target restrictions", () => {
  it("rejects archived reorder targets", () => {
    const input = createAggregate(5, 5);

    expectError(
      () =>
        planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          "step-6",
          0,
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects nonarchived restoration targets", () => {
    const input = createAggregate(5);

    expectError(
      () =>
        planGrowthPathCoordinatedRestoration(
          input,
          EXPECTATION,
          "step-1",
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects missing reorder targets", () => {
    expectError(
      () =>
        planGrowthPathCoordinatedReorder(
          createAggregate(5),
          EXPECTATION,
          "missing-step",
          0,
        ),
      "NOT_FOUND",
    );
  });

  it("rejects missing restoration targets", () => {
    expectError(
      () =>
        planGrowthPathCoordinatedRestoration(
          createAggregate(5, 5),
          EXPECTATION,
          "missing-step",
        ),
      "NOT_FOUND",
    );
  });
});

/* =========================================================
   Planner immutability and determinism
========================================================= */

describe("Development path coordinated planner isolation", () => {
  it.each([
    "forward",
    "backward",
    "restoration",
  ] as const)(
    "preserves input during %s planning",
    (operation) => {
      const input = createAggregate(5, 5);

      input.steps[5] = createStep(5, {
        order: 2,
        archivedAt: ARCHIVED_AT,
      });

      const before = structuredClone(input);

      switch (operation) {
        case "forward":
          planGrowthPathCoordinatedReorder(
            input,
            EXPECTATION,
            "step-1",
            4,
          );
          break;

        case "backward":
          planGrowthPathCoordinatedReorder(
            input,
            EXPECTATION,
            "step-5",
            0,
          );
          break;

        case "restoration":
          planGrowthPathCoordinatedRestoration(
            input,
            EXPECTATION,
            "step-6",
          );
          break;
      }

      expect(input).toEqual(before);
    },
  );

  it("produces identical plans for reversed collections", () => {
    const input = createAggregate(5, 5);

    input.steps[5] = createStep(5, {
      order: 2,
      archivedAt: ARCHIVED_AT,
    });

    function calculatePlans() {
      return {
        forward: planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          "step-1",
          4,
        ),

        backward: planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          "step-5",
          0,
        ),

        restoration:
          planGrowthPathCoordinatedRestoration(
            input,
            EXPECTATION,
            "step-6",
          ),
      };
    }

    const before = calculatePlans();

    input.steps.reverse();

    expect(calculatePlans()).toEqual(before);
  });

  it("accepts frozen aggregate containers", () => {
    const input = createAggregate(5, 5);

    input.steps[5] = createStep(5, {
      order: 2,
      archivedAt: ARCHIVED_AT,
    });

    Object.freeze(input.path);

    for (const step of input.steps) {
      Object.freeze(step.entity);
      Object.freeze(step);
    }

    Object.freeze(input.steps);
    Object.freeze(input);

    expect(
      planGrowthPathCoordinatedReorder(
        input,
        EXPECTATION,
        "step-1",
        4,
      ).changes,
    ).toHaveLength(5);

    expect(
      planGrowthPathCoordinatedRestoration(
        input,
        EXPECTATION,
        "step-6",
      ).changes,
    ).toHaveLength(3);
  });
});

/* =========================================================
   Final-state invariant helpers
========================================================= */

type TestAggregate = ReturnType<typeof createAggregate>;

type TestOrderChange = {
  readonly stepId: string;
  readonly previousOrder: number;
  readonly resultingOrder: number;
};

function applyPlannedOrderChanges(
  input: TestAggregate,
  changes: readonly TestOrderChange[],
): TestAggregate {
  const result = structuredClone(input);

  const changedIds = new Set<string>();

  for (const change of changes) {
    expect(
      changedIds.has(change.stepId),
    ).toBe(false);

    changedIds.add(change.stepId);

    const target = result.steps.find(
      (loaded) =>
        loaded.entity.id === change.stepId,
    );

    expect(target).toBeDefined();

    if (!target) {
      throw new Error("Missing planned target.");
    }

    expect(
      target.entity.archivedAt,
    ).toBeUndefined();

    expect(
      target.entity.order,
    ).toBe(change.previousOrder);

    expect(
      change.resultingOrder,
    ).not.toBe(change.previousOrder);

    expect(
      Number.isSafeInteger(
        change.resultingOrder,
      ),
    ).toBe(true);

    expect(
      change.resultingOrder,
    ).toBeGreaterThanOrEqual(0);

    target.entity.order =
      change.resultingOrder;
  }

  return result;
}

function activeStepIds(
  input: TestAggregate,
): string[] {
  return input.steps
    .filter(
      (loaded) =>
        loaded.entity.archivedAt === undefined,
    )
    .sort(
      (left, right) =>
        left.entity.order - right.entity.order,
    )
    .map(
      (loaded) => loaded.entity.id,
    );
}

function assertFinalOrdering(
  input: TestAggregate,
): void {
  const orders = input.steps
    .filter(
      (loaded) =>
        loaded.entity.archivedAt === undefined,
    )
    .map(
      (loaded) => loaded.entity.order,
    );

  expect(
    new Set(orders).size,
  ).toBe(orders.length);

  for (const order of orders) {
    expect(
      Number.isSafeInteger(order),
    ).toBe(true);

    expect(order).toBeGreaterThanOrEqual(0);
  }
}

function assertOnlyPlannedOrdersChanged(
  before: TestAggregate,
  after: TestAggregate,
  changes: readonly TestOrderChange[],
): void {
  expect(after.path).toEqual(before.path);

  expect(after.steps).toHaveLength(
    before.steps.length,
  );

  const changesById = new Map(
    changes.map(
      (change) => [change.stepId, change],
    ),
  );

  for (
    let index = 0;
    index < before.steps.length;
    index += 1
  ) {
    const original = before.steps[index];

    const change = changesById.get(
      original.entity.id,
    );

    expect(after.steps[index]).toEqual(
      change
        ? {
            ...original,

            entity: {
              ...original.entity,
              order: change.resultingOrder,
            },
          }
        : original,
    );
  }
}

/* =========================================================
   Exhaustive small-aggregate reorder invariants
========================================================= */

describe("Development path coordinated reorder invariants", () => {
  for (const count of [1, 2, 3, 5, 10]) {
    for (
      let source = 0;
      source < count;
      source += 1
    ) {
      for (
        let destination = 0;
        destination < count;
        destination += 1
      ) {
        it(
          `preserves invariants for ${count} steps (${source} -> ${destination})`,
          () => {
            const input = createAggregate(
              count,
              3,
            );

            const before =
              structuredClone(input);

            const stepId =
              `step-${source + 1}`;

            const plan =
              planGrowthPathCoordinatedReorder(
                input,
                EXPECTATION,
                stepId,
                destination,
              );

            const result =
              applyPlannedOrderChanges(
                input,
                plan.changes,
              );

            const expectedIds =
              activeStepIds(input);

            const [moved] =
              expectedIds.splice(source, 1);

            expectedIds.splice(
              destination,
              0,
              moved,
            );

            expect(
              activeStepIds(result),
            ).toEqual(expectedIds);

            assertFinalOrdering(result);

            assertOnlyPlannedOrdersChanged(
              input,
              result,
              plan.changes,
            );

            expect(plan.changed).toBe(
              source !== destination,
            );

            expect(
              plan.changes,
            ).toHaveLength(
              source === destination
                ? 0
                : Math.abs(
                    destination - source,
                  ) + 1,
            );

            expect(input).toEqual(before);
          },
        );
      }
    }
  }
});

/* =========================================================
   Sparse occupied reorder invariants
========================================================= */

describe("Development path sparse reorder invariants", () => {
  const orders = [
    0,
    5,
    20,
    100,
    Number.MAX_SAFE_INTEGER,
  ];

  for (
    let source = 0;
    source < orders.length;
    source += 1
  ) {
    for (
      let destination = 0;
      destination < orders.length;
      destination += 1
    ) {
      it(
        `preserves sparse positions (${source} -> ${destination})`,
        () => {
          const input = {
            path: createPath(),

            steps: orders.map(
              (order, index) =>
                createStep(index, { order }),
            ),
          };

          const plan =
            planGrowthPathCoordinatedReorder(
              input,
              EXPECTATION,
              `step-${source + 1}`,
              orders[destination],
            );

          const result =
            applyPlannedOrderChanges(
              input,
              plan.changes,
            );

          assertFinalOrdering(result);

          const expectedIds =
            activeStepIds(input);

          const [moved] =
            expectedIds.splice(source, 1);

          expectedIds.splice(
            destination,
            0,
            moved,
          );

          expect(
            activeStepIds(result),
          ).toEqual(expectedIds);

          expect(
            result.steps
              .map(
                (loaded) =>
                  loaded.entity.order,
              )
              .sort(
                (left, right) =>
                  left - right,
              ),
          ).toEqual(orders);

          assertOnlyPlannedOrdersChanged(
            input,
            result,
            plan.changes,
          );
        },
      );
    }
  }
});

/* =========================================================
   Full-capacity reorder invariants
========================================================= */

describe("Development path full-capacity reorder invariants", () => {
  it.each([
    [0, 199],
    [199, 0],
    [50, 150],
    [150, 50],
    [99, 100],
    [100, 99],
    [0, 0],
    [199, 199],
  ])(
    "preserves 200 active steps (%i -> %i)",
    (source, destination) => {
      const input = createAggregate(
        MAXIMUM_STEPS,
        100,
      );

      const plan =
        planGrowthPathCoordinatedReorder(
          input,
          EXPECTATION,
          `step-${source + 1}`,
          destination,
        );

      const result =
        applyPlannedOrderChanges(
          input,
          plan.changes,
        );

      const expectedIds =
        activeStepIds(input);

      const [moved] =
        expectedIds.splice(source, 1);

      expectedIds.splice(
        destination,
        0,
        moved,
      );

      expect(
        activeStepIds(result),
      ).toEqual(expectedIds);

      assertFinalOrdering(result);

      assertOnlyPlannedOrdersChanged(
        input,
        result,
        plan.changes,
      );

      expect(
        plan.changes.length,
      ).toBeLessThanOrEqual(
        MAXIMUM_STEPS,
      );
    },
  );
});

/* =========================================================
   Restoration final-state invariants
========================================================= */

describe("Development path coordinated restoration invariants", () => {
  for (const count of [1, 2, 3, 5, 10]) {
    for (
      let order = 0;
      order <= count;
      order += 1
    ) {
      it(
        `restores historical order ${order} with ${count} active steps`,
        () => {
          const input = createAggregate(
            count,
            3,
          );

          const targetId =
            `step-${count + 1}`;

          input.steps[count] = createStep(
            count,
            {
              order,
              archivedAt: ARCHIVED_AT,
            },
          );

          const before =
            structuredClone(input);

          const plan =
            planGrowthPathCoordinatedRestoration(
              input,
              EXPECTATION,
              targetId,
            );

          const result =
            applyPlannedOrderChanges(
              input,
              plan.changes,
            );

          assertOnlyPlannedOrdersChanged(
            input,
            result,
            plan.changes,
          );

          /*
           * Verify that sibling moves can be
           * applied in their planned sequence
           * without introducing collisions.
           */

          const occupied = new Set(
            input.steps
              .filter(
                (loaded) =>
                  loaded.entity.archivedAt ===
                  undefined,
              )
              .map(
                (loaded) =>
                  loaded.entity.order,
              ),
          );

          for (const change of plan.changes) {
            expect(
              occupied.has(
                change.previousOrder,
              ),
            ).toBe(true);

            occupied.delete(
              change.previousOrder,
            );

            expect(
              occupied.has(
                change.resultingOrder,
              ),
            ).toBe(false);

            occupied.add(
              change.resultingOrder,
            );
          }

          expect(
            occupied.has(order),
          ).toBe(false);

          const restored =
            result.steps[count].entity;

          Reflect.deleteProperty(
            restored,
            "archivedAt",
          );

          expect(restored.order).toBe(order);

          assertFinalOrdering(result);

          const expectedIds =
            activeStepIds(input);

          expectedIds.splice(
            order,
            0,
            targetId,
          );

          expect(
            activeStepIds(result),
          ).toEqual(expectedIds);

          expect(
            plan.changes,
          ).toHaveLength(count - order);

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Invalid request boundaries
========================================================= */

describe("Development path coordinated request validation", () => {
  const invalidOrders: readonly unknown[] = [
    undefined,
    null,
    -1,
    -100,
    0.5,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "0",
    "1",
    "",
    true,
    false,
    {},
    [],
    BigInt(1),
    Symbol("order"),
  ];

  it.each(
    invalidOrders.map(
      (value, index) => ({ value, index }),
    ),
  )(
    "rejects invalid requested order $index",
    ({ value }) => {
      expectError(
        () =>
          planGrowthPathCoordinatedReorder(
            createAggregate(5),
            EXPECTATION,
            "step-1",
            value as number,
          ),
        "VALIDATION_FAILED",
      );
    },
  );

  const invalidIds: readonly unknown[] = [
    undefined,
    null,
    "",
    " ",
    "/",
    "invalid/id",
    ".",
    "..",
    " step-1",
    "step-1 ",
    123,
    true,
    {},
    [],
    BigInt(1),
    Symbol("step"),
  ];

  for (const operation of [
    "reorder",
    "restoration",
  ] as const) {
    it.each(
      invalidIds.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects invalid identifier $index during ${operation}`,
      ({ value }) => {
        const input = createAggregate(5, 5);

        expectError(
          () =>
            operation === "reorder"
              ? planGrowthPathCoordinatedReorder(
                  input,
                  EXPECTATION,
                  value as string,
                  4,
                )
              : planGrowthPathCoordinatedRestoration(
                  input,
                  EXPECTATION,
                  value as string,
                ),
          "VALIDATION_FAILED",
        );
      },
    );
  }
});

/* =========================================================
   Stored corruption propagation
========================================================= */

describe("Development path coordinated planner integrity", () => {
  for (const corruption of [
    "foreign parent owner",
    "foreign parent identifier",
    "foreign step owner",
    "foreign step parent",
    "duplicate identifier",
    "duplicate active order",
    "invalid active order",
    "invalid archived order",
  ] as const) {
    for (const operation of [
      "reorder",
      "restoration",
    ] as const) {
      it(
        `rejects ${corruption} during ${operation}`,
        () => {
          const input = createAggregate(5, 5);

          switch (corruption) {
            case "foreign parent owner":
              input.path = createPath({
                userId: "foreign-user",
              });
              break;

            case "foreign parent identifier":
              input.path = createPath({
                id: "foreign-path",
              });
              break;

            case "foreign step owner":
              input.steps[2] = createStep(2, {
                userId: "foreign-user",
              });
              break;

            case "foreign step parent":
              input.steps[2] = createStep(2, {
                pathId: "foreign-path",
              });
              break;

            case "duplicate identifier":
              input.steps.push(input.steps[0]);
              break;

            case "duplicate active order":
              input.steps[2] = createStep(2, {
                order: 0,
              });
              break;

            case "invalid active order":
              input.steps[2].entity.order = -1;
              break;

            case "invalid archived order":
              input.steps[5].entity.order = -1;
              break;
          }

          const before =
            structuredClone(input);

          expectError(
            () =>
              operation === "reorder"
                ? planGrowthPathCoordinatedReorder(
                    input,
                    EXPECTATION,
                    "step-1",
                    4,
                  )
                : planGrowthPathCoordinatedRestoration(
                    input,
                    EXPECTATION,
                    "step-6",
                  ),
            "INTEGRITY_ERROR",
          );

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Validation precedence
========================================================= */

describe("Development path coordinated planner precedence", () => {
  it.each([
    undefined,
    null,
    -1,
    NaN,
    Infinity,
  ])(
    "prioritizes stored corruption over invalid order %s",
    (value) => {
      const input = createAggregate(5);

      input.steps[2] = createStep(2, {
        order: 0,
      });

      expectError(
        () =>
          planGrowthPathCoordinatedReorder(
            input,
            EXPECTATION,
            "step-1",
            value as number,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  for (const operation of [
    "reorder",
    "restoration",
  ] as const) {
    it.each([
      "",
      "invalid/id",
      "missing-step",
    ])(
      `prioritizes stored corruption over target %s during ${operation}`,
      (stepId) => {
        const input = createAggregate(5);

        input.steps[2] = createStep(2, {
          order: 0,
        });

        expectError(
          () =>
            operation === "reorder"
              ? planGrowthPathCoordinatedReorder(
                  input,
                  EXPECTATION,
                  stepId,
                  4,
                )
              : planGrowthPathCoordinatedRestoration(
                  input,
                  EXPECTATION,
                  stepId,
                ),
          "INTEGRITY_ERROR",
        );
      },
    );
  }
});

/* =========================================================
   Negative zero normalization
========================================================= */

describe("Development path coordinated zero normalization", () => {
  it("preserves zero during an unchanged negative-zero request", () => {
    const plan =
      planGrowthPathCoordinatedReorder(
        createAggregate(1),
        EXPECTATION,
        "step-1",
        -0,
      );

    expect(plan.changed).toBe(false);

    expect(
      Object.is(plan.resultingOrder, 0),
    ).toBe(true);

    expect(plan.changes).toEqual([]);
  });

  it("normalizes a changed negative-zero destination", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 5 }),
      ],
    };

    const plan =
      planGrowthPathCoordinatedReorder(
        input,
        EXPECTATION,
        "step-1",
        -0,
      );

    expect(plan.changed).toBe(true);

    expect(
      Object.is(plan.resultingOrder, 0),
    ).toBe(true);

    expect(
      Object.is(
        plan.changes[0].resultingOrder,
        0,
      ),
    ).toBe(true);
  });
});
