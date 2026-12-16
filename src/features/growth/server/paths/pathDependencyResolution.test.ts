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
  resolveGrowthPathStepCreationDependencies,
  resolveGrowthPathStepDependencyChange,
} from "./pathDependencyResolution";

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
   Candidate dependency fixtures
========================================================= */

const NEW_STEP_ID = "new-step";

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

type TestAggregate =
  ReturnType<typeof createDependencyAggregate>;

function resolveCreation(
  input: TestAggregate,
  dependencyIds: readonly string[],
  stepId = NEW_STEP_ID,
) {
  return resolveGrowthPathStepCreationDependencies(
    input,
    EXPECTATION,
    stepId,
    dependencyIds,
  );
}

function resolveChange(
  input: TestAggregate,
  stepId: string,
  dependencyIds: readonly string[],
) {
  return resolveGrowthPathStepDependencyChange(
    input,
    EXPECTATION,
    stepId,
    dependencyIds,
  );
}

/* =========================================================
   Successful creation dependency resolution
========================================================= */

describe("Development path creation dependencies", () => {
  it.each([0, 1, 5, 50, MAXIMUM_STEPS])(
    "accepts empty dependencies with %i existing steps",
    (count) => {
      const input = createAggregate(count);

      expect(
        resolveCreation(input, []),
      ).toEqual([]);
    },
  );

  it.each([1, 2, 5, 10, 25, 50])(
    "accepts %i active dependencies",
    (count) => {
      const input = createAggregate(count);

      const requested = input.steps.map(
        ({ entity }) => entity.id,
      );

      expect(
        resolveCreation(input, requested),
      ).toEqual(requested);
    },
  );

  it("preserves requested dependency ordering", () => {
    const input = createAggregate(3);

    expect(
      resolveCreation(input, [
        "step-3",
        "step-1",
        "step-2",
      ]),
    ).toEqual([
      "step-3",
      "step-1",
      "step-2",
    ]);
  });

  it("accepts redundant transitive dependencies", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-2"],
    ]);

    expect(
      resolveCreation(input, [
        "step-1",
        "step-2",
        "step-3",
      ]),
    ).toEqual([
      "step-1",
      "step-2",
      "step-3",
    ]);
  });

  it("accepts active dependencies with historical archived prerequisites", () => {
    const input = createDependencyAggregate(
      [
        [],
        ["step-1"],
      ],
      [0],
    );

    expect(
      resolveCreation(input, ["step-2"]),
    ).toEqual(["step-2"]);
  });
});

/* =========================================================
   Creation dependency rejection
========================================================= */

describe("Development path creation dependency rejection", () => {
  it.each([
    "missing-step",
    "foreign-step",
    "step-999",
  ])(
    "rejects unresolved reference %s",
    (dependencyId) => {
      const input = createAggregate(3);

      expectError(
        () =>
          resolveCreation(input, [
            dependencyId,
          ]),
        "REFERENCE_NOT_FOUND",
      );
    },
  );

  it("rejects a newly introduced archived dependency", () => {
    const input = createAggregate(1, 1);

    expectError(
      () =>
        resolveCreation(input, ["step-2"]),
      "REFERENCE_ARCHIVED",
    );
  });

  it("rejects an archived dependency among active references", () => {
    const input = createAggregate(2, 1);

    expectError(
      () =>
        resolveCreation(input, [
          "step-1",
          "step-3",
          "step-2",
        ]),
      "REFERENCE_ARCHIVED",
    );
  });

  it("rejects self-dependency", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveCreation(input, [
          NEW_STEP_ID,
        ]),
      "VALIDATION_FAILED",
    );
  });

  it("rejects duplicate dependencies", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveCreation(input, [
          "step-1",
          "step-1",
        ]),
      "VALIDATION_FAILED",
    );
  });

  it("rejects an existing active identifier", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveCreation(
          input,
          [],
          "step-1",
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an existing archived identifier", () => {
    const input = createAggregate(1, 1);

    expectError(
      () =>
        resolveCreation(
          input,
          [],
          "step-2",
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid allocated identifier", () => {
    const input = createAggregate(1);

    expectError(
      () =>
        resolveCreation(
          input,
          [],
          "invalid/id",
        ),
      "VALIDATION_FAILED",
    );
  });
});

/* =========================================================
   Successful dependency changes
========================================================= */

describe("Development path meaningful dependency changes", () => {
  it("adds an initial dependency", () => {
    const input = createAggregate(2);

    expect(
      resolveChange(
        input,
        "step-2",
        ["step-1"],
      ),
    ).toEqual({
      previousDependencyIds: [],
      resultingDependencyIds: ["step-1"],
      changed: true,
    });
  });

  it("adds a dependency while retaining existing dependencies", () => {
    const input = createDependencyAggregate([
      [],
      [],
      ["step-1"],
    ]);

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-1", "step-2"],
      ),
    ).toEqual({
      previousDependencyIds: ["step-1"],
      resultingDependencyIds: [
        "step-1",
        "step-2",
      ],
      changed: true,
    });
  });

  it("removes one existing dependency", () => {
    const input = createDependencyAggregate([
      [],
      [],
      ["step-1", "step-2"],
    ]);

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-2"],
      ),
    ).toEqual({
      previousDependencyIds: [
        "step-1",
        "step-2",
      ],
      resultingDependencyIds: ["step-2"],
      changed: true,
    });
  });

  it("removes all existing dependencies", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
    ]);

    expect(
      resolveChange(input, "step-2", []),
    ).toEqual({
      previousDependencyIds: ["step-1"],
      resultingDependencyIds: [],
      changed: true,
    });
  });

  it("replaces an existing dependency", () => {
    const input = createDependencyAggregate([
      [],
      [],
      ["step-1"],
    ]);

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-2"],
      ),
    ).toEqual({
      previousDependencyIds: ["step-1"],
      resultingDependencyIds: ["step-2"],
      changed: true,
    });
  });

  it("preserves requested ordering for meaningful changes", () => {
    const input = createAggregate(4);

    expect(
      resolveChange(
        input,
        "step-4",
        [
          "step-3",
          "step-1",
          "step-2",
        ],
      ).resultingDependencyIds,
    ).toEqual([
      "step-3",
      "step-1",
      "step-2",
    ]);
  });

  it("permits dependencies on higher-order steps", () => {
    const input = createAggregate(3);

    expect(
      resolveChange(
        input,
        "step-1",
        ["step-3"],
      ).changed,
    ).toBe(true);
  });

  it("permits redundant transitive dependencies", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      [],
    ]);

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-1", "step-2"],
      ).changed,
    ).toBe(true);
  });
});

/* =========================================================
   Semantic dependency no-ops
========================================================= */

describe("Development path dependency no-ops", () => {
  it("recognizes unchanged empty dependencies", () => {
    const input = createAggregate(1);

    expect(
      resolveChange(input, "step-1", []),
    ).toEqual({
      previousDependencyIds: [],
      resultingDependencyIds: [],
      changed: false,
    });
  });

  it("recognizes identical nonempty dependencies", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
    ]);

    expect(
      resolveChange(
        input,
        "step-2",
        ["step-1"],
      ),
    ).toEqual({
      previousDependencyIds: ["step-1"],
      resultingDependencyIds: ["step-1"],
      changed: false,
    });
  });

  it.each([
    ["step-1", "step-2", "step-3"],
    ["step-1", "step-3", "step-2"],
    ["step-2", "step-1", "step-3"],
    ["step-2", "step-3", "step-1"],
    ["step-3", "step-1", "step-2"],
    ["step-3", "step-2", "step-1"],
  ].map((requested) => ({ requested })))(
    "preserves stored ordering for permutation $requested",
    ({ requested }) => {
      const stored = [
        "step-1",
        "step-2",
        "step-3",
      ];

      const input =
        createDependencyAggregate([
          [],
          [],
          [],
          stored,
        ]);

      expect(
        resolveChange(
          input,
          "step-4",
          requested,
        ),
      ).toEqual({
        previousDependencyIds: stored,
        resultingDependencyIds: stored,
        changed: false,
      });
    },
  );
});

/* =========================================================
   Archived dependency preservation
========================================================= */

describe("Development path historical dependency changes", () => {
  it("retains an existing archived dependency", () => {
    const input = createDependencyAggregate(
      [
        [],
        ["step-1"],
      ],
      [0],
    );

    expect(
      resolveChange(
        input,
        "step-2",
        ["step-1"],
      ).changed,
    ).toBe(false);
  });

  it("removes an existing archived dependency", () => {
    const input = createDependencyAggregate(
      [
        [],
        ["step-1"],
      ],
      [0],
    );

    expect(
      resolveChange(input, "step-2", []),
    ).toEqual({
      previousDependencyIds: ["step-1"],
      resultingDependencyIds: [],
      changed: true,
    });
  });

  it("retains an archived dependency while adding an active one", () => {
    const input = createDependencyAggregate(
      [
        [],
        [],
        ["step-1"],
      ],
      [0],
    );

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-1", "step-2"],
      ).changed,
    ).toBe(true);
  });

  it("replaces an archived dependency with an active one", () => {
    const input = createDependencyAggregate(
      [
        [],
        [],
        ["step-1"],
      ],
      [0],
    );

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-2"],
      ).changed,
    ).toBe(true);
  });

  it("rejects a newly introduced archived dependency", () => {
    const input = createAggregate(1, 1);

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-2"],
        ),
      "REFERENCE_ARCHIVED",
    );
  });

  it("rejects a new archived dependency despite retaining another", () => {
    const input = createDependencyAggregate(
      [
        [],
        [],
        ["step-1"],
      ],
      [0, 1],
    );

    expectError(
      () =>
        resolveChange(
          input,
          "step-3",
          ["step-1", "step-2"],
        ),
      "REFERENCE_ARCHIVED",
    );
  });

  it("rejects reintroducing a removed archived dependency", () => {
    const input = createDependencyAggregate(
      [
        [],
        ["step-1"],
      ],
      [0],
    );

    const removal = resolveChange(
      input,
      "step-2",
      [],
    );

    input.steps[1].entity.dependencyIds = [
      ...removal.resultingDependencyIds,
    ];

    expectError(
      () =>
        resolveChange(
          input,
          "step-2",
          ["step-1"],
        ),
      "REFERENCE_ARCHIVED",
    );
  });

  it("rejects changes to an archived target", () => {
    const input = createAggregate(1, 1);

    expectError(
      () =>
        resolveChange(
          input,
          "step-2",
          ["step-1"],
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects semantic no-ops on an archived target", () => {
    const input = createAggregate(0, 1);

    expectError(
      () =>
        resolveChange(input, "step-1", []),
      "INVALID_TRANSITION",
    );
  });
});

/* =========================================================
   Candidate circular dependencies
========================================================= */

describe("Development path candidate dependency cycles", () => {
  it.each([2, 3, 5, 10, 50, MAXIMUM_STEPS])(
    "rejects a cycle involving %i vertices",
    (count) => {
      const input =
        createDependencyAggregate(
          createDependencyChain(count),
        );

      expectError(
        () =>
          resolveChange(
            input,
            "step-1",
            [`step-${count}`],
          ),
        "DEPENDENCY_CYCLE",
      );
    },
  );

  it("rejects a cycle through an archived intermediate step", () => {
    const input = createDependencyAggregate(
      [
        [],
        ["step-1"],
        ["step-2"],
      ],
      [1],
    );

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-3"],
        ),
      "DEPENDENCY_CYCLE",
    );
  });

  it("rejects a cycle among multiple requested dependencies", () => {
    const input = createDependencyAggregate([
      [],
      [],
      ["step-1"],
      ["step-3"],
    ]);

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-2", "step-4"],
        ),
      "DEPENDENCY_CYCLE",
    );
  });

  it("rejects a cycle despite removing previous dependencies", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-2"],
    ]);

    expectError(
      () =>
        resolveChange(
          input,
          "step-2",
          ["step-3"],
        ),
      "DEPENDENCY_CYCLE",
    );
  });

  it("accepts a diamond without treating shared prerequisites as cycles", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
      ["step-1"],
      [],
    ]);

    expect(
      resolveChange(
        input,
        "step-4",
        ["step-2", "step-3"],
      ).changed,
    ).toBe(true);
  });
});

/* =========================================================
   Invalid dependency change requests
========================================================= */

describe("Development path invalid dependency changes", () => {
  it("rejects a missing target", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveChange(
          input,
          "missing-step",
          [],
        ),
      "NOT_FOUND",
    );
  });

  it("rejects an invalid target identifier", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveChange(
          input,
          "invalid/id",
          [],
        ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects self-dependency", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-1"],
        ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects duplicate dependencies", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveChange(
          input,
          "step-2",
          ["step-1", "step-1"],
        ),
      "VALIDATION_FAILED",
    );
  });

  it.each([
    "missing-step",
    "foreign-step",
    "step-999",
  ])(
    "rejects unresolved dependency %s",
    (dependencyId) => {
      const input = createAggregate(2);

      expectError(
        () =>
          resolveChange(
            input,
            "step-1",
            [dependencyId],
          ),
        "REFERENCE_NOT_FOUND",
      );
    },
  );
});

/* =========================================================
   Stored corruption precedence
========================================================= */

describe("Development path candidate stored integrity", () => {
  for (const mode of [
    "creation",
    "update",
  ] as const) {
    it(
      `rejects stored missing references before ${mode}`,
      () => {
        const input =
          createDependencyAggregate([
            [],
            ["missing-step"],
          ]);

        expectError(
          () =>
            mode === "creation"
              ? resolveCreation(input, [])
              : resolveChange(
                  input,
                  "step-1",
                  [],
                ),
          "INTEGRITY_ERROR",
        );
      },
    );

    it(
      `rejects stored cycles before ${mode}`,
      () => {
        const input =
          createDependencyAggregate([
            ["step-2"],
            ["step-1"],
          ]);

        expectError(
          () =>
            mode === "creation"
              ? resolveCreation(input, [])
              : resolveChange(
                  input,
                  "step-1",
                  [],
                ),
          "INTEGRITY_ERROR",
        );
      },
    );
  }
});

/* =========================================================
   Candidate resolution isolation
========================================================= */

describe("Development path candidate dependency isolation", () => {
  it("does not mutate creation inputs", () => {
    const input = createAggregate(3);

    const requested = [
      "step-2",
      "step-1",
    ];

    const before = structuredClone(input);
    const requestedBefore = [...requested];

    resolveCreation(input, requested);

    expect(input).toEqual(before);
    expect(requested).toEqual(requestedBefore);
  });

  it("returns an independent creation dependency array", () => {
    const input = createAggregate(2);

    const requested = ["step-1"];

    const result =
      resolveCreation(input, requested);

    expect(result).not.toBe(requested);

    (result as string[]).push("step-2");

    expect(requested).toEqual(["step-1"]);
  });

  it("does not mutate meaningful update inputs", () => {
    const input = createDependencyAggregate([
      [],
      [],
      ["step-1"],
    ]);

    const requested = ["step-2"];

    const before = structuredClone(input);

    resolveChange(
      input,
      "step-3",
      requested,
    );

    expect(input).toEqual(before);
    expect(requested).toEqual(["step-2"]);
  });

  it("returns independent meaningful update arrays", () => {
    const input = createDependencyAggregate([
      [],
      [],
      ["step-1"],
    ]);

    const requested = ["step-2"];

    const result = resolveChange(
      input,
      "step-3",
      requested,
    );

    expect(
      result.previousDependencyIds,
    ).not.toBe(
      input.steps[2].entity.dependencyIds,
    );

    expect(
      result.resultingDependencyIds,
    ).not.toBe(requested);
  });

  it("returns independent no-op arrays", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
    ]);

    const result = resolveChange(
      input,
      "step-2",
      ["step-1"],
    );

    expect(
      result.previousDependencyIds,
    ).not.toBe(
      result.resultingDependencyIds,
    );

    (
      result.resultingDependencyIds as string[]
    ).push("missing-step");

    expect(
      result.previousDependencyIds,
    ).toEqual(["step-1"]);

    expect(
      input.steps[1].entity.dependencyIds,
    ).toEqual(["step-1"]);
  });

  it("preserves input when candidate validation fails", () => {
    const input = createDependencyAggregate([
      [],
      ["step-1"],
    ]);

    const before = structuredClone(input);

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-2"],
        ),
      "DEPENDENCY_CYCLE",
    );

    expect(input).toEqual(before);
  });

  it("produces deterministic results", () => {
    const input = createAggregate(3);

    const requested = [
      "step-2",
      "step-1",
    ];

    expect(
      resolveChange(
        input,
        "step-3",
        requested,
      ),
    ).toEqual(
      resolveChange(
        input,
        "step-3",
        requested,
      ),
    );
  });
});

/* =========================================================
   Independent candidate graph reference implementation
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

  return dependencies.some(
    (_, index) => visit(index),
  );
}

function enumerateDependencyGraphs(
  count: number,
): number[][][] {
  const edges: Array<
    readonly [number, number]
  > = [];

  for (let source = 0; source < count; source += 1) {
    for (
      let destination = 0;
      destination < count;
      destination += 1
    ) {
      if (source !== destination) {
        edges.push([source, destination]);
      }
    }
  }

  const graphs: number[][][] = [];

  for (
    let mask = 0;
    mask < 2 ** edges.length;
    mask += 1
  ) {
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

        dependencies[source].push(destination);
      }
    }

    if (!referenceContainsCycle(dependencies)) {
      graphs.push(dependencies);
    }
  }

  return graphs;
}

function dependencyIdentifiers(
  indices: readonly number[],
): string[] {
  return indices.map(
    (index) => `step-${index + 1}`,
  );
}

/* =========================================================
   Exhaustive candidate graph replacement

   Every valid stored graph through four vertices is
   tested against every possible replacement dependency
   set for every target vertex.
========================================================= */

describe("Development path exhaustive candidate graphs", () => {
  for (const count of [2, 3, 4]) {
    const graphs =
      enumerateDependencyGraphs(count);

    for (
      let graphIndex = 0;
      graphIndex < graphs.length;
      graphIndex += 1
    ) {
      const stored = graphs[graphIndex];

      for (
        let target = 0;
        target < count;
        target += 1
      ) {
        const available = Array.from(
          { length: count },
          (_, index) => index,
        ).filter(
          (index) => index !== target,
        );

        for (
          let mask = 0;
          mask < 2 ** available.length;
          mask += 1
        ) {
          const requested = available.filter(
            (_, index) =>
              (mask & (1 << index)) !== 0,
          );

          it(
            `matches reference for ${count} vertices, graph ${graphIndex}, target ${target}, mask ${mask}`,
            () => {
              const input =
                createDependencyAggregate(
                  stored.map(
                    dependencyIdentifiers,
                  ),
                );

              const before =
                structuredClone(input);

              const candidate =
                stored.map(
                  (dependencies) => [
                    ...dependencies,
                  ],
                );

              candidate[target] = [
                ...requested,
              ];

              const targetId =
                `step-${target + 1}`;

              const requestedIds =
                dependencyIdentifiers(requested);

              if (
                referenceContainsCycle(candidate)
              ) {
                expectError(
                  () =>
                    resolveChange(
                      input,
                      targetId,
                      requestedIds,
                    ),
                  "DEPENDENCY_CYCLE",
                );
              } else {
                const previousIds =
                  dependencyIdentifiers(
                    stored[target],
                  );

                const changed =
                  previousIds.length !==
                    requestedIds.length ||
                  previousIds.some(
                    (id) =>
                      !requestedIds.includes(id),
                  );

                expect(
                  resolveChange(
                    input,
                    targetId,
                    requestedIds,
                  ),
                ).toEqual({
                  previousDependencyIds:
                    previousIds,

                  resultingDependencyIds:
                    changed
                      ? requestedIds
                      : previousIds,

                  changed,
                });
              }

              expect(input).toEqual(before);
            },
          );
        }
      }
    }
  }
});

/* =========================================================
   Exhaustive creation dependency sets
========================================================= */

describe("Development path exhaustive creation dependencies", () => {
  for (const count of [2, 3, 4]) {
    const graphs =
      enumerateDependencyGraphs(count);

    for (
      let graphIndex = 0;
      graphIndex < graphs.length;
      graphIndex += 1
    ) {
      const stored = graphs[graphIndex];

      for (
        let mask = 0;
        mask < 2 ** count;
        mask += 1
      ) {
        it(
          `accepts creation with ${count} vertices, graph ${graphIndex}, mask ${mask}`,
          () => {
            const input =
              createDependencyAggregate(
                stored.map(
                  dependencyIdentifiers,
                ),
              );

            const requested =
              Array.from(
                { length: count },
                (_, index) => index,
              ).filter(
                (index) =>
                  (mask & (1 << index)) !== 0,
              );

            const requestedIds =
              dependencyIdentifiers(requested);

            const before =
              structuredClone(input);

            expect(
              resolveCreation(
                input,
                requestedIds,
              ),
            ).toEqual(requestedIds);

            expect(input).toEqual(before);
          },
        );
      }
    }
  }
});

/* =========================================================
   Malformed requested dependencies
========================================================= */

describe("Development path malformed candidate dependencies", () => {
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
      create: () => ({ 0: "step-1" }),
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
      create: () => ["step-1", "step-1"],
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
      label: "symbol identifier",
      create: () => [Symbol("step")],
    },
    {
      label: "bigint identifier",
      create: () => [BigInt(1)],
    },
  ];

  for (const mode of [
    "creation",
    "update",
  ] as const) {
    it.each(malformed)(
      `rejects $label during ${mode}`,
      ({ create }) => {
        const input = createAggregate(3);

        const requested =
          create() as readonly string[];

        expectError(
          () =>
            mode === "creation"
              ? resolveCreation(
                  input,
                  requested,
                )
              : resolveChange(
                  input,
                  "step-3",
                  requested,
                ),
          "VALIDATION_FAILED",
        );
      },
    );
  }
});

/* =========================================================
   Unsafe candidate structures
========================================================= */

describe("Development path unsafe candidate dependencies", () => {
  for (const mode of [
    "creation",
    "update",
  ] as const) {
    function resolve(
      requested: readonly string[],
    ) {
      const input = createAggregate(3);

      return mode === "creation"
        ? resolveCreation(input, requested)
        : resolveChange(
            input,
            "step-3",
            requested,
          );
    }

    it(
      `rejects accessors without invocation during ${mode}`,
      () => {
        const getter = vi.fn(
          () => "step-1",
        );

        const requested = ["step-1"];

        Object.defineProperty(
          requested,
          "0",
          {
            get: getter,
            enumerable: true,
            configurable: true,
          },
        );

        expectError(
          () => resolve(requested),
          "VALIDATION_FAILED",
        );

        expect(getter).not.toHaveBeenCalled();
      },
    );

    it(
      `rejects proxies without invoking traps during ${mode}`,
      () => {
        const trap = vi.fn(() => {
          throw new Error(
            "Unexpected proxy access.",
          );
        });

        const requested = new Proxy(
          ["step-1"],
          {
            get: trap,
            ownKeys: trap,
            getPrototypeOf: trap,
          },
        );

        expectError(
          () => resolve(requested),
          "VALIDATION_FAILED",
        );

        expect(trap).not.toHaveBeenCalled();
      },
    );

    it(
      `rejects extra array properties during ${mode}`,
      () => {
        const requested = ["step-1"];

        Object.defineProperty(
          requested,
          "unexpected",
          {
            value: true,
            enumerable: true,
          },
        );

        expectError(
          () => resolve(requested),
          "VALIDATION_FAILED",
        );
      },
    );

    it(
      `rejects cyclic request structures during ${mode}`,
      () => {
        const requested: unknown[] = [];

        requested.push(requested);

        expectError(
          () =>
            resolve(
              requested as string[],
            ),
          "VALIDATION_FAILED",
        );
      },
    );

    it(
      `accepts frozen dependency arrays during ${mode}`,
      () => {
        const requested = Object.freeze([
          "step-1",
          "step-2",
        ]);

        const result = resolve(requested);

        expect(result).toBeDefined();

        expect(requested).toEqual([
          "step-1",
          "step-2",
        ]);
      },
    );
  }
});

/* =========================================================
   Dependency count boundaries
========================================================= */

describe("Development path candidate dependency limits", () => {
  for (const mode of [
    "creation",
    "update",
  ] as const) {
    it.each([0, 1, 49, 50])(
      `accepts %i dependencies during ${mode}`,
      (count) => {
        const input = createAggregate(52);

        const requested =
          Array.from(
            { length: count },
            (_, index) =>
              `step-${index + 1}`,
          );

        if (mode === "creation") {
          expect(
            resolveCreation(
              input,
              requested,
            ),
          ).toEqual(requested);
        } else {
          expect(
            resolveChange(
              input,
              "step-52",
              requested,
            ).resultingDependencyIds,
          ).toEqual(requested);
        }
      },
    );

    it.each([51, 52, 100, 200])(
      `rejects %i dependencies during ${mode}`,
      (count) => {
        const input = createAggregate(200);

        const requested =
          Array.from(
            { length: count },
            (_, index) =>
              `step-${index + 1}`,
          );

        expectError(
          () =>
            mode === "creation"
              ? resolveCreation(
                  input,
                  requested,
                )
              : resolveChange(
                  input,
                  "step-200",
                  requested,
                ),
          "VALIDATION_FAILED",
        );
      },
    );
  }
});

/* =========================================================
   Large historical candidate traversal
========================================================= */

describe("Development path historical candidate traversal", () => {
  it.each([500, 1000, 2000, 5000])(
    "detects a candidate cycle through %i historical vertices",
    (count) => {
      const input =
        createDependencyAggregate(
          createDependencyChain(count),
          Array.from(
            { length: count - 2 },
            (_, index) => index + 1,
          ),
        );

      expectError(
        () =>
          resolveChange(
            input,
            "step-1",
            [`step-${count}`],
          ),
        "DEPENDENCY_CYCLE",
      );
    },
  );

  it.each([500, 1000, 2000, 5000])(
    "accepts a valid candidate through %i historical vertices",
    (count) => {
      const dependencies =
        createDependencyChain(count);

      dependencies.push([]);

      const input =
        createDependencyAggregate(
          dependencies,
          Array.from(
            { length: count - 2 },
            (_, index) => index + 1,
          ),
        );

      expect(
        resolveChange(
          input,
          `step-${count + 1}`,
          [`step-${count}`],
        ),
      ).toEqual({
        previousDependencyIds: [],
        resultingDependencyIds: [
          `step-${count}`,
        ],
        changed: true,
      });
    },
  );
});

/* =========================================================
   Candidate validation precedence
========================================================= */

describe("Development path candidate dependency precedence", () => {
  for (const mode of [
    "creation",
    "update",
  ] as const) {
    it(
      `prioritizes stored corruption over malformed requests during ${mode}`,
      () => {
        const input =
          createDependencyAggregate([
            [],
            ["missing-step"],
          ]);

        expectError(
          () =>
            mode === "creation"
              ? resolveCreation(
                  input,
                  null as unknown as string[],
                  "invalid/id",
                )
              : resolveChange(
                  input,
                  "invalid/id",
                  null as unknown as string[],
                ),
          "INTEGRITY_ERROR",
        );
      },
    );

    it(
      `prioritizes malformed dependencies over missing references during ${mode}`,
      () => {
        const input = createAggregate(3);

        const requested = [
          "missing-step",
          "invalid/id",
        ];

        expectError(
          () =>
            mode === "creation"
              ? resolveCreation(
                  input,
                  requested,
                )
              : resolveChange(
                  input,
                  "step-3",
                  requested,
                ),
          "VALIDATION_FAILED",
        );
      },
    );
  }

  it("prioritizes allocated identifier collisions over malformed creation dependencies", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveCreation(
          input,
          null as unknown as string[],
          "step-1",
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes malformed dependencies over missing update targets", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveChange(
          input,
          "missing-step",
          ["invalid/id"],
        ),
      "VALIDATION_FAILED",
    );
  });

  it("prioritizes missing targets over missing dependency references", () => {
    const input = createAggregate(2);

    expectError(
      () =>
        resolveChange(
          input,
          "missing-target",
          ["missing-dependency"],
        ),
      "NOT_FOUND",
    );
  });

  it("prioritizes archived targets over missing dependency references", () => {
    const input = createAggregate(1, 1);

    expectError(
      () =>
        resolveChange(
          input,
          "step-2",
          ["missing-dependency"],
        ),
      "INVALID_TRANSITION",
    );
  });

  it("prioritizes missing dependency references over candidate cycles", () => {
    const input =
      createDependencyAggregate([
        [],
        ["step-1"],
      ]);

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-2", "missing-step"],
        ),
      "REFERENCE_NOT_FOUND",
    );
  });

  it("prioritizes newly archived references over candidate cycles", () => {
    const input =
      createDependencyAggregate(
        [
          [],
          ["step-1"],
          [],
        ],
        [2],
      );

    expectError(
      () =>
        resolveChange(
          input,
          "step-1",
          ["step-2", "step-3"],
        ),
      "REFERENCE_ARCHIVED",
    );
  });
});

/* =========================================================
   Candidate resolution scope
========================================================= */

describe("Development path candidate dependency scope", () => {
  it("does not enforce creation capacity", () => {
    const input =
      createAggregate(MAXIMUM_STEPS);

    expect(
      resolveCreation(input, ["step-1"]),
    ).toEqual(["step-1"]);
  });

  it("does not enforce active ordering uniqueness", () => {
    const input = createAggregate(3);

    input.steps[1].entity.order = 0;

    expect(
      resolveChange(
        input,
        "step-3",
        ["step-1", "step-2"],
      ).changed,
    ).toBe(true);
  });

  it("does not require prerequisites to be completed", () => {
    const input = createAggregate(2);

    expect(
      input.steps[0].entity.status,
    ).toBe("not-started");

    expect(
      resolveChange(
        input,
        "step-2",
        ["step-1"],
      ).changed,
    ).toBe(true);
  });

  it("does not reconcile parent progress", () => {
    const input = createAggregate(3);

    expect(
      input.path.entity.totalSteps,
    ).toBe(0);

    expect(
      resolveCreation(input, ["step-1"]),
    ).toEqual(["step-1"]);
  });
});
