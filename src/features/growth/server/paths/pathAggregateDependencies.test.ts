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
  getGrowthPathAggregateDependencyGraph,
  assertGrowthPathAggregateDependencies,
} from "./pathAggregateDependencies";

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
   Dependency graph fixture construction
========================================================= */

function createDependencyAggregate(
  dependencies: readonly (readonly string[])[],
  archivedIndices: readonly number[] = [],
) {
  const archived = new Set(archivedIndices);

  return {
    path: createPath(),

    steps: dependencies.map(
      (dependencyIds, index) =>
        createStep(index, {
          dependencyIds: [...dependencyIds],

          ...(archived.has(index)
            ? { archivedAt: ARCHIVED_AT }
            : {}),
        }),
    ),
  };
}

function createDependencyChain(
  count: number,
): string[][] {
  return Array.from(
    { length: count },
    (_, index) =>
      index === 0
        ? []
        : [`step-${index}`],
  );
}

/* =========================================================
   Empty and independent graphs
========================================================= */

describe("Development path independent dependency graphs", () => {
  it.each([
    0,
    1,
    2,
    5,
    10,
    50,
    100,
    MAXIMUM_STEPS,
  ])(
    "accepts %i independent steps",
    (count) => {
      const input = createAggregate(count);

      const graph =
        getGrowthPathAggregateDependencyGraph(
          input,
          EXPECTATION,
        );

      expect(graph.size).toBe(count);

      for (const step of input.steps) {
        expect(
          graph.get(step.entity.id),
        ).toEqual([]);
      }

      expect(() =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      ).not.toThrow();
    },
  );

  it.each([1, 5, 100, 500])(
    "includes %i archived independent steps",
    (count) => {
      const input = createAggregate(0, count);

      const graph =
        getGrowthPathAggregateDependencyGraph(
          input,
          EXPECTATION,
        );

      expect(graph.size).toBe(count);

      for (const step of input.steps) {
        expect(
          graph.get(step.entity.id),
        ).toEqual([]);
      }
    },
  );
});

/* =========================================================
   Linear dependency chains
========================================================= */

describe("Development path linear dependency graphs", () => {
  it.each([
    1,
    2,
    3,
    5,
    10,
    50,
    100,
    MAXIMUM_STEPS,
  ])(
    "accepts a chain of %i steps",
    (count) => {
      const dependencies =
        createDependencyChain(count);

      const input =
        createDependencyAggregate(
          dependencies,
        );

      const graph =
        getGrowthPathAggregateDependencyGraph(
          input,
          EXPECTATION,
        );

      expect(graph.size).toBe(count);

      for (
        let index = 0;
        index < count;
        index += 1
      ) {
        expect(
          graph.get(`step-${index + 1}`),
        ).toEqual(dependencies[index]);
      }
    },
  );

  it("accepts dependencies pointing toward higher order values", () => {
    const input = createDependencyAggregate([
      ["step-2"],
      ["step-3"],
      [],
    ]);

    expect(() =>
      assertGrowthPathAggregateDependencies(
        input,
        EXPECTATION,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Branching and disconnected graphs
========================================================= */

describe("Development path branching dependency graphs", () => {
  it("accepts a shared prerequisite", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-1"],
      ["step-1"],
    ]);

    expect(() =>
      assertGrowthPathAggregateDependencies(
        input,
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("accepts multiple independent prerequisites", () => {
    const input = createDependencyAggregate([
      [],
      [],
      [],
      ["step-1", "step-2", "step-3"],
    ]);

    const graph =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    expect(graph.get("step-4")).toEqual([
      "step-1",
      "step-2",
      "step-3",
    ]);
  });

  it("accepts a diamond dependency graph", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-1"],
      ["step-2", "step-3"],
    ]);

    expect(() =>
      assertGrowthPathAggregateDependencies(
        input,
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("accepts redundant transitive dependencies", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-1", "step-2"],
    ]);

    expect(() =>
      assertGrowthPathAggregateDependencies(
        input,
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("accepts disconnected valid components", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      [],
      ["step-3"],
      ["step-4"],
      [],
    ]);

    expect(() =>
      assertGrowthPathAggregateDependencies(
        input,
        EXPECTATION,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Historical archived dependencies
========================================================= */

describe("Development path archived dependency graphs", () => {
  it.each([
    [],
    [0],
    [1],
    [2],
    [0, 1],
    [0, 2],
    [1, 2],
    [0, 1, 2],
  ])(
    "preserves valid relationships with archived indices %j",
    (...archivedIndices) => {
      const input = createDependencyAggregate(
        [
          [],
          ["step-1"],
          ["step-2"],
        ],
        archivedIndices,
      );

      const graph =
        getGrowthPathAggregateDependencyGraph(
          input,
          EXPECTATION,
        );

      expect(graph.size).toBe(3);

      expect(graph.get("step-1")).toEqual([]);
      expect(graph.get("step-2")).toEqual([
        "step-1",
      ]);
      expect(graph.get("step-3")).toEqual([
        "step-2",
      ]);
    },
  );

  it("accepts a chain containing 500 archived steps", () => {
    const count = 500;

    const input = createDependencyAggregate(
      createDependencyChain(count),
      Array.from(
        { length: count },
        (_, index) => index,
      ),
    );

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).size,
    ).toBe(count);
  });
});

/* =========================================================
   Missing stored dependency references
========================================================= */

describe("Development path missing stored dependencies", () => {
  it.each([
    "missing-step",
    "foreign-step",
    "step-999",
  ])(
    "rejects unresolved dependency %s",
    (dependencyId) => {
      const input = createDependencyAggregate([
        [],
        [dependencyId],
      ]);

      expectError(
        () =>
          getGrowthPathAggregateDependencyGraph(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("rejects a missing dependency on an archived step", () => {
    const input = createDependencyAggregate(
      [
        [],
        ["missing-step"],
      ],
      [1],
    );

    expectError(
      () =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a missing dependency in a disconnected component", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["missing-step"],
    ]);

    expectError(
      () =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Stored circular dependency detection
========================================================= */

describe("Development path circular dependency graphs", () => {
  it.each([
    2,
    3,
    5,
    10,
    50,
    100,
    MAXIMUM_STEPS,
  ])(
    "rejects a cycle containing %i steps",
    (count) => {
      const dependencies =
        createDependencyChain(count);

      dependencies[0] = [
        `step-${count}`,
      ];

      const input =
        createDependencyAggregate(
          dependencies,
        );

      expectError(
        () =>
          assertGrowthPathAggregateDependencies(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("rejects a stored self-dependency", () => {
    const input = createAggregate(1);

    input.steps[0].entity.dependencyIds = [
      "step-1",
    ];

    expectError(
      () =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a cycle in a disconnected component", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-4"],
      ["step-3"],
    ]);

    expectError(
      () =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a cycle with an independent prerequisite", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1", "step-3"],
      ["step-2"],
    ]);

    expectError(
      () =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    { archived: [0] },
    { archived: [1] },
    { archived: [0, 1] },
  ])(
    "rejects cycles involving archived vertices $archived",
    ({ archived }) => {
      const input = createDependencyAggregate(
        [
          ["step-2"],
          ["step-1"],
        ],
        archived,
      );

      expectError(
        () =>
          assertGrowthPathAggregateDependencies(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Graph projection isolation
========================================================= */

describe("Development path dependency graph isolation", () => {
  it("does not mutate the source aggregate", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-1", "step-2"],
    ]);

    const before = structuredClone(input);

    getGrowthPathAggregateDependencyGraph(
      input,
      EXPECTATION,
    );

    expect(input).toEqual(before);
  });

  it("returns independent dependency arrays", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
    ]);

    const graph =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    expect(graph.get("step-2")).not.toBe(
      input.steps[1].entity.dependencyIds,
    );
  });

  it("returns independent graph projections", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
    ]);

    const first =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    const second =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    expect(first).not.toBe(second);

    expect(first).toEqual(second);

    expect(first.get("step-2")).not.toBe(
      second.get("step-2"),
    );
  });

  it("preserves graph validity when collection order is reversed", () => {
    const input = createDependencyAggregate(
      createDependencyChain(10),
    );

    const first =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    input.steps.reverse();

    const second =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    expect(second).toEqual(first);
  });

  it("accepts frozen aggregate containers", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-2"],
    ]);

    Object.freeze(input.path.entity);
    Object.freeze(input.path);

    for (const step of input.steps) {
      Object.freeze(step.entity.dependencyIds);
      Object.freeze(step.entity);
      Object.freeze(step);
    }

    Object.freeze(input.steps);
    Object.freeze(input);

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).size,
    ).toBe(3);
  });
});

/* =========================================================
   Independent reference cycle detector

   Used exclusively for small test graphs.
========================================================= */

function referenceContainsCycle(
  dependencies: readonly (readonly number[])[],
): boolean {
  const visiting = new Set<number>();
  const visited = new Set<number>();

  function visit(index: number): boolean {
    if (visiting.has(index)) {
      return true;
    }

    if (visited.has(index)) {
      return false;
    }

    visiting.add(index);

    for (const dependency of dependencies[index]) {
      if (visit(dependency)) {
        return true;
      }
    }

    visiting.delete(index);
    visited.add(index);

    return false;
  }

  for (
    let index = 0;
    index < dependencies.length;
    index += 1
  ) {
    if (visit(index)) {
      return true;
    }
  }

  return false;
}

/* =========================================================
   Exhaustive directed graph comparisons
========================================================= */

describe("Development path exhaustive dependency graphs", () => {
  for (const count of [2, 3, 4]) {
    const edges: Array<
      readonly [number, number]
    > = [];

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
        if (source !== destination) {
          edges.push([
            source,
            destination,
          ]);
        }
      }
    }

    const combinations = 2 ** edges.length;

    for (
      let mask = 0;
      mask < combinations;
      mask += 1
    ) {
      it(
        `matches reference detector for ${count} vertices, graph ${mask}`,
        () => {
          const dependencies: number[][] =
            Array.from(
              { length: count },
              () => [],
            );

          for (
            let index = 0;
            index < edges.length;
            index += 1
          ) {
            if ((mask & (1 << index)) !== 0) {
              const [source, destination] =
                edges[index];

              dependencies[source].push(
                destination,
              );
            }
          }

          const input =
            createDependencyAggregate(
              dependencies.map(
                (ids) =>
                  ids.map(
                    (id) => `step-${id + 1}`,
                  ),
              ),
            );

          const containsCycle =
            referenceContainsCycle(
              dependencies,
            );

          if (containsCycle) {
            expectError(
              () =>
                assertGrowthPathAggregateDependencies(
                  input,
                  EXPECTATION,
                ),
              "INTEGRITY_ERROR",
            );
          } else {
            const graph =
              getGrowthPathAggregateDependencyGraph(
                input,
                EXPECTATION,
              );

            expect(graph.size).toBe(count);

            for (
              let index = 0;
              index < count;
              index += 1
            ) {
              expect(
                graph.get(`step-${index + 1}`),
              ).toEqual(
                dependencies[index].map(
                  (id) => `step-${id + 1}`,
                ),
              );
            }
          }
        },
      );
    }
  }
});

/* =========================================================
   Large historical dependency graphs
========================================================= */

describe("Development path large historical graphs", () => {
  it.each([
    500,
    1000,
    2000,
    5000,
  ])(
    "accepts an archived chain of %i vertices",
    (count) => {
      const input =
        createDependencyAggregate(
          createDependencyChain(count),
          Array.from(
            { length: count },
            (_, index) => index,
          ),
        );

      expect(
        getGrowthPathAggregateDependencyGraph(
          input,
          EXPECTATION,
        ).size,
      ).toBe(count);
    },
  );

  it.each([
    500,
    1000,
    2000,
    5000,
  ])(
    "rejects an archived cycle of %i vertices",
    (count) => {
      const dependencies =
        createDependencyChain(count);

      dependencies[0] = [
        `step-${count}`,
      ];

      const input =
        createDependencyAggregate(
          dependencies,
          Array.from(
            { length: count },
            (_, index) => index,
          ),
        );

      expectError(
        () =>
          assertGrowthPathAggregateDependencies(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    0,
    250,
    499,
    999,
  ])(
    "detects a missing reference at historical index %i",
    (index) => {
      const count = 1000;

      const dependencies =
        createDependencyChain(count);

      dependencies[index] = [
        "missing-step",
      ];

      const input =
        createDependencyAggregate(
          dependencies,
          Array.from(
            { length: count },
            (_, position) => position,
          ),
        );

      expectError(
        () =>
          assertGrowthPathAggregateDependencies(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Dense dependency graphs
========================================================= */

describe("Development path dense dependency graphs", () => {
  function createDenseDependencies(
    count: number,
    maximumDependencies: number,
  ): string[][] {
    return Array.from(
      { length: count },
      (_, index) =>
        Array.from(
          {
            length: Math.min(
              index,
              maximumDependencies,
            ),
          },
          (_, offset) =>
            `step-${index - offset}`,
        ),
    );
  }

  it.each([
    1,
    2,
    5,
    10,
    25,
    50,
  ])(
    "accepts 200 vertices with up to %i dependencies each",
    (maximumDependencies) => {
      const dependencies =
        createDenseDependencies(
          MAXIMUM_STEPS,
          maximumDependencies,
        );

      const input =
        createDependencyAggregate(
          dependencies,
        );

      const graph =
        getGrowthPathAggregateDependencyGraph(
          input,
          EXPECTATION,
        );

      expect(graph.size).toBe(
        MAXIMUM_STEPS,
      );

      expect(
        graph.get(
          `step-${MAXIMUM_STEPS}`,
        ),
      ).toHaveLength(
        maximumDependencies,
      );
    },
  );

  it.each([
    1,
    2,
    5,
    10,
    25,
    50,
  ])(
    "rejects a cycle in a dense graph with up to %i dependencies",
    (maximumDependencies) => {
      const dependencies =
        createDenseDependencies(
          MAXIMUM_STEPS,
          maximumDependencies,
        );

      dependencies[0] = [
        `step-${MAXIMUM_STEPS}`,
      ];

      const input =
        createDependencyAggregate(
          dependencies,
        );

      expectError(
        () =>
          assertGrowthPathAggregateDependencies(
            input,
            EXPECTATION,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Malformed stored dependency arrays
========================================================= */

describe("Development path stored dependency structure", () => {
  const malformed: ReadonlyArray<{
    label: string;
    create: () => unknown;
  }> = [
    {
      label: "undefined",
      create: () => undefined,
    },
    {
      label: "null",
      create: () => null,
    },
    {
      label: "string",
      create: () => "step-1",
    },
    {
      label: "number",
      create: () => 1,
    },
    {
      label: "boolean",
      create: () => true,
    },
    {
      label: "object",
      create: () => ({
        0: "step-1",
      }),
    },
    {
      label: "set",
      create: () => new Set(["step-1"]),
    },
    {
      label: "map",
      create: () =>
        new Map([["step-1", true]]),
    },
    {
      label: "duplicate identifiers",
      create: () => [
        "step-1",
        "step-1",
      ],
    },
    {
      label: "self-dependency",
      create: () => ["step-2"],
    },
    {
      label: "empty identifier",
      create: () => [""],
    },
    {
      label: "whitespace identifier",
      create: () => [" "],
    },
    {
      label: "path separator",
      create: () => ["invalid/id"],
    },
    {
      label: "leading whitespace",
      create: () => [" step-1"],
    },
    {
      label: "trailing whitespace",
      create: () => ["step-1 "],
    },
    {
      label: "numeric identifier",
      create: () => [1],
    },
    {
      label: "null identifier",
      create: () => [null],
    },
    {
      label: "undefined identifier",
      create: () => [undefined],
    },
    {
      label: "nested array",
      create: () => [["step-1"]],
    },
    {
      label: "nested object",
      create: () => [{ id: "step-1" }],
    },
    {
      label: "sparse array",
      create: () => new Array(1),
    },
    {
      label: "excessive dependencies",
      create: () =>
        Array.from(
          { length: 51 },
          (_, index) =>
            `dependency-${index + 1}`,
        ),
    },
    {
      label: "symbol identifier",
      create: () => [Symbol("step")],
    },
    {
      label: "bigint identifier",
      create: () => [BigInt(1)],
    },
  ];

  for (const archived of [false, true]) {
    it.each(malformed)(
      `rejects $label on archived=${archived}`,
      ({ create }) => {
        const input = createAggregate(
          archived ? 1 : 2,
          archived ? 1 : 0,
        );

        input.steps[1].entity.dependencyIds =
          create() as string[];

        expectError(
          () =>
            assertGrowthPathAggregateDependencies(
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
   Unsafe stored dependency array descriptors
========================================================= */

describe("Development path unsafe dependency descriptors", () => {
  for (const archived of [false, true]) {
    it(
      `rejects an accessor without invoking it (archived=${archived})`,
      () => {
        const input = createAggregate(
          archived ? 1 : 2,
          archived ? 1 : 0,
        );

        const getter = vi.fn(
          () => "step-1",
        );

        const dependencies = ["step-1"];

        Object.defineProperty(
          dependencies,
          "0",
          {
            get: getter,
            enumerable: true,
            configurable: true,
          },
        );

        input.steps[1].entity.dependencyIds =
          dependencies;

        expectError(
          () =>
            assertGrowthPathAggregateDependencies(
              input,
              EXPECTATION,
            ),
          "INTEGRITY_ERROR",
        );

        expect(getter).not.toHaveBeenCalled();
      },
    );

    it(
      `rejects a proxy dependency array (archived=${archived})`,
      () => {
        const input = createAggregate(
          archived ? 1 : 2,
          archived ? 1 : 0,
        );

        const trap = vi.fn(
          () => {
            throw new Error(
              "Unexpected proxy access.",
            );
          },
        );

        input.steps[1].entity.dependencyIds =
          new Proxy(
            ["step-1"],
            {
              get: trap,
              ownKeys: trap,
              getPrototypeOf: trap,
            },
          );

        expectError(
          () =>
            assertGrowthPathAggregateDependencies(
              input,
              EXPECTATION,
            ),
          "INTEGRITY_ERROR",
        );

        expect(trap).not.toHaveBeenCalled();
      },
    );

    it(
      `rejects extra dependency array properties (archived=${archived})`,
      () => {
        const input = createAggregate(
          archived ? 1 : 2,
          archived ? 1 : 0,
        );

        const dependencies = ["step-1"];

        Object.defineProperty(
          dependencies,
          "unexpected",
          {
            value: true,
            enumerable: true,
          },
        );

        input.steps[1].entity.dependencyIds =
          dependencies;

        expectError(
          () =>
            assertGrowthPathAggregateDependencies(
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

describe("Development path dependency membership integrity", () => {
  for (const corruption of [
    "foreign parent owner",
    "foreign parent identifier",
    "foreign step owner",
    "foreign step parent",
    "duplicate active identifier",
    "duplicate archived identifier",
    "invalid parent reference",
    "invalid step reference",
  ] as const) {
    it(
      `rejects ${corruption}`,
      () => {
        const input =
          createDependencyAggregate(
            [
              [],
              ["step-1"],
              ["step-2"],
              ["step-3"],
            ],
            [3],
          );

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
            input.steps[1] = createStep(1, {
              userId: "foreign-user",
              dependencyIds: ["step-1"],
            });
            break;

          case "foreign step parent":
            input.steps[1] = createStep(1, {
              pathId: "foreign-path",
              dependencyIds: ["step-1"],
            });
            break;

          case "duplicate active identifier":
            input.steps.push(input.steps[0]);
            break;

          case "duplicate archived identifier":
            input.steps.push(input.steps[3]);
            break;

          case "invalid parent reference":
            input.path = {
              ...input.path,

              reference: {
                ...input.path.reference,
                id: "foreign-path",
              } as DocumentReference,
            };
            break;

          case "invalid step reference":
            input.steps[1] = {
              ...input.steps[1],

              reference: {
                ...input.steps[1].reference,
                id: "foreign-step",
              } as DocumentReference,
            };
            break;
        }

        expectError(
          () =>
            assertGrowthPathAggregateDependencies(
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
   Graph validation scope
========================================================= */

describe("Development path dependency validation scope", () => {
  it("does not enforce active step capacity", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).size,
    ).toBe(MAXIMUM_STEPS + 1);
  });

  it("does not enforce active order uniqueness", () => {
    const input = createAggregate(2);

    input.steps[1].entity.order = 0;

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).size,
    ).toBe(2);
  });

  it("does not reconcile stored parent progress", () => {
    const input = createAggregate(5);

    expect(input.path.entity.totalSteps).toBe(0);

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).size,
    ).toBe(5);
  });

  it("does not require prerequisites to be completed", () => {
    const input =
      createDependencyAggregate([
        [],
        ["step-1"],
      ]);

    expect(
      input.steps[0].entity.status,
    ).toBe("not-started");

    expect(() =>
      assertGrowthPathAggregateDependencies(
        input,
        EXPECTATION,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Runtime projection isolation
========================================================= */

describe("Development path dependency projection mutation isolation", () => {
  it("isolates mutations to returned dependency arrays", () => {
    const input =
      createDependencyAggregate([
        [],
        ["step-1"],
      ]);

    const before = structuredClone(input);

    const graph =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      );

    const dependencies =
      graph.get("step-2") as string[];

    dependencies.push("missing-step");

    expect(input).toEqual(before);

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).get("step-2"),
    ).toEqual(["step-1"]);
  });

  it("isolates mutations to returned graph membership", () => {
    const input =
      createDependencyAggregate([
        [],
        ["step-1"],
      ]);

    const before = structuredClone(input);

    const graph =
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ) as Map<string, readonly string[]>;

    graph.delete("step-1");

    graph.set(
      "foreign-step",
      ["missing-step"],
    );

    expect(input).toEqual(before);

    expect(
      getGrowthPathAggregateDependencyGraph(
        input,
        EXPECTATION,
      ).size,
    ).toBe(2);
  });

  it("preserves the input when graph validation fails", () => {
    const input =
      createDependencyAggregate([
        ["step-2"],
        ["step-1"],
      ]);

    const before = structuredClone(input);

    expectError(
      () =>
        assertGrowthPathAggregateDependencies(
          input,
          EXPECTATION,
        ),
      "INTEGRITY_ERROR",
    );

    expect(input).toEqual(before);
  });
});
