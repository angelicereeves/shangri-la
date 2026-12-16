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
  resolveGrowthPathStepCreationOrder,
  resolveGrowthPathStepReorder,
  resolveGrowthPathStepRestorationOrder,
} from "./pathOrderingResolution";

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
   Server-assigned creation ordering
========================================================= */

describe("Development path step creation ordering", () => {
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
    "assigns the next order after %i active steps",
    (count) => {
      const input = createAggregate(count);

      expect(
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      ).toBe(count);
    },
  );

  it.each([
    1,
    5,
    100,
    500,
  ])(
    "assigns zero when only %i archived steps exist",
    (count) => {
      const input = createAggregate(0, count);

      expect(
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      ).toBe(0);
    },
  );

  it.each([
    [1, 5],
    [5, 10],
    [50, 100],
    [199, 500],
  ])(
    "ignores archived orders (%i active, %i archived)",
    (active, archived) => {
      const input = createAggregate(
        active,
        archived,
      );

      expect(
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      ).toBe(active);
    },
  );

  it.each([
    5,
    10,
    100,
    1000,
    Number.MAX_SAFE_INTEGER - 1,
  ])(
    "appends after a noncontiguous highest order %i",
    (order) => {
      const input = {
        path: createPath(),

        steps: [
          createStep(0, { order: 0 }),
          createStep(1, { order }),
        ],
      };

      expect(
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      ).toBe(order + 1);
    },
  );

  it("rejects exhausted active append ordering", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, {
          order: Number.MAX_SAFE_INTEGER,
        }),
      ],
    };

    expectError(
      () =>
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("ignores an exhausted archived order", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, {
          order: Number.MAX_SAFE_INTEGER,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expect(
      resolveGrowthPathStepCreationOrder(
        input,
        EXPECTATION,
      ),
    ).toBe(0);
  });

  it("does not depend on collection retrieval order", () => {
    const input = createAggregate(10, 5);

    input.steps.reverse();

    expect(
      resolveGrowthPathStepCreationOrder(
        input,
        EXPECTATION,
      ),
    ).toBe(10);
  });
});

/* =========================================================
   Successful single-step reordering
========================================================= */

describe("Development path step reorder resolution", () => {
  it.each([
    [0, 0],
    [1, 1],
    [5, 5],
    [100, 100],
    [
      Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
    ],
  ])(
    "recognizes unchanged order %i",
    (previousOrder, requestedOrder) => {
      const input = {
        path: createPath(),

        steps: [
          createStep(0, {
            order: previousOrder,
          }),
        ],
      };

      expect(
        resolveGrowthPathStepReorder(
          input,
          EXPECTATION,
          "step-1",
          requestedOrder,
        ),
      ).toEqual({
        previousOrder,
        resultingOrder: previousOrder,
        changed: false,
      });
    },
  );

  it.each([
    [0, 1],
    [1, 0],
    [5, 10],
    [10, 5],
    [0, 1000],
    [1000, 0],
    [0, Number.MAX_SAFE_INTEGER],
    [Number.MAX_SAFE_INTEGER, 0],
  ])(
    "resolves order movement from %i to %i",
    (previousOrder, requestedOrder) => {
      const input = {
        path: createPath(),

        steps: [
          createStep(0, {
            order: previousOrder,
          }),
        ],
      };

      expect(
        resolveGrowthPathStepReorder(
          input,
          EXPECTATION,
          "step-1",
          requestedOrder,
        ),
      ).toEqual({
        previousOrder,
        resultingOrder: requestedOrder,
        changed: true,
      });
    },
  );

  it.each([
    [0, 5],
    [2, 10],
    [4, 100],
  ])(
    "moves active step %i to an unoccupied order %i",
    (index, requestedOrder) => {
      const input = createAggregate(5, 10);

      expect(
        resolveGrowthPathStepReorder(
          input,
          EXPECTATION,
          `step-${index + 1}`,
          requestedOrder,
        ),
      ).toEqual({
        previousOrder: index,
        resultingOrder: requestedOrder,
        changed: true,
      });
    },
  );

  it("permits movement into an archived ordering position", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 0 }),

        createStep(1, {
          order: 5,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expect(
      resolveGrowthPathStepReorder(
        input,
        EXPECTATION,
        "step-1",
        5,
      ),
    ).toEqual({
      previousOrder: 0,
      resultingOrder: 5,
      changed: true,
    });
  });
});

/* =========================================================
   Reordering rejection
========================================================= */

describe("Development path reorder rejection", () => {
  it.each([
    [0, 1],
    [1, 0],
    [0, 4],
    [4, 0],
    [2, 3],
    [3, 2],
  ])(
    "rejects movement from %i into occupied order %i",
    (index, requestedOrder) => {
      const input = createAggregate(5);

      expectError(
        () =>
          resolveGrowthPathStepReorder(
            input,
            EXPECTATION,
            `step-${index + 1}`,
            requestedOrder,
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each([
    0,
    5,
    Number.MAX_SAFE_INTEGER,
  ])(
    "rejects archived step reordering to %i",
    (requestedOrder) => {
      const input = createAggregate(0, 1);

      expectError(
        () =>
          resolveGrowthPathStepReorder(
            input,
            EXPECTATION,
            "step-1",
            requestedOrder,
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it("rejects an absent step", () => {
    const input = createAggregate(5);

    expectError(
      () =>
        resolveGrowthPathStepReorder(
          input,
          EXPECTATION,
          "missing-step",
          10,
        ),
      "NOT_FOUND",
    );
  });
});

/* =========================================================
   Successful historical restoration
========================================================= */

describe("Development path restoration ordering", () => {
  it.each([
    0,
    1,
    5,
    100,
    Number.MAX_SAFE_INTEGER,
  ])(
    "preserves historical order %i",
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
        resolveGrowthPathStepRestorationOrder(
          input,
          EXPECTATION,
          "step-1",
        ),
      ).toBe(order);
    },
  );

  it.each([0, 2, 4])(
    "restores an unoccupied historical order %i",
    (index) => {
      const input = createAggregate(5);

      input.steps[index] = createStep(index, {
        archivedAt: ARCHIVED_AT,
      });

      expect(
        resolveGrowthPathStepRestorationOrder(
          input,
          EXPECTATION,
          `step-${index + 1}`,
        ),
      ).toBe(index);
    },
  );

  it("permits historical collisions with other archived steps", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, {
          order: 5,
          archivedAt: ARCHIVED_AT,
        }),

        createStep(1, {
          order: 5,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expect(
      resolveGrowthPathStepRestorationOrder(
        input,
        EXPECTATION,
        "step-1",
      ),
    ).toBe(5);
  });
});

/* =========================================================
   Restoration rejection
========================================================= */

describe("Development path restoration rejection", () => {
  it.each([0, 2, 4])(
    "rejects restoration into occupied order %i",
    (order) => {
      const input = createAggregate(5);

      input.steps.push(
        createStep(5, {
          order,
          archivedAt: ARCHIVED_AT,
        }),
      );

      expectError(
        () =>
          resolveGrowthPathStepRestorationOrder(
            input,
            EXPECTATION,
            "step-6",
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each([0, 2, 4])(
    "rejects restoration of nonarchived step %i",
    (index) => {
      const input = createAggregate(5);

      expectError(
        () =>
          resolveGrowthPathStepRestorationOrder(
            input,
            EXPECTATION,
            `step-${index + 1}`,
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it("rejects an absent restoration target", () => {
    const input = createAggregate(5, 5);

    expectError(
      () =>
        resolveGrowthPathStepRestorationOrder(
          input,
          EXPECTATION,
          "missing-step",
        ),
      "NOT_FOUND",
    );
  });
});

/* =========================================================
   Resolution immutability
========================================================= */

describe("Development path ordering resolution immutability", () => {
  for (const operation of [
    "creation",
    "reorder",
    "restoration",
  ] as const) {
    it(
      `preserves aggregate contents during ${operation}`,
      () => {
        const input = createAggregate(5, 5);

        input.steps.reverse();

        const before = structuredClone(input);

        switch (operation) {
          case "creation":
            resolveGrowthPathStepCreationOrder(
              input,
              EXPECTATION,
            );
            break;

          case "reorder":
            resolveGrowthPathStepReorder(
              input,
              EXPECTATION,
              "step-1",
              100,
            );
            break;

          case "restoration":
            resolveGrowthPathStepRestorationOrder(
              input,
              EXPECTATION,
              "step-6",
            );
            break;
        }

        expect(input).toEqual(before);
      },
    );
  }

  it("accepts frozen aggregate containers", () => {
    const input = createAggregate(5, 5);

    Object.freeze(input.path);

    for (const step of input.steps) {
      Object.freeze(step);
    }

    Object.freeze(input.steps);
    Object.freeze(input);

    expect(
      resolveGrowthPathStepCreationOrder(
        input,
        EXPECTATION,
      ),
    ).toBe(5);

    expect(
      resolveGrowthPathStepReorder(
        input,
        EXPECTATION,
        "step-1",
        100,
      ).changed,
    ).toBe(true);

    expect(
      resolveGrowthPathStepRestorationOrder(
        input,
        EXPECTATION,
        "step-6",
      ),
    ).toBe(5);
  });
});

/* =========================================================
   Invalid requested order values
========================================================= */

describe("Development path requested order validation", () => {
  const invalidOrders: readonly unknown[] = [
    undefined,
    null,
    -1,
    -100,
    0.5,
    1.5,
    -0.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER - 1,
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
      `rejects invalid requested order $index (archived=${archived})`,
      ({ value }) => {
        const input = {
          path: createPath(),

          steps: [
            createStep(0, {
              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          ],
        };

        const before = structuredClone(input);

        expectError(
          () =>
            resolveGrowthPathStepReorder(
              input,
              EXPECTATION,
              "step-1",
              value as number,
            ),
          "VALIDATION_FAILED",
        );

        expect(input).toEqual(before);
      },
    );
  }
});

/* =========================================================
   Invalid target identifiers
========================================================= */

describe("Development path ordering target validation", () => {
  const invalidIdentifiers: readonly unknown[] = [
    undefined,
    null,
    "",
    " ",
    " step-1",
    "step-1 ",
    "/",
    "invalid/id",
    ".",
    "..",
    "__reserved__",
    "a".repeat(151),
    "step\n1",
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
      invalidIdentifiers.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects invalid identifier $index during ${operation}`,
      ({ value }) => {
        const input = createAggregate(5, 5);

        expectError(
          () =>
            operation === "reorder"
              ? resolveGrowthPathStepReorder(
                  input,
                  EXPECTATION,
                  value as string,
                  100,
                )
              : resolveGrowthPathStepRestorationOrder(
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
   Stored aggregate corruption propagation
========================================================= */

describe("Development path ordering resolution integrity", () => {
  const corruptions = [
    "foreign parent owner",
    "foreign parent identifier",
    "foreign step owner",
    "foreign step parent",
    "duplicate active identifier",
    "duplicate archived identifier",
    "duplicate active order",
    "invalid active order",
    "invalid archived order",
    "invalid parent reference",
    "invalid step reference",
  ] as const;

  for (const corruption of corruptions) {
    for (const operation of [
      "creation",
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

            case "duplicate active identifier":
              input.steps.push(input.steps[0]);
              break;

            case "duplicate archived identifier":
              input.steps.push(input.steps[5]);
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
              input.steps[2] = {
                ...input.steps[2],

                reference: {
                  id: "foreign-step",
                  path: input.steps[2].reference.path,
                } as DocumentReference,
              };
              break;
          }

          const before = structuredClone(input);

          expectError(
            () => {
              switch (operation) {
                case "creation":
                  return resolveGrowthPathStepCreationOrder(
                    input,
                    EXPECTATION,
                  );

                case "reorder":
                  return resolveGrowthPathStepReorder(
                    input,
                    EXPECTATION,
                    "step-1",
                    100,
                  );

                case "restoration":
                  return resolveGrowthPathStepRestorationOrder(
                    input,
                    EXPECTATION,
                    "step-6",
                  );
              }
            },
            "INTEGRITY_ERROR",
          );

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Stored corruption precedence
========================================================= */

describe("Development path ordering resolution precedence", () => {
  function createCorruptedAggregate() {
    const input = createAggregate(5, 5);

    input.steps[2] = createStep(2, {
      order: 0,
    });

    return input;
  }

  it.each([
    undefined,
    null,
    -1,
    NaN,
    Infinity,
    "invalid",
  ])(
    "prioritizes stored corruption over invalid order %s",
    (value) => {
      expectError(
        () =>
          resolveGrowthPathStepReorder(
            createCorruptedAggregate(),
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
        expectError(
          () =>
            operation === "reorder"
              ? resolveGrowthPathStepReorder(
                  createCorruptedAggregate(),
                  EXPECTATION,
                  stepId,
                  100,
                )
              : resolveGrowthPathStepRestorationOrder(
                  createCorruptedAggregate(),
                  EXPECTATION,
                  stepId,
                ),
          "INTEGRITY_ERROR",
        );
      },
    );
  }

  it("prioritizes stored corruption over append exhaustion", () => {
    const input = createCorruptedAggregate();

    input.steps[4] = createStep(4, {
      order: Number.MAX_SAFE_INTEGER,
    });

    expectError(
      () =>
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes request order validation over missing target", () => {
    const input = createAggregate(5);

    expectError(
      () =>
        resolveGrowthPathStepReorder(
          input,
          EXPECTATION,
          "missing-step",
          -1,
        ),
      "VALIDATION_FAILED",
    );
  });
});

/* =========================================================
   Maximum safe integer ordering boundaries
========================================================= */

describe("Development path numerical ordering boundaries", () => {
  const maximum = Number.MAX_SAFE_INTEGER;

  it.each([
    maximum - 100,
    maximum - 10,
    maximum - 2,
    maximum - 1,
  ])(
    "safely appends after order %i",
    (order) => {
      const input = {
        path: createPath(),

        steps: [
          createStep(0, { order }),
        ],
      };

      const result =
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        );

      expect(result).toBe(order + 1);
      expect(Number.isSafeInteger(result)).toBe(true);
    },
  );

  it("rejects append exhaustion regardless of available lower orders", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: maximum }),
      ],
    };

    expectError(
      () =>
        resolveGrowthPathStepCreationOrder(
          input,
          EXPECTATION,
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("permits movement away from exhausted order", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: maximum }),
      ],
    };

    expect(
      resolveGrowthPathStepReorder(
        input,
        EXPECTATION,
        "step-1",
        maximum - 1,
      ),
    ).toEqual({
      previousOrder: maximum,
      resultingOrder: maximum - 1,
      changed: true,
    });
  });

  it("rejects an occupied maximum order", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: 0 }),
        createStep(1, { order: maximum }),
      ],
    };

    expectError(
      () =>
        resolveGrowthPathStepReorder(
          input,
          EXPECTATION,
          "step-1",
          maximum,
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects restoration into occupied maximum order", () => {
    const input = {
      path: createPath(),

      steps: [
        createStep(0, { order: maximum }),

        createStep(1, {
          order: maximum,
          archivedAt: ARCHIVED_AT,
        }),
      ],
    };

    expectError(
      () =>
        resolveGrowthPathStepRestorationOrder(
          input,
          EXPECTATION,
          "step-2",
        ),
      "INVALID_TRANSITION",
    );
  });

  it("recognizes negative zero as an unchanged zero order", () => {
    const input = createAggregate(1);

    expect(
      resolveGrowthPathStepReorder(
        input,
        EXPECTATION,
        "step-1",
        -0,
      ),
    ).toEqual({
      previousOrder: 0,
      resultingOrder: 0,
      changed: false,
    });
  });
});

/* =========================================================
   Independent validation responsibilities
========================================================= */

describe("Development path ordering resolution scope", () => {
  it("does not independently enforce creation capacity", () => {
    const input = createAggregate(MAXIMUM_STEPS);

    expect(
      resolveGrowthPathStepCreationOrder(
        input,
        EXPECTATION,
      ),
    ).toBe(MAXIMUM_STEPS);
  });

  it("does not independently enforce restoration capacity", () => {
    const input = createAggregate(MAXIMUM_STEPS, 1);

    expect(
      resolveGrowthPathStepRestorationOrder(
        input,
        EXPECTATION,
        `step-${MAXIMUM_STEPS + 1}`,
      ),
    ).toBe(MAXIMUM_STEPS);
  });

  it("does not independently enforce parent archival policy", () => {
    const input = createAggregate(
      5,
      5,
      { archivedAt: ARCHIVED_AT },
    );

    expect(
      resolveGrowthPathStepCreationOrder(
        input,
        EXPECTATION,
      ),
    ).toBe(5);

    expect(
      resolveGrowthPathStepReorder(
        input,
        EXPECTATION,
        "step-1",
        100,
      ).changed,
    ).toBe(true);

    expect(
      resolveGrowthPathStepRestorationOrder(
        input,
        EXPECTATION,
        "step-6",
      ),
    ).toBe(5);
  });
});

/* =========================================================
   Collection retrieval order independence
========================================================= */

describe("Development path ordering resolution determinism", () => {
  it.each([
    [1, 1],
    [5, 5],
    [50, 100],
    [199, 200],
    [200, 500],
  ])(
    "resolves identically with %i active and %i archived steps",
    (active, archived) => {
      const input = createAggregate(active, archived);

      const archivedId = `step-${active + 1}`;

      const before = {
        creation:
          resolveGrowthPathStepCreationOrder(
            input,
            EXPECTATION,
          ),

        reorder:
          resolveGrowthPathStepReorder(
            input,
            EXPECTATION,
            "step-1",
            1000,
          ),

        restoration:
          resolveGrowthPathStepRestorationOrder(
            input,
            EXPECTATION,
            archivedId,
          ),
      };

      input.steps.reverse();

      expect({
        creation:
          resolveGrowthPathStepCreationOrder(
            input,
            EXPECTATION,
          ),

        reorder:
          resolveGrowthPathStepReorder(
            input,
            EXPECTATION,
            "step-1",
            1000,
          ),

        restoration:
          resolveGrowthPathStepRestorationOrder(
            input,
            EXPECTATION,
            archivedId,
          ),
      }).toEqual(before);
    },
  );
});
