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
  getGrowthPathAggregateOrdering,
  assertGrowthPathAggregateOrdering,
} from "./pathAggregateOrdering";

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
   Baseline ordering projection
========================================================= */

describe("Development path aggregate ordering", () => {
  it.each([
    0,
    1,
    2,
    5,
    10,
    50,
    100,
    MAXIMUM_STEPS - 1,
    MAXIMUM_STEPS,
  ])(
    "projects %i active steps in ascending order",
    (count) => {
      const input = createAggregate(count);

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual(
        Array.from(
          { length: count },
          (_, index) => ({
            stepId: `step-${index + 1}`,
            order: index,
          }),
        ),
      );
    },
  );

  it.each([
    [0, 5],
    [1, 10],
    [50, 100],
    [199, 200],
    [200, 500],
  ])(
    "excludes archived steps (%i active, %i archived)",
    (active, archived) => {
      const input = createAggregate(
        active,
        archived,
      );

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual(
        Array.from(
          { length: active },
          (_, index) => ({
            stepId: `step-${index + 1}`,
            order: index,
          }),
        ),
      );
    },
  );
});

/* =========================================================
   Noncontiguous ordering
========================================================= */

describe("Development path ordering gaps", () => {
  it.each([
    [0],
    [5],
    [0, 2],
    [1, 10],
    [0, 5, 10],
    [10, 20, 30],
    [0, 100, 1000],
    [2, 4, 8, 16, 32],
  ])(
    "accepts noncontiguous orders %j",
    (...orders) => {
      const input = {
        path: createPath(),

        steps: orders.map(
          (order, index) =>
            createStep(index, { order }),
        ),
      };

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual(
        orders.map(
          (order, index) => ({
            stepId: `step-${index + 1}`,
            order,
          }),
        ),
      );
    },
  );
});

/* =========================================================
   Collection ordering independence
========================================================= */

describe("Development path collection ordering independence", () => {
  it.each([
    2,
    5,
    10,
    50,
    100,
    200,
  ])(
    "sorts a reversed collection of %i active steps",
    (count) => {
      const input = createAggregate(count, 5);

      const expected =
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        );

      input.steps.reverse();

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual(expected);
    },
  );

  it("sorts an arbitrarily ordered collection", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 30 }),
        createStep(1, { order: 0 }),
        createStep(2, { order: 20 }),
        createStep(3, { order: 10 }),
      ],
    };

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      ),
    ).toEqual([
      { stepId: "step-2", order: 0 },
      { stepId: "step-4", order: 10 },
      { stepId: "step-3", order: 20 },
      { stepId: "step-1", order: 30 },
    ]);
  });
});

/* =========================================================
   Active ordering collisions
========================================================= */

describe("Development path active ordering collisions", () => {
  it.each([
    [0, 0],
    [1, 1],
    [10, 10],
    [0, 1, 0],
    [0, 1, 1],
    [5, 10, 15, 5],
    [0, 10, 20, 10, 30],
  ])(
    "rejects duplicate active orders %j",
    (...orders) => {
      const input = {
        path: createPath(),

        steps: orders.map(
          (order, index) =>
            createStep(index, { order }),
        ),
      };

      expectError(
        () =>
          getGrowthPathAggregateOrdering(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );

      expectError(
        () =>
          assertGrowthPathAggregateOrdering(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Archived ordering collisions
========================================================= */

describe("Development path archived ordering collisions", () => {
  it.each([
    1,
    2,
    10,
    100,
    500,
  ])(
    "permits %i archived steps sharing an active order",
    (count) => {
      const input = {
        path: createPath(),

        steps: [
          createStep(0, { order: 5 }),

          ...Array.from(
            { length: count },
            (_, index) =>
              createStep(index + 1, {
                order: 5,
                archivedAt: ARCHIVED_AT,
              }),
          ),
        ],
      };

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual([
        { stepId: "step-1", order: 5 },
      ]);
    },
  );

  it.each([
    2,
    5,
    100,
    500,
  ])(
    "permits %i archived steps sharing a historical order",
    (count) => {
      const input = {
        path: createPath(),

        steps: Array.from(
          { length: count },
          (_, index) =>
            createStep(index, {
              order: 10,
              archivedAt: ARCHIVED_AT,
            }),
        ),
      };

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual([]);
    },
  );

  it("does not conceal active collisions behind archived steps", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 5 }),

        createStep(1, {
          order: 5,
          archivedAt: ARCHIVED_AT,
        }),

        createStep(2, { order: 5 }),
      ],
    };

    expectError(
      () =>
        assertGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Step lifecycle independence
========================================================= */

describe("Development path ordering lifecycle independence", () => {
  for (const status of [
    "not-started",
    "in-progress",
    "completed",
  ] as const) {
    for (const archived of [false, true]) {
      it(
        `handles ${status} step (archived=${archived})`,
        () => {
          const input = {
            path: createPath(),

            steps: [
              createStep(0, {
                status,
                order: 10,

                ...(status === "completed"
                  ? { completedAt: COMPLETED_AT }
                  : {}),

                ...(archived
                  ? { archivedAt: ARCHIVED_AT }
                  : {}),
              }),
            ],
          };

          expect(
            getGrowthPathAggregateOrdering(
              input,
              EXPECTATION,
            ),
          ).toEqual(
            archived
              ? []
              : [
                  {
                    stepId: "step-1",
                    order: 10,
                  },
                ],
          );
        },
      );
    }
  }
});

/* =========================================================
   Ordering immutability
========================================================= */

describe("Development path ordering immutability", () => {
  it("does not reorder the authoritative collection", () => {
    const input = createAggregate(10, 5);

    input.steps.reverse();

    const before = structuredClone(input);

    getGrowthPathAggregateOrdering(
      input,
      EXPECTATION,
    );

    assertGrowthPathAggregateOrdering(
      input,
      EXPECTATION,
    );

    expect(input).toEqual(before);
  });

  it("returns independent projections", () => {
    const input = createAggregate(5);

    const first =
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      );

    const second =
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    for (let index = 0; index < first.length; index += 1) {
      expect(first[index]).not.toBe(second[index]);
      expect(first[index]).not.toBe(
        input.steps[index].entity,
      );
    }
  });

  it("accepts frozen aggregate containers", () => {
    const input = createAggregate(10, 5);

    Object.freeze(input.path);

    for (const step of input.steps) {
      Object.freeze(step);
    }

    Object.freeze(input.steps);
    Object.freeze(input);

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      ),
    ).toHaveLength(10);
  });

  it("preserves rejected aggregate contents", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 5 }),
        createStep(1, { order: 5 }),
      ],
    };

    const before = structuredClone(input);

    expectError(
      () =>
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );

    expect(input).toEqual(before);
  });
});

/* =========================================================
   Independent aggregate responsibilities
========================================================= */

describe("Development path ordering validation scope", () => {
  it("does not independently enforce capacity", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      ),
    ).toHaveLength(MAXIMUM_STEPS + 1);
  });

  it("does not rely on stored parent progress", () => {
    const input = createAggregate(
      5,
      10,
      { totalSteps: 100 },
    );

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      ),
    ).toHaveLength(5);
  });
});

/* =========================================================
   Malformed stored order values
========================================================= */

describe("Development path stored order corruption", () => {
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

  for (const archived of [false, true]) {
    it.each(
      invalidOrders.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects malformed order $index (archived=${archived})`,
      ({ value }) => {
        const step = createStep(0, {
          ...(archived
            ? { archivedAt: ARCHIVED_AT }
            : {}),
        });

        const input = {
          path: createPath(),

          steps: [
            {
              ...step,

              entity: {
                ...step.entity,
                order: value as number,
              },
            },
          ],
        };

        expectError(
          () =>
            getGrowthPathAggregateOrdering(
              input,
              EXPECTATION,
            ),
          "INTEGRITY_ERROR",
        );

        expectError(
          () =>
            assertGrowthPathAggregateOrdering(
              input,
              EXPECTATION,
            ),
          "INTEGRITY_ERROR",
        );
      },
    );
  }
});

/* =========================================================
   Missing stored order values
========================================================= */

describe("Development path missing order fields", () => {
  for (const archived of [false, true]) {
    it(
      `rejects a missing order field (archived=${archived})`,
      () => {
        const step = createStep(0, {
          ...(archived
            ? { archivedAt: ARCHIVED_AT }
            : {}),
        });

        const entity = {
          ...step.entity,
        };

        Reflect.deleteProperty(entity, "order");

        const input = {
          path: createPath(),

          steps: [
            {
              ...step,
              entity,
            },
          ],
        };

        expectError(
          () =>
            getGrowthPathAggregateOrdering(
              input,
              EXPECTATION,
            ),
          "INTEGRITY_ERROR",
        );
      },
    );
  }
});

/* =========================================================
   Membership corruption propagation
========================================================= */

describe("Development path ordering membership integrity", () => {
  const corruptions = [
    "foreign parent owner",
    "foreign parent identifier",
    "foreign step owner",
    "foreign step parent",
    "duplicate step",
    "duplicate archived step",
    "invalid parent reference",
    "invalid step reference",
  ] as const;

  for (const corruption of corruptions) {
    for (const operation of [
      "calculate",
      "assert",
    ] as const) {
      it(
        `rejects ${corruption} during ${operation}`,
        () => {
          const input = createAggregate(2, 2);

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
              input.steps[0] = createStep(0, {
                userId: "foreign-user",
              });
              break;

            case "foreign step parent":
              input.steps[0] = createStep(0, {
                pathId: "foreign-path",
              });
              break;

            case "duplicate step":
              input.steps.push(input.steps[0]);
              break;

            case "duplicate archived step":
              input.steps.push(input.steps[3]);
              break;

            case "invalid parent reference":
              input.path = {
                ...input.path,

                reference: {
                  id: "foreign-path",
                  path: input.path.reference.path,
                } as DocumentReference,
              };
              break;

            case "invalid step reference":
              input.steps[0] = {
                ...input.steps[0],

                reference: {
                  id: "foreign-step",
                  path: input.steps[0].reference.path,
                } as DocumentReference,
              };
              break;
          }

          const before = structuredClone(input);

          expectError(
            () =>
              operation === "calculate"
                ? getGrowthPathAggregateOrdering(
                    input,
                    EXPECTATION,
                  )
                : assertGrowthPathAggregateOrdering(
                    input,
                    EXPECTATION,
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
   Order accessor protection
========================================================= */

describe("Development path ordering accessor protection", () => {
  for (const archived of [false, true]) {
    for (const enumerable of [false, true]) {
      it(
        `rejects an order getter (archived=${archived}, enumerable=${enumerable})`,
        () => {
          const step = createStep(0, {
            ...(archived
              ? { archivedAt: ARCHIVED_AT }
              : {}),
          });

          const getter = vi.fn(() => {
            throw new Error(
              "Stored order getter must not execute.",
            );
          });

          Object.defineProperty(
            step.entity,
            "order",
            {
              configurable: true,
              enumerable,
              get: getter,
            },
          );

          const input = {
            path: createPath(),
            steps: [step],
          };

          expectError(
            () =>
              getGrowthPathAggregateOrdering(
                input,
                EXPECTATION,
              ),
            "INTEGRITY_ERROR",
          );

          expect(getter).not.toHaveBeenCalled();

          expect(
            Object.getOwnPropertyDescriptor(
              step.entity,
              "order",
            )?.get,
          ).toBe(getter);
        },
      );
    }
  }
});

/* =========================================================
   Membership precedence over ordering collisions
========================================================= */

describe("Development path ordering validation precedence", () => {
  for (const corruption of [
    "foreign owner",
    "foreign parent",
    "duplicate identifier",
    "invalid order",
  ] as const) {
    it(
      `validates complete membership before ordering (${corruption})`,
      () => {
        const input = {
          path: createPath(),

          steps: [
            createStep(0, { order: 5 }),
            createStep(1, { order: 5 }),
            createStep(2, { order: 10 }),
          ],
        };

        switch (corruption) {
          case "foreign owner":
            input.steps[2] = createStep(2, {
              userId: "foreign-user",
            });
            break;

          case "foreign parent":
            input.steps[2] = createStep(2, {
              pathId: "foreign-path",
            });
            break;

          case "duplicate identifier":
            input.steps[2] = input.steps[0];
            break;

          case "invalid order":
            input.steps[2].entity.order = -1;
            break;
        }

        let caught: unknown;

        try {
          getGrowthPathAggregateOrdering(
            input,
            EXPECTATION,
          );
        } catch (error) {
          caught = error;
        }

        expect(caught).toEqual(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );

        expect(caught).not.toEqual(
          expect.objectContaining({
            message:
              "Development path aggregate contains duplicate active step order values.",
          }),
        );
      },
    );
  }
});

/* =========================================================
   Archive and restore ordering effects
========================================================= */

describe("Development path archival ordering effects", () => {
  it.each([0, 2, 4])(
    "removes archived step at index %i without renumbering",
    (index) => {
      const input = createAggregate(5);

      input.steps[index] = createStep(index, {
        archivedAt: ARCHIVED_AT,
      });

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual(
        Array.from(
          { length: 5 },
          (_, position) => ({
            stepId: `step-${position + 1}`,
            order: position,
          }),
        ).filter(
          (entry) => entry.order !== index,
        ),
      );

      expect(
        input.steps[index].entity.order,
      ).toBe(index);
    },
  );

  it.each([0, 2, 4])(
    "restores a historical unoccupied order %i",
    (index) => {
      const input = createAggregate(5);

      input.steps[index] = createStep(index, {
        archivedAt: ARCHIVED_AT,
      });

      assertGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      );

      input.steps[index] = createStep(index);

      expect(
        getGrowthPathAggregateOrdering(
          input,
          EXPECTATION,
        ),
      ).toEqual(
        Array.from(
          { length: 5 },
          (_, position) => ({
            stepId: `step-${position + 1}`,
            order: position,
          }),
        ),
      );
    },
  );

  it.each([0, 2, 4])(
    "detects an unresolved restoration collision at order %i",
    (order) => {
      const input = createAggregate(5);

      input.steps.push(
        createStep(5, {
          order,
          archivedAt: ARCHIVED_AT,
        }),
      );

      assertGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      );

      input.steps[5] = createStep(5, {
        order,
      });

      expectError(
        () =>
          assertGrowthPathAggregateOrdering(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("permits reuse of an archived ordering position", () => {
    const input = createAggregate(5);

    input.steps[2] = createStep(2, {
      archivedAt: ARCHIVED_AT,
    });

    input.steps.push(
      createStep(5, {
        order: 2,
      }),
    );

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      ),
    ).toEqual([
      { stepId: "step-1", order: 0 },
      { stepId: "step-2", order: 1 },
      { stepId: "step-6", order: 2 },
      { stepId: "step-4", order: 3 },
      { stepId: "step-5", order: 4 },
    ]);

    expect(
      input.steps[2].entity.order,
    ).toBe(2);
  });
});

/* =========================================================
   Collision detection across collection positions
========================================================= */

describe("Development path ordering collision positions", () => {
  it.each([
    [0, 1],
    [0, 99],
    [0, 199],
    [50, 100],
    [100, 199],
    [198, 199],
  ])(
    "detects duplicate order between positions %i and %i",
    (first, second) => {
      const input = createAggregate(200, 100);

      input.steps[second] = createStep(second, {
        order: first,
      });

      expectError(
        () =>
          getGrowthPathAggregateOrdering(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Projection isolation
========================================================= */

describe("Development path ordering projection isolation", () => {
  it("isolates returned entry changes from stored entities", () => {
    const input = createAggregate(5);

    const projection =
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      );

    Reflect.set(
      projection[0],
      "order",
      999,
    );

    Reflect.set(
      projection[0],
      "stepId",
      "modified-step",
    );

    expect(input.steps[0].entity.order).toBe(0);
    expect(input.steps[0].entity.id).toBe("step-1");

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      )[0],
    ).toEqual({
      stepId: "step-1",
      order: 0,
    });
  });

  it("isolates returned collection changes", () => {
    const input = createAggregate(5);

    const projection =
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      );

    Reflect.set(projection, "length", 0);

    expect(input.steps).toHaveLength(5);

    expect(
      getGrowthPathAggregateOrdering(
        input,
        EXPECTATION,
      ),
    ).toHaveLength(5);
  });
});
