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
  loadGrowthPathSteps,
} from "./pathPersistence";

import {
  loadGrowthPathAggregate,
} from "./pathAggregateLoader";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

vi.mock("./pathPersistence", () => ({
  loadGrowthPath: vi.fn(),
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
   Successful aggregate retrieval
========================================================= */

describe("Development path transactional aggregate loading", () => {
  it("loads an empty aggregate", async () => {
    const input = createAggregate();

    const context =
      configureLoader(input);

    const result =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(result.documents).toEqual(input);

    expect(result.projections).toEqual({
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
  });

  it("loads active and archived steps together", async () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
        "in-progress",
      ]);

    input.steps[1].entity.dependencyIds = [
      "step-3",
    ];

    const context =
      configureLoader(input);

    const result =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(
      result.documents.steps,
    ).toHaveLength(4);

    expect(result.projections.capacity).toEqual({
      activeSteps: 3,
      archivedSteps: 1,
      maximumSteps: MAXIMUM_STEPS,
      remainingCapacity: MAXIMUM_STEPS - 3,
    });

    expect(
      result.projections.ordering,
    ).toEqual([
      { stepId: "step-1", order: 0 },
      { stepId: "step-2", order: 1 },
      { stepId: "step-4", order: 3 },
    ]);

    expect(
      result.projections.dependencies.get("step-2"),
    ).toEqual(["step-3"]);

    expect(result.projections.progress).toEqual({
      totalSteps: 3,
      completedSteps: 1,
      progressBasisPoints: 3333,
    });
  });

  it("loads archived parents", async () => {
    const input =
      createConsistentAggregate(
        ["completed"],
        {
          archivedAt: ARCHIVED_AT,
        },
      );

    const context =
      configureLoader(input);

    const result =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(
      result.documents.path.entity.archivedAt,
    ).toBe(ARCHIVED_AT);

    expect(
      result.projections.progress.progressBasisPoints,
    ).toBe(10000);
  });

  it("loads completed parents", async () => {
    const input =
      createConsistentAggregate(
        ["completed"],
        {
          status: "completed",
          completedAt: COMPLETED_AT,
        },
      );

    const context =
      configureLoader(input);

    const result =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(
      result.documents.path.entity.status,
    ).toBe("completed");

    expect(
      result.projections.progress.progressBasisPoints,
    ).toBe(10000);
  });

  it("preserves historical steps without consuming active capacity", async () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
        "archived-not-started",
        "archived-in-progress",
      ]);

    const context =
      configureLoader(input);

    const result =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(
      result.documents.steps,
    ).toHaveLength(3);

    expect(
      result.projections.capacity.activeSteps,
    ).toBe(0);

    expect(
      result.projections.capacity.archivedSteps,
    ).toBe(3);

    expect(
      result.projections.dependencies.size,
    ).toBe(3);

    expect(
      result.projections.ordering,
    ).toEqual([]);
  });

  it("preserves canonical document references", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "archived-completed",
      ]);

    const context =
      configureLoader(input);

    const result =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(
      result.documents.path.reference,
    ).toBe(input.path.reference);

    for (
      let index = 0;
      index < input.steps.length;
      index += 1
    ) {
      expect(
        result.documents.steps[index].reference,
      ).toBe(
        input.steps[index].reference,
      );
    }
  });
});

/* =========================================================
   Transaction context and retrieval sequencing
========================================================= */

describe("Development path aggregate retrieval orchestration", () => {
  it("performs exactly one parent retrieval and one collection retrieval", async () => {
    const context =
      configureLoader(createAggregate());

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(mockLoadPath).toHaveBeenCalledTimes(1);

    expect(mockLoadSteps).toHaveBeenCalledTimes(1);
  });

  it("requests a parent target with unrestricted archive state", async () => {
    const context =
      configureLoader(createAggregate());

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(mockLoadPath).toHaveBeenCalledWith(
      context,
      PATH_ID,
      {
        purpose: "target",
        archive: "any",
      },
    );
  });

  it("queries steps using the requested parent identifier", async () => {
    const context =
      configureLoader(createAggregate());

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(mockLoadSteps).toHaveBeenCalledWith(
      context,
      PATH_ID,
    );
  });

  it("passes the exact transaction context to both retrieval functions", async () => {
    const context =
      configureLoader(createAggregate());

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(
      mockLoadPath.mock.calls[0][0],
    ).toBe(context);

    expect(
      mockLoadSteps.mock.calls[0][0],
    ).toBe(context);

    expect(
      mockLoadPath.mock.calls[0][0].transaction,
    ).toBe(context.transaction);

    expect(
      mockLoadSteps.mock.calls[0][0].transaction,
    ).toBe(context.transaction);
  });

  it("retrieves the parent before querying its steps", async () => {
    const context =
      configureLoader(createAggregate());

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(
      mockLoadPath.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockLoadSteps.mock.invocationCallOrder[0],
    );
  });

  it("waits for parent retrieval to finish before querying steps", async () => {
    const input = createAggregate();

    const context =
      configureLoader(input);

    let finishParent!: (
      value: typeof input.path,
    ) => void;

    const pendingParent =
      new Promise<typeof input.path>(
        (resolve) => {
          finishParent = resolve;
        },
      );

    mockLoadPath.mockReturnValueOnce(
      pendingParent,
    );

    const pendingAggregate =
      loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(mockLoadPath).toHaveBeenCalledTimes(1);

    expect(mockLoadSteps).not.toHaveBeenCalled();

    finishParent(input.path);

    await pendingAggregate;

    expect(mockLoadSteps).toHaveBeenCalledTimes(1);
  });

  it("waits for the complete step collection before returning", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureLoader(input);

    let finishSteps!: (
      value: typeof input.steps,
    ) => void;

    let collectionStarted!: () => void;

    const started = new Promise<void>(
      (resolve) => {
        collectionStarted = resolve;
      },
    );

    const pendingSteps =
      new Promise<typeof input.steps>(
        (resolve) => {
          finishSteps = resolve;
        },
      );

    mockLoadSteps.mockImplementationOnce(
      () => {
        collectionStarted();

        return pendingSteps;
      },
    );

    let settled = false;

    const pendingAggregate =
      loadGrowthPathAggregate(
        context,
        PATH_ID,
      ).then((result) => {
        settled = true;

        return result;
      });

    await started;

    expect(settled).toBe(false);

    finishSteps(input.steps);

    const result = await pendingAggregate;

    expect(settled).toBe(true);

    expect(
      result.documents.steps,
    ).toHaveLength(1);
  });

  it("does not create transactions or issue writes directly", async () => {
    const context =
      configureLoader(createAggregate());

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

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(runTransaction).not.toHaveBeenCalled();

    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();

    expect(get).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Retrieval error propagation
========================================================= */

describe("Development path aggregate retrieval failures", () => {
  it.each([
    "NOT_FOUND",
    "VALIDATION_FAILED",
    "INTEGRITY_ERROR",
  ] as const)(
    "propagates parent retrieval error %s without querying steps",
    async (code) => {
      const context =
        configureLoader(createAggregate());

      const error = new GrowthDomainError(
        code,
        "Parent retrieval failed.",
      );

      mockLoadPath.mockRejectedValueOnce(error);

      await expect(
        loadGrowthPathAggregate(
          context,
          PATH_ID,
        ),
      ).rejects.toBe(error);

      expect(mockLoadSteps).not.toHaveBeenCalled();
    },
  );

  it("propagates unexpected parent retrieval failures unchanged", async () => {
    const context =
      configureLoader(createAggregate());

    const error = new Error(
      "Unexpected parent retrieval failure.",
    );

    mockLoadPath.mockRejectedValueOnce(error);

    await expect(
      loadGrowthPathAggregate(
        context,
        PATH_ID,
      ),
    ).rejects.toBe(error);

    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it.each([
    "VALIDATION_FAILED",
    "INTEGRITY_ERROR",
  ] as const)(
    "propagates collection retrieval error %s",
    async (code) => {
      const context =
        configureLoader(createAggregate());

      const error = new GrowthDomainError(
        code,
        "Collection retrieval failed.",
      );

      mockLoadSteps.mockRejectedValueOnce(error);

      await expect(
        loadGrowthPathAggregate(
          context,
          PATH_ID,
        ),
      ).rejects.toBe(error);

      expect(mockLoadPath).toHaveBeenCalledTimes(1);

      expect(mockLoadSteps).toHaveBeenCalledTimes(1);
    },
  );

  it("propagates unexpected collection retrieval failures unchanged", async () => {
    const context =
      configureLoader(createAggregate());

    const error = new Error(
      "Unexpected collection retrieval failure.",
    );

    mockLoadSteps.mockRejectedValueOnce(error);

    await expect(
      loadGrowthPathAggregate(
        context,
        PATH_ID,
      ),
    ).rejects.toBe(error);
  });

  it("does not independently retry failed retrieval", async () => {
    const context =
      configureLoader(createAggregate());

    mockLoadSteps.mockRejectedValueOnce(
      new Error("Transaction aborted."),
    );

    await expect(
      loadGrowthPathAggregate(
        context,
        PATH_ID,
      ),
    ).rejects.toThrow("Transaction aborted.");

    expect(mockLoadPath).toHaveBeenCalledTimes(1);

    expect(mockLoadSteps).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Aggregate integrity integration
========================================================= */

describe("Development path loaded aggregate integrity", () => {
  it("rejects an unexpected parent identifier", async () => {
    const input = createAggregate();

    input.path = createPath({
      id: "foreign-path",
    });

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected parent owner", async () => {
    const input = createAggregate();

    input.path = createPath({
      userId: "foreign-user",
    });

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects foreign step membership", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0] = createStep(0, {
      pathId: "foreign-path",
    });

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects foreign step ownership", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0] = createStep(0, {
      userId: "foreign-user",
    });

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects duplicate step identifiers", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[1] = input.steps[0];

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects active capacity overflow", async () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects duplicate active ordering positions", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "not-started",
      ]);

    input.steps[1].entity.order = 0;

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects missing dependency references", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    input.steps[0].entity.dependencyIds = [
      "missing-step",
    ];

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects dependency cycles through archived history", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "archived-completed",
      ]);

    input.steps[0].entity.dependencyIds = [
      "step-2",
    ];

    input.steps[1].entity.dependencyIds = [
      "step-1",
    ];

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects inconsistent stored total step counts", async () => {
    await expectLoaderError(
      configureLoader(createAggregate(1)),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects inconsistent stored completed step counts", async () => {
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

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects malformed archived documents", async () => {
    const input =
      createConsistentAggregate([
        "archived-not-started",
      ]);

    input.steps[0].entity.status =
      "completed";

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Loaded aggregate isolation
========================================================= */

describe("Development path aggregate loader isolation", () => {
  it("does not modify retrieved documents", async () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
        "archived-completed",
      ]);

    const before = structuredClone(input);

    const context =
      configureLoader(input);

    await loadGrowthPathAggregate(
      context,
      PATH_ID,
    );

    expect(input).toEqual(before);
  });

  it("does not repair invalid retrieved documents", async () => {
    const input = createAggregate(1);

    const before = structuredClone(input);

    await expectLoaderError(
      configureLoader(input),
      "INTEGRITY_ERROR",
    );

    expect(input).toEqual(before);
  });

  it("returns independent projections across repeated retrievals", async () => {
    const context =
      configureLoader(
        createConsistentAggregate([
          "completed",
          "not-started",
        ]),
      );

    const first =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    const second =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.documents).not.toBe(
      second.documents,
    );

    expect(first.projections).not.toBe(
      second.projections,
    );

    expect(first.projections.dependencies).not.toBe(
      second.projections.dependencies,
    );
  });

  it("does not reuse projections after retrieved state changes", async () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const context =
      configureLoader(input);

    const first =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    const updated =
      createConsistentAggregate([
        "completed",
      ]);

    mockLoadPath.mockResolvedValue(
      updated.path,
    );

    mockLoadSteps.mockResolvedValue(
      updated.steps,
    );

    const second =
      await loadGrowthPathAggregate(
        context,
        PATH_ID,
      );

    expect(
      first.projections.progress.completedSteps,
    ).toBe(0);

    expect(
      second.projections.progress.completedSteps,
    ).toBe(1);

    expect(
      second.projections.progress.progressBasisPoints,
    ).toBe(10000);
  });

  it("preserves the supplied context without modification", async () => {
    const context =
      configureLoader(createAggregate());

    Object.freeze(context.database);
    Object.freeze(context.transaction);
    Object.freeze(context);

    await expect(
      loadGrowthPathAggregate(
        context,
        PATH_ID,
      ),
    ).resolves.toBeDefined();
  });
});
