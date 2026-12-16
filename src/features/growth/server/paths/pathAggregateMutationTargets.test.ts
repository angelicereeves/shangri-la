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
  loadGrowthPath,
  loadGrowthPathStep,
  loadGrowthPathSteps,
} from "./pathPersistence";

import {
  loadGrowthPathAggregate,
  loadGrowthPathAggregateMutationTarget,
  loadGrowthPathAggregateParentMutationTarget,
  loadGrowthPathAggregateStepMutationTarget,
} from "./pathAggregateLoader";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

vi.mock("./pathPersistence", () => ({
  loadGrowthPath: vi.fn(),
  loadGrowthPathStep: vi.fn(),
  loadGrowthPathSteps: vi.fn(),
}));

/* =========================================================
   Transactional loader test helpers
========================================================= */

const mockLoadPath =
  vi.mocked(loadGrowthPath);

const mockLoadSteps =
  vi.mocked(loadGrowthPathSteps);

function createLoaderContext(): GrowthPersistenceContext {
  return {
    userId: USER_ID,
    timestamp: UPDATED_AT,

    database: {} as GrowthPersistenceContext["database"],

    transaction: {} as GrowthPersistenceContext["transaction"],
  };
}

function configureLoader(
  input: ProgressAggregate,
) {
  mockLoadPath.mockReset();
  mockLoadSteps.mockReset();

  mockLoadPath.mockResolvedValue(
    input.path,
  );

  mockLoadSteps.mockResolvedValue(
    input.steps,
  );

  return createLoaderContext();
}

async function expectLoaderError(
  context: GrowthPersistenceContext,
  code: string,
  pathId: string = PATH_ID,
): Promise<void> {
  await expect(
    loadGrowthPathAggregate(
      context,
      pathId,
    ),
  ).rejects.toMatchObject({
    code,
  });
}

/* =========================================================
   Aggregate mutation target helpers
========================================================= */

const mockLoadStep =
  vi.mocked(loadGrowthPathStep);

function configureMutationLoader(
  input: ProgressAggregate,
) {
  mockLoadStep.mockReset();

  return configureLoader(input);
}

function createPathTarget(
  input: ProgressAggregate,
) {
  return {
    entityId: input.path.entity.id,
    expectedVersion: input.path.entity.version,
  };
}

function createParentTarget(
  input: ProgressAggregate,
) {
  return {
    pathId: input.path.entity.id,
    expectedPathVersion: input.path.entity.version,
  };
}

function createStepTarget(
  input: ProgressAggregate,
  index = 0,
) {
  const step = input.steps[index].entity;

  return {
    ...createParentTarget(input),
    entityId: step.id,
    expectedVersion: step.version,
  };
}

async function expectMutationError(
  operation: Promise<unknown>,
  code: string,
): Promise<void> {
  await expect(operation).rejects.toMatchObject({
    code,
  });
}

/* =========================================================
   Standalone aggregate mutation targets
========================================================= */

describe("Development path aggregate mutation targets", () => {
  it("loads an authoritative versioned aggregate", async () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateMutationTarget(
        context,
        createPathTarget(input),
      );

    expect(result.documents).toEqual(input);

    expect(result.projections.progress).toEqual({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });

  it("loads an empty versioned aggregate", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateMutationTarget(
        context,
        createPathTarget(input),
      );

    expect(result.documents.steps).toEqual([]);

    expect(
      result.projections.capacity.remainingCapacity,
    ).toBe(MAXIMUM_STEPS);
  });

  it("rejects archived parents by default", async () => {
    const input =
      createConsistentAggregate(
        ["completed"],
        {
          archivedAt: ARCHIVED_AT,
        },
      );

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateMutationTarget(
        context,
        createPathTarget(input),
      ),
      "INVALID_TRANSITION",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it("loads archived parents for restoration", async () => {
    const input =
      createConsistentAggregate(
        ["completed"],
        {
          archivedAt: ARCHIVED_AT,
        },
      );

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateMutationTarget(
        context,
        createPathTarget(input),
        "archived",
      );

    expect(
      result.documents.path.entity.archivedAt,
    ).toBe(ARCHIVED_AT);
  });

  it("rejects active parents when archived state is required", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateMutationTarget(
        context,
        createPathTarget(input),
        "archived",
      ),
      "INVALID_TRANSITION",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "permits archive state %s under the unrestricted policy",
    async (archived) => {
      const input = createAggregate(
        0,
        0,
        archived
          ? { archivedAt: ARCHIVED_AT }
          : {},
      );

      const context =
        configureMutationLoader(input);

      const result =
        await loadGrowthPathAggregateMutationTarget(
          context,
          createPathTarget(input),
          "any",
        );

      expect(
        result.documents.path.entity.archivedAt !== undefined,
      ).toBe(archived);
    },
  );

  it("rejects stale parent versions before collection retrieval", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateMutationTarget(
        context,
        {
          ...createPathTarget(input),
          expectedVersion:
            input.path.entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadPath).toHaveBeenCalledTimes(1);

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Aggregate parent mutation targets
========================================================= */

describe("Development path aggregate parent mutation targets", () => {
  it("loads an active versioned parent and its steps", async () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
      ]);

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateParentMutationTarget(
        context,
        createParentTarget(input),
      );

    expect(result.documents).toEqual(input);

    expect(
      result.projections.capacity.activeSteps,
    ).toBe(2);

    expect(
      result.projections.capacity.archivedSteps,
    ).toBe(1);
  });

  it("loads an empty parent for step creation", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateParentMutationTarget(
        context,
        createParentTarget(input),
      );

    expect(result.documents.steps).toHaveLength(0);

    expect(
      result.projections.capacity.remainingCapacity,
    ).toBe(MAXIMUM_STEPS);
  });

  it("rejects archived parents before querying steps", async () => {
    const input = createAggregate(
      0,
      0,
      {
        archivedAt: ARCHIVED_AT,
      },
    );

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateParentMutationTarget(
        context,
        createParentTarget(input),
      ),
      "INVALID_TRANSITION",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it("rejects stale parent revisions", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateParentMutationTarget(
        context,
        {
          ...createParentTarget(input),
          expectedPathVersion:
            input.path.entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it("rejects inconsistent parent progress", async () => {
    const input = createAggregate(1);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateParentMutationTarget(
        context,
        createParentTarget(input),
      ),
      "INTEGRITY_ERROR",
    );

    expect(mockLoadSteps).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Aggregate step mutation targets
========================================================= */

describe("Development path aggregate step mutation targets", () => {
  it.each([0, 1, 2])(
    "selects authoritative step at collection index %i",
    async (index) => {
      const input =
        createConsistentAggregate([
          "completed",
          "not-started",
          "in-progress",
        ]);

      const context =
        configureMutationLoader(input);

      const result =
        await loadGrowthPathAggregateStepMutationTarget(
          context,
          createStepTarget(input, index),
        );

      expect(result.step).toBe(
        input.steps[index],
      );

      expect(result.step).toBe(
        result.aggregate.documents.steps[index],
      );

      expect(result.aggregate.documents).toEqual(input);

      expect(mockLoadStep).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing step", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "missing-step",
        },
      ),
      "NOT_FOUND",
    );

    expect(mockLoadStep).not.toHaveBeenCalled();
  });

  it("rejects a target in an empty aggregate", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createParentTarget(input),
          entityId: "step-1",
          expectedVersion: 1,
        },
      ),
      "NOT_FOUND",
    );
  });

  it("rejects a stale step version", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          expectedVersion:
            input.steps[0].entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadSteps).toHaveBeenCalledTimes(1);

    expect(mockLoadStep).not.toHaveBeenCalled();
  });

  it("rejects a stale parent before retrieving steps", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          expectedPathVersion:
            input.path.entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();

    expect(mockLoadStep).not.toHaveBeenCalled();
  });

  it("rejects archived steps by default", async () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        createStepTarget(input),
      ),
      "INVALID_TRANSITION",
    );
  });

  it("loads archived steps for restoration", async () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
      ]);

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateStepMutationTarget(
        context,
        createStepTarget(input),
        "archived",
      );

    expect(result.step).toBe(input.steps[0]);

    expect(
      result.step.entity.archivedAt,
    ).toBe(ARCHIVED_AT);
  });

  it("rejects active steps when archived state is required", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        createStepTarget(input),
        "archived",
      ),
      "INVALID_TRANSITION",
    );
  });

  it.each([
    "not-started",
    "archived-not-started",
  ] as const)(
    "loads step state %s under the unrestricted policy",
    async (state) => {
      const input =
        createConsistentAggregate([state]);

      const context =
        configureMutationLoader(input);

      const result =
        await loadGrowthPathAggregateStepMutationTarget(
          context,
          createStepTarget(input),
          "any",
        );

      expect(result.step).toBe(input.steps[0]);
    },
  );

  it.each([
    "active",
    "archived",
    "any",
  ] as const)(
    "rejects archived parents under step policy %s",
    async (policy) => {
      const input =
        createConsistentAggregate(
          ["archived-completed"],
          {
            archivedAt: ARCHIVED_AT,
          },
        );

      const context =
        configureMutationLoader(input);

      await expectMutationError(
        loadGrowthPathAggregateStepMutationTarget(
          context,
          createStepTarget(input),
          policy,
        ),
        "INVALID_TRANSITION",
      );

      expect(mockLoadSteps).not.toHaveBeenCalled();

      expect(mockLoadStep).not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Authoritative retrieval orchestration
========================================================= */

describe("Development path aggregate mutation retrieval orchestration", () => {
  it.each([
    "path",
    "parent",
    "step",
  ] as const)(
    "performs exactly two logical retrievals for %s targets",
    async (mode) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const context =
        configureMutationLoader(input);

      if (mode === "path") {
        await loadGrowthPathAggregateMutationTarget(
          context,
          createPathTarget(input),
        );
      } else if (mode === "parent") {
        await loadGrowthPathAggregateParentMutationTarget(
          context,
          createParentTarget(input),
        );
      } else {
        await loadGrowthPathAggregateStepMutationTarget(
          context,
          createStepTarget(input),
        );
      }

      expect(mockLoadPath).toHaveBeenCalledTimes(1);

      expect(mockLoadSteps).toHaveBeenCalledTimes(1);

      expect(mockLoadStep).not.toHaveBeenCalled();

      expect(
        mockLoadPath.mock.calls[0][0],
      ).toBe(context);

      expect(
        mockLoadSteps.mock.calls[0][0],
      ).toBe(context);

      expect(mockLoadPath).toHaveBeenCalledWith(
        context,
        PATH_ID,
        {
          purpose: "target",
          archive: "any",
        },
      );

      expect(mockLoadSteps).toHaveBeenCalledWith(
        context,
        PATH_ID,
      );

      expect(
        mockLoadPath.mock.invocationCallOrder[0],
      ).toBeLessThan(
        mockLoadSteps.mock.invocationCallOrder[0],
      );
    },
  );

  it("never falls back to independent step retrieval", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    mockLoadStep.mockResolvedValue(
      createStep(1),
    );

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "step-2",
        },
      ),
      "NOT_FOUND",
    );

    expect(mockLoadStep).not.toHaveBeenCalled();
  });

  it("preserves the authoritative step reference", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const result =
      await loadGrowthPathAggregateStepMutationTarget(
        context,
        createStepTarget(input),
      );

    expect(result.step.reference).toBe(
      input.steps[0].reference,
    );

    expect(
      result.aggregate.documents.path.reference,
    ).toBe(input.path.reference);
  });
});

/* =========================================================
   Baseline error precedence
========================================================= */

describe("Development path aggregate mutation error precedence", () => {
  it("prioritizes parent version conflicts over parent archive restrictions", async () => {
    const input = createAggregate(
      0,
      0,
      {
        archivedAt: ARCHIVED_AT,
      },
    );

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateMutationTarget(
        context,
        {
          ...createPathTarget(input),
          expectedVersion:
            input.path.entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it("prioritizes parent conflicts over aggregate corruption", async () => {
    const input = createAggregate(1);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          expectedPathVersion:
            input.path.entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it("prioritizes aggregate corruption over missing steps", async () => {
    const input = createAggregate(1);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "missing-step",
        },
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes aggregate corruption over step version conflicts", async () => {
    const input = createAggregate(1);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          expectedVersion:
            input.steps[0].entity.version + 1,
        },
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes step version conflicts over step archive restrictions", async () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          expectedVersion:
            input.steps[0].entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );
  });

  it("prioritizes missing step membership over invalid expected versions", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "missing-step",
          expectedVersion: 0,
        },
      ),
      "NOT_FOUND",
    );
  });
});

/* =========================================================
   Exhaustive dual-version and archive combinations
========================================================= */

describe("Development path aggregate dual-version concurrency", () => {
  for (const parentArchived of [false, true]) {
    for (const stepArchived of [false, true]) {
      for (const parentOffset of [-1, 0, 1]) {
        for (const stepOffset of [-1, 0, 1]) {
          it.each([
            "active",
            "archived",
            "any",
          ] as const)(
            `parent archived=${parentArchived}, step archived=${stepArchived}, parent offset=${parentOffset}, step offset=${stepOffset}, policy=%s`,
            async (policy) => {
              const input =
                createConsistentAggregate(
                  [
                    stepArchived
                      ? "archived-not-started"
                      : "not-started",
                  ],
                  {
                    version: 7,

                    ...(parentArchived
                      ? { archivedAt: ARCHIVED_AT }
                      : {}),
                  },
                );

              input.steps[0].entity.version = 3;

              const context =
                configureMutationLoader(input);

              const target = {
                ...createStepTarget(input),

                expectedPathVersion:
                  7 + parentOffset,

                expectedVersion:
                  3 + stepOffset,
              };

              let expectedError: string | undefined;

              if (parentOffset !== 0) {
                expectedError = "VERSION_CONFLICT";
              } else if (parentArchived) {
                expectedError = "INVALID_TRANSITION";
              } else if (stepOffset !== 0) {
                expectedError = "VERSION_CONFLICT";
              } else if (
                policy === "active" &&
                stepArchived
              ) {
                expectedError = "INVALID_TRANSITION";
              } else if (
                policy === "archived" &&
                !stepArchived
              ) {
                expectedError = "INVALID_TRANSITION";
              }

              const operation =
                loadGrowthPathAggregateStepMutationTarget(
                  context,
                  target,
                  policy,
                );

              if (expectedError !== undefined) {
                await expectMutationError(
                  operation,
                  expectedError,
                );
              } else {
                const result = await operation;

                expect(result.step).toBe(
                  input.steps[0],
                );

                expect(
                  result.aggregate.documents.path,
                ).toBe(input.path);
              }

              expect(mockLoadPath).toHaveBeenCalledTimes(1);

              expect(mockLoadSteps).toHaveBeenCalledTimes(
                parentOffset !== 0 || parentArchived
                  ? 0
                  : 1,
              );

              expect(mockLoadStep).not.toHaveBeenCalled();
            },
          );
        }
      }
    }
  }
});

/* =========================================================
   Standalone aggregate archive and version combinations
========================================================= */

describe("Development path standalone aggregate concurrency", () => {
  for (const archived of [false, true]) {
    for (const offset of [-1, 0, 1]) {
      it.each([
        "active",
        "archived",
        "any",
      ] as const)(
        `archived=${archived}, version offset=${offset}, policy=%s`,
        async (policy) => {
          const input = createAggregate(
            0,
            0,
            {
              version: 7,

              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            },
          );

          const context =
            configureMutationLoader(input);

          const operation =
            loadGrowthPathAggregateMutationTarget(
              context,
              {
                ...createPathTarget(input),
                expectedVersion: 7 + offset,
              },
              policy,
            );

          const archiveRejected =
            (policy === "active" && archived) ||
            (policy === "archived" && !archived);

          if (offset !== 0) {
            await expectMutationError(
              operation,
              "VERSION_CONFLICT",
            );
          } else if (archiveRejected) {
            await expectMutationError(
              operation,
              "INVALID_TRANSITION",
            );
          } else {
            const result = await operation;

            expect(result.documents.path).toBe(
              input.path,
            );
          }

          expect(mockLoadPath).toHaveBeenCalledTimes(1);

          expect(mockLoadSteps).toHaveBeenCalledTimes(
            offset !== 0 || archiveRejected
              ? 0
              : 1,
          );

          expect(mockLoadStep).not.toHaveBeenCalled();
        },
      );
    }
  }
});

/* =========================================================
   Invalid expected version boundaries
========================================================= */

const invalidAggregateVersions: unknown[] = [
  undefined,
  null,
  false,
  true,
  "",
  "1",
  "7",
  0,
  -0,
  -1,
  -100,
  0.5,
  1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.MAX_SAFE_INTEGER + 1,
  Number.MAX_VALUE,
  BigInt(1),
  {},
  [],
  [1],
  Symbol("version"),
  new Number(1),
];

describe("Development path aggregate invalid expected versions", () => {
  for (const mode of [
    "path",
    "parent",
    "step",
  ] as const) {
    for (const archived of [false, true]) {
      it.each(
        invalidAggregateVersions.map(
          (value, index) => ({
            index,
            value,
          }),
        ),
      )(
        `${mode} target, archived parent=${archived}, invalid version case $index`,
        async ({ value }) => {
          const input =
            createConsistentAggregate(
              ["not-started"],
              archived
                ? { archivedAt: ARCHIVED_AT }
                : {},
            );

          const context =
            configureMutationLoader(input);

          const version = value as number;

          let operation: Promise<unknown>;

          if (mode === "path") {
            operation =
              loadGrowthPathAggregateMutationTarget(
                context,
                {
                  ...createPathTarget(input),
                  expectedVersion: version,
                },
              );
          } else if (mode === "parent") {
            operation =
              loadGrowthPathAggregateParentMutationTarget(
                context,
                {
                  ...createParentTarget(input),
                  expectedPathVersion: version,
                },
              );
          } else {
            operation =
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  ...createStepTarget(input),
                  expectedPathVersion: version,
                },
              );
          }

          await expectMutationError(
            operation,
            "VALIDATION_FAILED",
          );

          expect(mockLoadPath).toHaveBeenCalledTimes(1);

          expect(mockLoadSteps).not.toHaveBeenCalled();

          expect(mockLoadStep).not.toHaveBeenCalled();
        },
      );
    }
  }

  for (const archived of [false, true]) {
    for (const policy of [
      "active",
      "archived",
      "any",
    ] as const) {
      it.each(
        invalidAggregateVersions.map(
          (value, index) => ({
            index,
            value,
          }),
        ),
      )(
        `step archived=${archived}, policy=${policy}, invalid version case $index`,
        async ({ value }) => {
          const input =
            createConsistentAggregate([
              archived
                ? "archived-not-started"
                : "not-started",
            ]);

          const context =
            configureMutationLoader(input);

          await expectMutationError(
            loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                ...createStepTarget(input),
                expectedVersion: value as number,
              },
              policy,
            ),
            "VALIDATION_FAILED",
          );

          expect(mockLoadPath).toHaveBeenCalledTimes(1);

          expect(mockLoadSteps).toHaveBeenCalledTimes(1);

          expect(mockLoadStep).not.toHaveBeenCalled();
        },
      );
    }
  }
});

/* =========================================================
   Invalid step identifier boundaries
========================================================= */

const invalidAggregateStepIdentifiers: unknown[] = [
  undefined,
  null,
  false,
  true,
  0,
  1,
  {},
  [],
  ["step-1"],
  "",
  " ",
  "\t",
  "\n",
  "/",
  "step/1",
  ".",
  "..",
  "a".repeat(10000),
  Symbol("step"),
];

describe("Development path aggregate step identifier validation", () => {
  it.each(
    invalidAggregateStepIdentifiers.map(
      (value, index) => ({
        index,
        value,
      }),
    ),
  )(
    "rejects malformed step identifier case $index",
    async ({ value }) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const context =
        configureMutationLoader(input);

      await expectMutationError(
        loadGrowthPathAggregateStepMutationTarget(
          context,
          {
            ...createStepTarget(input),
            entityId: value as string,
          },
        ),
        "VALIDATION_FAILED",
      );

      expect(mockLoadPath).toHaveBeenCalledTimes(1);

      expect(mockLoadSteps).toHaveBeenCalledTimes(1);

      expect(mockLoadStep).not.toHaveBeenCalled();
    },
  );

  it("prioritizes malformed identifiers over invalid step versions", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expect(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "",
          expectedVersion: 0,
        },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",

      message:
        "Invalid development path step identifier.",
    });
  });

  it("prioritizes aggregate corruption over malformed identifiers", async () => {
    const input = createAggregate(1);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "",
        },
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes stale parent versions over malformed identifiers", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        {
          ...createStepTarget(input),
          entityId: "",
          expectedPathVersion:
            input.path.entity.version + 1,
        },
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Maximum-version retrieval boundaries

   Retrieval must not reject an otherwise valid entity
   merely because its version cannot advance further.
========================================================= */

describe("Development path aggregate version boundaries", () => {
  const versions = [
    1,
    2,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ];

  it.each(versions)(
    "loads standalone aggregate at version %i",
    async (version) => {
      const input = createAggregate(
        0,
        0,
        { version },
      );

      const context =
        configureMutationLoader(input);

      const result =
        await loadGrowthPathAggregateMutationTarget(
          context,
          createPathTarget(input),
        );

      expect(
        result.documents.path.entity.version,
      ).toBe(version);
    },
  );

  it.each(versions)(
    "loads aggregate parent at version %i",
    async (version) => {
      const input = createAggregate(
        0,
        0,
        { version },
      );

      const context =
        configureMutationLoader(input);

      const result =
        await loadGrowthPathAggregateParentMutationTarget(
          context,
          createParentTarget(input),
        );

      expect(
        result.documents.path.entity.version,
      ).toBe(version);
    },
  );

  for (const parentVersion of versions) {
    it.each(versions)(
      `loads parent version ${parentVersion} with step version %i`,
      async (stepVersion) => {
        const input =
          createConsistentAggregate(
            ["not-started"],
            {
              version: parentVersion,
            },
          );

        input.steps[0].entity.version =
          stepVersion;

        const context =
          configureMutationLoader(input);

        const result =
          await loadGrowthPathAggregateStepMutationTarget(
            context,
            createStepTarget(input),
          );

        expect(
          result.aggregate.documents.path.entity.version,
        ).toBe(parentVersion);

        expect(
          result.step.entity.version,
        ).toBe(stepVersion);

        expect(mockLoadStep).not.toHaveBeenCalled();
      },
    );
  }
});

/* =========================================================
   Extended aggregate mutation test helpers
========================================================= */

type AggregateMutationMode =
  | "path"
  | "parent"
  | "step";

const aggregateMutationModes = [
  "path",
  "parent",
  "step",
] as const;

function loadMutationForMode(
  mode: AggregateMutationMode,
  context: GrowthPersistenceContext,
  input: ProgressAggregate,
): Promise<unknown> {
  if (mode === "path") {
    return loadGrowthPathAggregateMutationTarget(
      context,
      createPathTarget(input),
    );
  }

  if (mode === "parent") {
    return loadGrowthPathAggregateParentMutationTarget(
      context,
      createParentTarget(input),
    );
  }

  return loadGrowthPathAggregateStepMutationTarget(
    context,
    createStepTarget(input),
  );
}

/* =========================================================
   Retrieval failure propagation
========================================================= */

describe("Development path aggregate mutation retrieval failures", () => {
  for (const mode of aggregateMutationModes) {
    it.each([
      "NOT_FOUND",
      "VALIDATION_FAILED",
      "INTEGRITY_ERROR",
    ] as const)(
      `${mode} propagates parent retrieval error %s`,
      async (code) => {
        const input =
          createConsistentAggregate([
            "not-started",
          ]);

        const context =
          configureMutationLoader(input);

        const error = new GrowthDomainError(
          code,
          "Parent retrieval failed.",
        );

        mockLoadPath.mockRejectedValueOnce(error);

        await expect(
          loadMutationForMode(
            mode,
            context,
            input,
          ),
        ).rejects.toBe(error);

        expect(mockLoadPath).toHaveBeenCalledTimes(1);

        expect(mockLoadSteps).not.toHaveBeenCalled();

        expect(mockLoadStep).not.toHaveBeenCalled();
      },
    );

    it.each([
      "VALIDATION_FAILED",
      "INTEGRITY_ERROR",
    ] as const)(
      `${mode} propagates collection retrieval error %s`,
      async (code) => {
        const input =
          createConsistentAggregate([
            "not-started",
          ]);

        const context =
          configureMutationLoader(input);

        const error = new GrowthDomainError(
          code,
          "Collection retrieval failed.",
        );

        mockLoadSteps.mockRejectedValueOnce(error);

        await expect(
          loadMutationForMode(
            mode,
            context,
            input,
          ),
        ).rejects.toBe(error);

        expect(mockLoadPath).toHaveBeenCalledTimes(1);

        expect(mockLoadSteps).toHaveBeenCalledTimes(1);

        expect(mockLoadStep).not.toHaveBeenCalled();
      },
    );

    it(`${mode} propagates unexpected parent failures`, async () => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const context =
        configureMutationLoader(input);

      const error = new Error(
        "Unexpected parent failure.",
      );

      mockLoadPath.mockRejectedValueOnce(error);

      await expect(
        loadMutationForMode(
          mode,
          context,
          input,
        ),
      ).rejects.toBe(error);

      expect(mockLoadSteps).not.toHaveBeenCalled();
    });

    it(`${mode} propagates unexpected collection failures without retrying`, async () => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const context =
        configureMutationLoader(input);

      const error = new Error(
        "Transaction aborted.",
      );

      mockLoadSteps.mockRejectedValueOnce(error);

      await expect(
        loadMutationForMode(
          mode,
          context,
          input,
        ),
      ).rejects.toBe(error);

      expect(mockLoadPath).toHaveBeenCalledTimes(1);

      expect(mockLoadSteps).toHaveBeenCalledTimes(1);

      expect(mockLoadStep).not.toHaveBeenCalled();
    });
  }
});

/* =========================================================
   Corruption outside the selected mutation target
========================================================= */

const aggregateCorruptions: {
  readonly name: string;
  readonly apply: (
    input: ProgressAggregate,
  ) => void;
}[] = [
  {
    name: "foreign sibling ownership",

    apply(input) {
      input.steps[1] = createStep(1, {
        userId: "foreign-user",
      });
    },
  },

  {
    name: "foreign sibling membership",

    apply(input) {
      input.steps[1] = createStep(1, {
        pathId: "foreign-path",
      });
    },
  },

  {
    name: "duplicate sibling identity",

    apply(input) {
      input.steps[2] = input.steps[1];
    },
  },

  {
    name: "duplicate active sibling ordering",

    apply(input) {
      input.steps[2].entity.order =
        input.steps[1].entity.order;
    },
  },

  {
    name: "missing sibling dependency",

    apply(input) {
      input.steps[1].entity.dependencyIds = [
        "missing-step",
      ];
    },
  },

  {
    name: "disconnected sibling dependency cycle",

    apply(input) {
      input.steps[1].entity.dependencyIds = [
        "step-3",
      ];

      input.steps[2].entity.dependencyIds = [
        "step-2",
      ];
    },
  },

  {
    name: "malformed archived sibling",

    apply(input) {
      input.steps[3].entity.status =
        "completed";
    },
  },

  {
    name: "missing archived sibling dependency",

    apply(input) {
      input.steps[3].entity.dependencyIds = [
        "missing-step",
      ];
    },
  },

  {
    name: "cycle involving archived siblings",

    apply(input) {
      input.steps[1].entity.dependencyIds = [
        "step-4",
      ];

      input.steps[3].entity.dependencyIds = [
        "step-2",
      ];
    },
  },

  {
    name: "inconsistent stored total progress",

    apply(input) {
      input.path.entity.totalSteps = 2;
    },
  },

  {
    name: "inconsistent stored completed progress",

    apply(input) {
      input.path.entity.completedSteps = 1;

      input.path.entity.progressBasisPoints =
        3333;
    },
  },

  {
    name: "sparse step collection",

    apply(input) {
      Reflect.deleteProperty(
        input.steps,
        "2",
      );
    },
  },
];

describe("Development path aggregate mutation corruption boundaries", () => {
  for (const mode of aggregateMutationModes) {
    it.each(aggregateCorruptions)(
      `${mode} rejects $name`,
      async ({ apply }) => {
        const input =
          createConsistentAggregate([
            "not-started",
            "not-started",
            "not-started",
            "archived-not-started",
          ]);

        apply(input);

        const context =
          configureMutationLoader(input);

        await expectMutationError(
          loadMutationForMode(
            mode,
            context,
            input,
          ),
          "INTEGRITY_ERROR",
        );

        expect(mockLoadPath).toHaveBeenCalledTimes(1);

        expect(mockLoadSteps).toHaveBeenCalledTimes(1);

        expect(mockLoadStep).not.toHaveBeenCalled();
      },
    );
  }

  it.each(aggregateCorruptions)(
    "prioritizes $name over a stale selected step",
    async ({ apply }) => {
      const input =
        createConsistentAggregate([
          "not-started",
          "not-started",
          "not-started",
          "archived-not-started",
        ]);

      apply(input);

      const context =
        configureMutationLoader(input);

      await expectMutationError(
        loadGrowthPathAggregateStepMutationTarget(
          context,
          {
            ...createStepTarget(input),

            expectedVersion:
              input.steps[0].entity.version + 1,
          },
        ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each(aggregateCorruptions)(
    "prioritizes stale parent versions over $name",
    async ({ apply }) => {
      const input =
        createConsistentAggregate([
          "not-started",
          "not-started",
          "not-started",
          "archived-not-started",
        ]);

      apply(input);

      const context =
        configureMutationLoader(input);

      await expectMutationError(
        loadGrowthPathAggregateStepMutationTarget(
          context,
          {
            ...createStepTarget(input),

            expectedPathVersion:
              input.path.entity.version + 1,
          },
        ),
        "VERSION_CONFLICT",
      );

      expect(mockLoadSteps).not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Asynchronous request isolation
========================================================= */

describe("Development path aggregate mutation request isolation", () => {
  it("captures standalone target fields before asynchronous retrieval", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    const target = createPathTarget(input);

    let finishParent!: (
      value: typeof input.path,
    ) => void;

    mockLoadPath.mockReturnValueOnce(
      new Promise<typeof input.path>(
        (resolve) => {
          finishParent = resolve;
        },
      ),
    );

    const operation =
      loadGrowthPathAggregateMutationTarget(
        context,
        target,
      );

    target.entityId = "foreign-path";
    target.expectedVersion = 0;

    finishParent(input.path);

    const result = await operation;

    expect(result.documents.path).toBe(
      input.path,
    );

    expect(mockLoadSteps).toHaveBeenCalledWith(
      context,
      PATH_ID,
    );
  });

  it("captures parent target fields before asynchronous retrieval", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    const target = createParentTarget(input);

    let finishParent!: (
      value: typeof input.path,
    ) => void;

    mockLoadPath.mockReturnValueOnce(
      new Promise<typeof input.path>(
        (resolve) => {
          finishParent = resolve;
        },
      ),
    );

    const operation =
      loadGrowthPathAggregateParentMutationTarget(
        context,
        target,
      );

    target.pathId = "foreign-path";
    target.expectedPathVersion = 0;

    finishParent(input.path);

    const result = await operation;

    expect(result.documents.path).toBe(
      input.path,
    );

    expect(mockLoadSteps).toHaveBeenCalledWith(
      context,
      PATH_ID,
    );
  });

  it("captures all step target fields before asynchronous parent retrieval", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = createStepTarget(input);

    let finishParent!: (
      value: typeof input.path,
    ) => void;

    mockLoadPath.mockReturnValueOnce(
      new Promise<typeof input.path>(
        (resolve) => {
          finishParent = resolve;
        },
      ),
    );

    const operation =
      loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      );

    target.pathId = "foreign-path";
    target.expectedPathVersion = 0;
    target.entityId = "step-2";
    target.expectedVersion = 0;

    finishParent(input.path);

    const result = await operation;

    expect(result.step).toBe(input.steps[0]);

    expect(mockLoadSteps).toHaveBeenCalledWith(
      context,
      PATH_ID,
    );
  });

  it("preserves captured step fields during asynchronous collection retrieval", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = createStepTarget(input);

    let finishSteps!: (
      value: typeof input.steps,
    ) => void;

    let collectionStarted!: () => void;

    const started = new Promise<void>(
      (resolve) => {
        collectionStarted = resolve;
      },
    );

    mockLoadSteps.mockImplementationOnce(
      () => {
        collectionStarted();

        return new Promise<typeof input.steps>(
          (resolve) => {
            finishSteps = resolve;
          },
        );
      },
    );

    const operation =
      loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      );

    await started;

    target.entityId = "step-2";
    target.expectedVersion = 0;
    target.pathId = "foreign-path";
    target.expectedPathVersion = 0;

    finishSteps(input.steps);

    const result = await operation;

    expect(result.step).toBe(input.steps[0]);
  });

  it("accepts frozen standalone mutation targets", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    const target = Object.freeze(
      createPathTarget(input),
    );

    await expect(
      loadGrowthPathAggregateMutationTarget(
        context,
        target,
      ),
    ).resolves.toBeDefined();
  });

  it("accepts frozen parent mutation targets", async () => {
    const input = createAggregate();

    const context =
      configureMutationLoader(input);

    const target = Object.freeze(
      createParentTarget(input),
    );

    await expect(
      loadGrowthPathAggregateParentMutationTarget(
        context,
        target,
      ),
    ).resolves.toBeDefined();
  });

  it("accepts frozen step mutation targets", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = Object.freeze(
      createStepTarget(input),
    );

    await expect(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      ),
    ).resolves.toBeDefined();
  });
});

/* =========================================================
   Retrieval isolation and fresh authoritative state
========================================================= */

describe("Development path aggregate mutation snapshot isolation", () => {
  it("revalidates parent versions on subsequent retrieval", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = createStepTarget(input);

    await loadGrowthPathAggregateStepMutationTarget(
      context,
      target,
    );

    const updated =
      createConsistentAggregate(
        ["completed"],
        {
          version:
            input.path.entity.version + 1,
        },
      );

    mockLoadPath.mockResolvedValue(
      updated.path,
    );

    mockLoadSteps.mockResolvedValue(
      updated.steps,
    );

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      ),
      "VERSION_CONFLICT",
    );

    expect(mockLoadPath).toHaveBeenCalledTimes(2);

    expect(mockLoadSteps).toHaveBeenCalledTimes(1);
  });

  it("returns newly retrieved documents and projections", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const first =
      await loadGrowthPathAggregateStepMutationTarget(
        context,
        createStepTarget(input),
      );

    const updated =
      createConsistentAggregate(
        ["completed"],
        {
          version:
            input.path.entity.version + 1,
        },
      );

    updated.steps[0].entity.version =
      input.steps[0].entity.version + 1;

    mockLoadPath.mockResolvedValue(
      updated.path,
    );

    mockLoadSteps.mockResolvedValue(
      updated.steps,
    );

    const second =
      await loadGrowthPathAggregateStepMutationTarget(
        context,
        createStepTarget(updated),
      );

    expect(first.step).toBe(input.steps[0]);

    expect(second.step).toBe(updated.steps[0]);

    expect(first.step).not.toBe(second.step);

    expect(
      first.aggregate.projections.progress.completedSteps,
    ).toBe(0);

    expect(
      second.aggregate.projections.progress.completedSteps,
    ).toBe(1);

    expect(
      second.aggregate.projections.progress.progressBasisPoints,
    ).toBe(10000);

    expect(mockLoadPath).toHaveBeenCalledTimes(2);

    expect(mockLoadSteps).toHaveBeenCalledTimes(2);
  });

  it("does not reuse a previously valid aggregate after corruption", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = createStepTarget(input);

    await loadGrowthPathAggregateStepMutationTarget(
      context,
      target,
    );

    const corrupted =
      createConsistentAggregate([
        "not-started",
      ]);

    corrupted.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    mockLoadSteps.mockResolvedValue(
      corrupted.steps,
    );

    await expectMutationError(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("does not retain failures across subsequent retrievals", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = createStepTarget(input);

    mockLoadSteps.mockRejectedValueOnce(
      new Error("Temporary retrieval failure."),
    );

    await expect(
      loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      ),
    ).rejects.toThrow(
      "Temporary retrieval failure.",
    );

    const result =
      await loadGrowthPathAggregateStepMutationTarget(
        context,
        target,
      );

    expect(result.step).toBe(input.steps[0]);

    expect(mockLoadPath).toHaveBeenCalledTimes(2);

    expect(mockLoadSteps).toHaveBeenCalledTimes(2);
  });

  it("keeps overlapping retrievals isolated by transaction context", async () => {
    const firstInput =
      createConsistentAggregate([
        "not-started",
      ]);

    const secondInput =
      createConsistentAggregate([
        "completed",
      ]);

    const firstContext =
      configureMutationLoader(firstInput);

    const secondContext =
      createLoaderContext();

    mockLoadPath.mockImplementation(
      async (context) => {
        if (context === firstContext) {
          return firstInput.path;
        }

        if (context === secondContext) {
          return secondInput.path;
        }

        throw new Error("Unexpected context.");
      },
    );

    mockLoadSteps.mockImplementation(
      async (context) => {
        if (context === firstContext) {
          return firstInput.steps;
        }

        if (context === secondContext) {
          return secondInput.steps;
        }

        throw new Error("Unexpected context.");
      },
    );

    const [first, second] = await Promise.all([
      loadGrowthPathAggregateStepMutationTarget(
        firstContext,
        createStepTarget(firstInput),
      ),

      loadGrowthPathAggregateStepMutationTarget(
        secondContext,
        createStepTarget(secondInput),
      ),
    ]);

    expect(first.step).toBe(firstInput.steps[0]);

    expect(second.step).toBe(secondInput.steps[0]);

    expect(
      first.aggregate.projections.progress.completedSteps,
    ).toBe(0);

    expect(
      second.aggregate.projections.progress.completedSteps,
    ).toBe(1);

    expect(mockLoadStep).not.toHaveBeenCalled();
  });

  it("does not mutate retrieved documents or request fields", async () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    const context =
      configureMutationLoader(input);

    const target = createStepTarget(input);

    const beforeInput = structuredClone(input);

    const beforeTarget = structuredClone(target);

    await loadGrowthPathAggregateStepMutationTarget(
      context,
      target,
    );

    expect(input).toEqual(beforeInput);

    expect(target).toEqual(beforeTarget);
  });
});

/* =========================================================
   Transaction ownership boundaries
========================================================= */

describe("Development path aggregate mutation transaction ownership", () => {
  it.each(aggregateMutationModes)(
    "%s does not directly create transactions or write documents",
    async (mode) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const context =
        configureMutationLoader(input);

      const runTransaction = vi.fn();

      const set = vi.fn();
      const update = vi.fn();
      const create = vi.fn();
      const remove = vi.fn();
      const get = vi.fn();

      Object.assign(context.database, {
        runTransaction,
      });

      Object.assign(context.transaction, {
        set,
        update,
        create,
        delete: remove,
        get,
      });

      await loadMutationForMode(
        mode,
        context,
        input,
      );

      expect(runTransaction).not.toHaveBeenCalled();

      expect(set).not.toHaveBeenCalled();

      expect(update).not.toHaveBeenCalled();

      expect(create).not.toHaveBeenCalled();

      expect(remove).not.toHaveBeenCalled();

      expect(get).not.toHaveBeenCalled();
    },
  );

  it.each(aggregateMutationModes)(
    "%s preserves the supplied transaction context",
    async (mode) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const context =
        configureMutationLoader(input);

      Object.freeze(context.database);
      Object.freeze(context.transaction);
      Object.freeze(context);

      await expect(
        loadMutationForMode(
          mode,
          context,
          input,
        ),
      ).resolves.toBeDefined();

      expect(
        mockLoadPath.mock.calls[0][0],
      ).toBe(context);

      expect(
        mockLoadSteps.mock.calls[0][0],
      ).toBe(context);
    },
  );
});
