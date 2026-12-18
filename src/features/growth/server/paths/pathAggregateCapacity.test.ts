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
  getGrowthPathAggregateCapacity,
  assertGrowthPathAggregateCapacity,
  assertGrowthPathAdditionalCapacity,
} from "./pathAggregateCapacity";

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
   Baseline capacity calculation
========================================================= */

describe("Development path aggregate capacity", () => {
  it.each([
    0,
    1,
    2,
    5,
    10,
    50,
    100,
    199,
    200,
  ])(
    "calculates capacity for %i active steps",
    (count) => {
      const input = createAggregate(count);

      expect(
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        ),
      ).toEqual({
        activeSteps: count,
        archivedSteps: 0,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity:
          MAXIMUM_STEPS - count,
      });
    },
  );

  it.each([
    1,
    2,
    10,
    50,
    100,
    200,
    201,
    500,
  ])(
    "excludes %i archived steps from capacity",
    (count) => {
      const input = createAggregate(0, count);

      expect(
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        ),
      ).toEqual({
        activeSteps: 0,
        archivedSteps: count,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity: MAXIMUM_STEPS,
      });
    },
  );

  it.each([
    [1, 1],
    [5, 10],
    [50, 50],
    [100, 100],
    [199, 1],
    [199, 100],
    [200, 1],
    [200, 200],
    [200, 500],
  ])(
    "calculates mixed capacity (%i active, %i archived)",
    (active, archived) => {
      const input = createAggregate(
        active,
        archived,
      );

      expect(
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        ),
      ).toEqual({
        activeSteps: active,
        archivedSteps: archived,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity:
          MAXIMUM_STEPS - active,
      });
    },
  );
});

/* =========================================================
   Lifecycle-independent step capacity
========================================================= */

describe("Development path step lifecycle capacity", () => {
  for (const status of [
    "not-started",
    "in-progress",
    "completed",
  ] as const) {
    for (const archived of [false, true]) {
      it(
        `counts ${status} step correctly (archived=${archived})`,
        () => {
          const input = {
            path: createPath(),

            steps: [
              createStep(0, {
                status,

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
            getGrowthPathAggregateCapacity(
              input,
              EXPECTATION,
            ),
          ).toEqual({
            activeSteps: archived ? 0 : 1,
            archivedSteps: archived ? 1 : 0,
            maximumSteps: MAXIMUM_STEPS,
            remainingCapacity:
              MAXIMUM_STEPS - (archived ? 0 : 1),
          });
        },
      );
    }
  }
});

/* =========================================================
   Parent lifecycle independence
========================================================= */

describe("Development path parent lifecycle capacity", () => {
  for (const status of [
    "planned",
    "active",
    "paused",
    "abandoned",
    "completed",
  ] as const) {
    for (const archived of [false, true]) {
      it(
        `calculates capacity for ${status} parent (archived=${archived})`,
        () => {
          const input = createAggregate(
            1,
            1,
            {
              status,

              ...(
                status === "active" ||
                status === "paused" ||
                status === "completed"
                  ? { startedAt: CREATED_AT }
                  : {}
              ),

              ...(status === "completed"
                ? {
                    completedAt: COMPLETED_AT,
                    totalSteps: 1,
                    completedSteps: 1,
                    progressBasisPoints: 10000,
                  }
                : {}),

              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            },
          );

          expect(
            getGrowthPathAggregateCapacity(
              input,
              EXPECTATION,
            ),
          ).toEqual({
            activeSteps: 1,
            archivedSteps: 1,
            maximumSteps: MAXIMUM_STEPS,
            remainingCapacity:
              MAXIMUM_STEPS - 1,
          });
        },
      );
    }
  }
});

/* =========================================================
   Stored progress independence
========================================================= */

describe("Development path capacity source of truth", () => {
  it.each([
    [0, 100],
    [1, 0],
    [50, 10],
    [100, 200],
    [199, 0],
    [200, 1],
  ])(
    "uses %i actual steps instead of stored total %i",
    (actual, stored) => {
      const input = createAggregate(
        actual,
        5,
        {
          totalSteps: stored,
        },
      );

      const capacity =
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        );

      expect(capacity.activeSteps).toBe(actual);

      expect(capacity.archivedSteps).toBe(5);

      expect(capacity.remainingCapacity).toBe(
        MAXIMUM_STEPS - actual,
      );
    },
  );
});

/* =========================================================
   Stored capacity assertion
========================================================= */

describe("Development path stored capacity assertion", () => {
  it.each([
    [0, 0],
    [1, 0],
    [199, 0],
    [200, 0],
    [200, 500],
  ])(
    "accepts %i active and %i archived steps",
    (active, archived) => {
      expect(() =>
        assertGrowthPathAggregateCapacity(
          createAggregate(active, archived),
          EXPECTATION,
        ),
      ).not.toThrow();
    },
  );

  it.each([
    [201, 0],
    [201, 1],
    [201, 200],
    [250, 0],
    [500, 500],
  ])(
    "rejects %i active and %i archived steps",
    (active, archived) => {
      expectError(
        () =>
          assertGrowthPathAggregateCapacity(
            createAggregate(active, archived),
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Additional capacity assertion
========================================================= */

describe("Development path additional capacity", () => {
  it.each([
    [0, 0],
    [0, 1],
    [0, 200],
    [1, 199],
    [50, 150],
    [100, 100],
    [199, 1],
    [200, 0],
  ])(
    "accepts %i active steps with %i additional steps",
    (active, additional) => {
      expect(() =>
        assertGrowthPathAdditionalCapacity(
          createAggregate(active, 10),
          EXPECTATION,
          additional,
        ),
      ).not.toThrow();
    },
  );

  it.each([
    [0, 201],
    [1, 200],
    [50, 151],
    [100, 101],
    [199, 2],
    [200, 1],
    [200, 200],
  ])(
    "rejects %i active steps with %i additional steps",
    (active, additional) => {
      expectError(
        () =>
          assertGrowthPathAdditionalCapacity(
            createAggregate(active, 10),
            EXPECTATION,
            additional,
          ),
        "LIMIT_EXCEEDED",
      );
    },
  );
});

/* =========================================================
   Capacity immutability
========================================================= */

describe("Development path capacity immutability", () => {
  it("does not mutate aggregate contents", () => {
    const input = createAggregate(10, 5);

    const before = structuredClone(input);

    getGrowthPathAggregateCapacity(
      input,
      EXPECTATION,
    );

    assertGrowthPathAggregateCapacity(
      input,
      EXPECTATION,
    );

    assertGrowthPathAdditionalCapacity(
      input,
      EXPECTATION,
      1,
    );

    expect(input).toEqual(before);
  });

  it("does not mutate a rejected aggregate", () => {
    const input = createAggregate(201, 5);

    const before = structuredClone(input);

    expectError(
      () =>
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );

    expect(input).toEqual(before);
  });

  it("accepts frozen aggregate containers", () => {
    const input = createAggregate(200, 5);

    Object.freeze(input.path);

    for (const step of input.steps) {
      Object.freeze(step);
    }

    Object.freeze(input.steps);
    Object.freeze(input);

    expect(
      getGrowthPathAggregateCapacity(
        input,
        EXPECTATION,
      ).remainingCapacity,
    ).toBe(0);
  });
});

/* =========================================================
   Invalid additional capacity requests
========================================================= */

describe("Development path additional capacity validation", () => {
  const invalidValues: readonly unknown[] = [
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
    Symbol("capacity"),
  ];

  for (const active of [0, 199, 200]) {
    it.each(
      invalidValues.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects invalid additional capacity $index with ${active} active steps`,
      ({ value }) => {
        expectError(
          () =>
            assertGrowthPathAdditionalCapacity(
              createAggregate(active, 5),
              EXPECTATION,
              value as number,
            ),
          "VALIDATION_FAILED",
        );
      },
    );
  }
});

/* =========================================================
   Safe integer capacity boundaries
========================================================= */

describe("Development path numerical capacity boundaries", () => {
  for (const active of [0, 1, 199, 200]) {
    it.each([
      Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER - 1,
      Number.MAX_SAFE_INTEGER - 200,
    ])(
      `rejects excessive safe integer %s with ${active} active steps`,
      (additional) => {
        expectError(
          () =>
            assertGrowthPathAdditionalCapacity(
              createAggregate(active),
              EXPECTATION,
              additional,
            ),
          "LIMIT_EXCEEDED",
        );
      },
    );

    it(
      `accepts negative zero with ${active} active steps`,
      () => {
        expect(() =>
          assertGrowthPathAdditionalCapacity(
            createAggregate(active),
            EXPECTATION,
            -0,
          ),
        ).not.toThrow();
      },
    );
  }
});

/* =========================================================
   Stored capacity corruption precedence
========================================================= */

describe("Development path capacity error precedence", () => {
  for (const active of [201, 250]) {
    it.each([
      0,
      1,
      200,
      Number.MAX_SAFE_INTEGER,
      -1,
      0.5,
      NaN,
      Infinity,
      undefined,
      null,
    ])(
      `prioritizes stored corruption with ${active} active steps and request %s`,
      (additional) => {
        expectError(
          () =>
            assertGrowthPathAdditionalCapacity(
              createAggregate(active, 10),
              EXPECTATION,
              additional as number,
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

describe("Development path capacity membership integrity", () => {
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
      "assert stored",
      "assert additional",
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
            () => {
              if (operation === "calculate") {
                return getGrowthPathAggregateCapacity(
                  input,
                  EXPECTATION,
                );
              }

              if (operation === "assert stored") {
                return assertGrowthPathAggregateCapacity(
                  input,
                  EXPECTATION,
                );
              }

              return assertGrowthPathAdditionalCapacity(
                input,
                EXPECTATION,
                1,
              );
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
   Archive and restore capacity effects
========================================================= */

describe("Development path archival capacity effects", () => {
  it.each([1, 50, 199, 200])(
    "releases one capacity slot when archiving from %i active steps",
    (active) => {
      const input = createAggregate(active, 5);

      const before =
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        );

      input.steps[0] = createStep(0, {
        archivedAt: ARCHIVED_AT,
      });

      const after =
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        );

      expect(after).toEqual({
        activeSteps: before.activeSteps - 1,
        archivedSteps: before.archivedSteps + 1,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity:
          before.remainingCapacity + 1,
      });
    },
  );

  it.each([0, 1, 50, 199])(
    "consumes one capacity slot when restoring with %i active steps",
    (active) => {
      const input = createAggregate(active, 5);

      const before =
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        );

      assertGrowthPathAdditionalCapacity(
        input,
        EXPECTATION,
        1,
      );

      input.steps[active] = createStep(active);

      const after =
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        );

      expect(after).toEqual({
        activeSteps: before.activeSteps + 1,
        archivedSteps: before.archivedSteps - 1,
        maximumSteps: MAXIMUM_STEPS,
        remainingCapacity:
          before.remainingCapacity - 1,
      });
    },
  );

  it("rejects restoration at full active capacity", () => {
    const input = createAggregate(200, 5);

    expectError(
      () =>
        assertGrowthPathAdditionalCapacity(
          input,
          EXPECTATION,
          1,
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("detects an overcapacity aggregate after an unchecked restoration", () => {
    const input = createAggregate(200, 5);

    input.steps[200] = createStep(200);

    expectError(
      () =>
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("allows replacement after archiving at full capacity", () => {
    const input = createAggregate(200, 5);

    input.steps[0] = createStep(0, {
      archivedAt: ARCHIVED_AT,
    });

    assertGrowthPathAdditionalCapacity(
      input,
      EXPECTATION,
      1,
    );

    input.steps.push(createStep(205));

    expect(
      getGrowthPathAggregateCapacity(
        input,
        EXPECTATION,
      ),
    ).toEqual({
      activeSteps: 200,
      archivedSteps: 6,
      maximumSteps: MAXIMUM_STEPS,
      remainingCapacity: 0,
    });
  });
});

/* =========================================================
   Collection ordering independence
========================================================= */

describe("Development path capacity ordering independence", () => {
  it.each([
    [0, 200],
    [1, 5],
    [50, 100],
    [199, 200],
    [200, 500],
  ])(
    "preserves capacity after reversing %i active and %i archived steps",
    (active, archived) => {
      const input = createAggregate(
        active,
        archived,
      );

      const before =
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        );

      input.steps.reverse();

      expect(
        getGrowthPathAggregateCapacity(
          input,
          EXPECTATION,
        ),
      ).toEqual(before);
    },
  );
});
