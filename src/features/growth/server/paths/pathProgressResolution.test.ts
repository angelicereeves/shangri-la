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
  resolveGrowthPathStepCreationProgress,
  resolveGrowthPathStepMutationProgress,
} from "./pathProgressResolution";

/* =========================================================
   Candidate resolution helpers
========================================================= */

const NEW_STEP_ID = "new-step";

function createCandidate(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return createStep(0, {
    id: NEW_STEP_ID,
    ...overrides,
  }).entity;
}

function resolveCreation(
  input: ProgressAggregate,
  candidate: GrowthPathStep = createCandidate(),
  stepId: string = NEW_STEP_ID,
) {
  return resolveGrowthPathStepCreationProgress(
    input,
    EXPECTATION,
    stepId,
    candidate,
  );
}

function resolveMutation(
  input: ProgressAggregate,
  candidate: GrowthPathStep,
  stepId: string = candidate.id,
) {
  return resolveGrowthPathStepMutationProgress(
    input,
    EXPECTATION,
    stepId,
    candidate,
  );
}

function expectedProgress(
  totalSteps: number,
  completedSteps: number,
) {
  return {
    totalSteps,
    completedSteps,

    progressBasisPoints:
      totalSteps === 0
        ? 0
        : Math.floor(
            (completedSteps * 10000) /
              totalSteps,
          ),
  };
}

function expectResolution(
  resolution: ReturnType<typeof resolveMutation>,
  previousTotal: number,
  previousCompleted: number,
  resultingTotal: number,
  resultingCompleted: number,
): void {
  expect(resolution).toEqual({
    previous: expectedProgress(
      previousTotal,
      previousCompleted,
    ),

    resulting: expectedProgress(
      resultingTotal,
      resultingCompleted,
    ),

    changed:
      previousTotal !== resultingTotal ||
      previousCompleted !== resultingCompleted,
  });
}

/* =========================================================
   Step creation progress
========================================================= */

describe("Development path step creation progress", () => {
  it("creates the first step in an empty path", () => {
    const input =
      createConsistentAggregate([]);

    expectResolution(
      resolveCreation(input),
      0, 0,
      1, 0,
    );
  });

  it("adds an incomplete step to incomplete progress", () => {
    const input =
      createConsistentAggregate([
        "not-started",
        "in-progress",
      ]);

    expectResolution(
      resolveCreation(input),
      2, 0,
      3, 0,
    );
  });

  it("recalculates partial progress after creation", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "not-started",
      ]);

    expectResolution(
      resolveCreation(input),
      2, 1,
      3, 1,
    );
  });

  it("reduces complete progress without changing parent lifecycle", () => {
    const input =
      createConsistentAggregate([
        "completed",
        "completed",
      ]);

    expectResolution(
      resolveCreation(input),
      2, 2,
      3, 2,
    );

    expect(input.path.entity.status).toBe(
      "active",
    );
  });

  it("excludes archived history during creation", () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
        "archived-not-started",
      ]);

    expectResolution(
      resolveCreation(input),
      0, 0,
      1, 0,
    );
  });

  it("allows creation at the final available capacity", () => {
    const input =
      createConsistentAggregate(
        Array.from(
          { length: MAXIMUM_STEPS - 1 },
          () => "not-started" as const,
        ),
      );

    expectResolution(
      resolveCreation(input),
      MAXIMUM_STEPS - 1, 0,
      MAXIMUM_STEPS, 0,
    );
  });

  it("rejects creation at maximum capacity", () => {
    const input =
      createConsistentAggregate(
        Array.from(
          { length: MAXIMUM_STEPS },
          () => "not-started" as const,
        ),
      );

    expectError(
      () => resolveCreation(input),
      "LIMIT_EXCEEDED",
    );
  });

  it("rejects an identifier already used by an active step", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const candidate =
      input.steps[0].entity;

    expectError(
      () => resolveCreation(
        input,
        candidate,
        candidate.id,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an identifier already used by an archived step", () => {
    const input =
      createConsistentAggregate([
        "archived-not-started",
      ]);

    const candidate = createCandidate({
      id: input.steps[0].entity.id,
    });

    expectError(
      () => resolveCreation(
        input,
        candidate,
        candidate.id,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    "in-progress",
    "completed",
  ] as const)(
    "rejects creation with initial status %s",
    (status) => {
      const input =
        createConsistentAggregate([]);

      const candidate = createCandidate({
        status,

        ...(status === "completed"
          ? { completedAt: COMPLETED_AT }
          : {}),
      });

      expectError(
        () => resolveCreation(input, candidate),
        "INVALID_TRANSITION",
      );
    },
  );

  it("rejects initially archived creation", () => {
    const input =
      createConsistentAggregate([]);

    expectError(
      () => resolveCreation(
        input,
        createCandidate({
          archivedAt: ARCHIVED_AT,
        }),
      ),
      "INVALID_TRANSITION",
    );
  });
});

/* =========================================================
   Step lifecycle contribution changes
========================================================= */

describe("Development path step lifecycle progress", () => {
  const cases: ReadonlyArray<{
    previous: GrowthPathStep["status"];
    resulting: GrowthPathStep["status"];
    previousCompleted: number;
    resultingCompleted: number;
  }> = [
    {
      previous: "not-started",
      resulting: "not-started",
      previousCompleted: 0,
      resultingCompleted: 0,
    },
    {
      previous: "not-started",
      resulting: "in-progress",
      previousCompleted: 0,
      resultingCompleted: 0,
    },
    {
      previous: "not-started",
      resulting: "completed",
      previousCompleted: 0,
      resultingCompleted: 1,
    },
    {
      previous: "in-progress",
      resulting: "not-started",
      previousCompleted: 0,
      resultingCompleted: 0,
    },
    {
      previous: "in-progress",
      resulting: "in-progress",
      previousCompleted: 0,
      resultingCompleted: 0,
    },
    {
      previous: "in-progress",
      resulting: "completed",
      previousCompleted: 0,
      resultingCompleted: 1,
    },
    {
      previous: "completed",
      resulting: "not-started",
      previousCompleted: 1,
      resultingCompleted: 0,
    },
    {
      previous: "completed",
      resulting: "in-progress",
      previousCompleted: 1,
      resultingCompleted: 0,
    },
    {
      previous: "completed",
      resulting: "completed",
      previousCompleted: 1,
      resultingCompleted: 1,
    },
  ];

  it.each(cases)(
    "resolves $previous to $resulting",
    ({
      previous,
      resulting,
      previousCompleted,
      resultingCompleted,
    }) => {
      const input =
        createConsistentAggregate([
          previous,
          "completed",
          "not-started",
        ]);

      const candidate = createStep(0, {
        status: resulting,

        ...(resulting === "completed"
          ? { completedAt: COMPLETED_AT }
          : {}),
      }).entity;

      expectResolution(
        resolveMutation(input, candidate),
        3, previousCompleted + 1,
        3, resultingCompleted + 1,
      );
    },
  );
});

/* =========================================================
   Step archive and restoration progress
========================================================= */

describe("Development path archival progress resolution", () => {
  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "archives a %s step",
    (status) => {
      const input =
        createConsistentAggregate([
          status,
          "completed",
          "not-started",
        ]);

      const candidate = {
        ...input.steps[0].entity,
        archivedAt: ARCHIVED_AT,
      };

      expectResolution(
        resolveMutation(input, candidate),
        3, status === "completed" ? 2 : 1,
        2, 1,
      );
    },
  );

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "restores a %s step",
    (status) => {
      const input =
        createConsistentAggregate([
          `archived-${status}` as ProgressStepState,
          "completed",
          "not-started",
        ]);

      const candidate = {
        ...input.steps[0].entity,
      };

      delete candidate.archivedAt;

      expectResolution(
        resolveMutation(input, candidate),
        2, 1,
        3, status === "completed" ? 2 : 1,
      );
    },
  );

  it("archives the final incomplete step", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    expectResolution(
      resolveMutation(input, {
        ...input.steps[0].entity,
        archivedAt: ARCHIVED_AT,
      }),
      1, 0,
      0, 0,
    );
  });

  it("archives the final completed step", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    expectResolution(
      resolveMutation(input, {
        ...input.steps[0].entity,
        archivedAt: ARCHIVED_AT,
      }),
      1, 1,
      0, 0,
    );
  });

  it("restores a completed step into an empty active collection", () => {
    const input =
      createConsistentAggregate([
        "archived-completed",
      ]);

    const candidate = {
      ...input.steps[0].entity,
    };

    delete candidate.archivedAt;

    expectResolution(
      resolveMutation(input, candidate),
      0, 0,
      1, 1,
    );
  });

  it("rejects restoration at maximum active capacity", () => {
    const input =
      createConsistentAggregate([
        "archived-completed",

        ...Array.from(
          { length: MAXIMUM_STEPS },
          () => "not-started" as const,
        ),
      ]);

    const candidate = {
      ...input.steps[0].entity,
    };

    delete candidate.archivedAt;

    expectError(
      () => resolveMutation(input, candidate),
      "LIMIT_EXCEEDED",
    );
  });

  it("allows restoration at the final available capacity", () => {
    const input =
      createConsistentAggregate([
        "archived-completed",

        ...Array.from(
          { length: MAXIMUM_STEPS - 1 },
          () => "not-started" as const,
        ),
      ]);

    const candidate = {
      ...input.steps[0].entity,
    };

    delete candidate.archivedAt;

    expectResolution(
      resolveMutation(input, candidate),
      MAXIMUM_STEPS - 1, 0,
      MAXIMUM_STEPS, 1,
    );
  });
});

/* =========================================================
   Progress-neutral mutations
========================================================= */

describe("Development path progress-neutral mutations", () => {
  const changes: ReadonlyArray<{
    label: string;
    overrides: Partial<GrowthPathStep>;
  }> = [
    {
      label: "unchanged candidate",
      overrides: {},
    },
    {
      label: "title",
      overrides: {
        title: "Updated step title",
      },
    },
    {
      label: "description",
      overrides: {
        description: "Updated description",
      },
    },
    {
      label: "notes",
      overrides: {
        notes: "Updated notes",
      },
    },
    {
      label: "ordering",
      overrides: {
        order: 50,
      },
    },
    {
      label: "dependencies",
      overrides: {
        dependencyIds: ["step-2"],
      },
    },
    {
      label: "skill associations",
      overrides: {
        skillIds: ["skill-1"],
      },
    },
    {
      label: "learning associations",
      overrides: {
        learningItemIds: ["learning-1"],
      },
    },
    {
      label: "practice associations",
      overrides: {
        practiceSessionIds: ["practice-1"],
      },
    },
    {
      label: "target date",
      overrides: {
        targetCompletionDate: "2026-12-31",
      },
    },
  ];

  it.each(changes)(
    "preserves progress for $label changes",
    ({ overrides }) => {
      const input =
        createConsistentAggregate([
          "completed",
          "not-started",
        ]);

      const candidate = {
        ...input.steps[0].entity,
        ...overrides,
      };

      expectResolution(
        resolveMutation(input, candidate),
        2, 1,
        2, 1,
      );
    },
  );
});

/* =========================================================
   Candidate identity and validation
========================================================= */

describe("Development path progress candidate integrity", () => {
  it.each(["", "invalid/id"])(
    "rejects invalid creation identifier %j",
    (stepId) => {
      expectError(
        () => resolveCreation(
          createConsistentAggregate([]),
          createCandidate(),
          stepId,
        ),
        "VALIDATION_FAILED",
      );
    },
  );

  it.each(["", "invalid/id"])(
    "rejects invalid mutation identifier %j",
    (stepId) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      expectError(
        () => resolveMutation(
          input,
          input.steps[0].entity,
          stepId,
        ),
        "VALIDATION_FAILED",
      );
    },
  );

  it("rejects a missing mutation target", () => {
    expectError(
      () => resolveMutation(
        createConsistentAggregate([]),
        createCandidate(),
      ),
      "NOT_FOUND",
    );
  });

  const mismatches: ReadonlyArray<{
    label: string;
    overrides: Partial<GrowthPathStep>;
  }> = [
    {
      label: "identifier",
      overrides: {
        id: "foreign-step",
      },
    },
    {
      label: "owner",
      overrides: {
        userId: "foreign-user",
      },
    },
    {
      label: "parent",
      overrides: {
        pathId: "foreign-path",
      },
    },
  ];

  it.each(mismatches)(
    "rejects creation candidate $label mismatch",
    ({ overrides }) => {
      expectError(
        () => resolveCreation(
          createConsistentAggregate([]),
          createCandidate(overrides),
        ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each(mismatches)(
    "rejects mutation candidate $label mismatch",
    ({ overrides }) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const stored = input.steps[0].entity;

      expectError(
        () => resolveMutation(
          input,
          {
            ...stored,
            ...overrides,
          },
          stored.id,
        ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("rejects malformed creation candidates", () => {
    const candidate = createCandidate();

    candidate.status = "completed";

    expectError(
      () => resolveCreation(
        createConsistentAggregate([]),
        candidate,
      ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects malformed mutation candidates", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const candidate = {
      ...input.steps[0].entity,
      status: "completed" as const,
    };

    expectError(
      () => resolveMutation(input, candidate),
      "VALIDATION_FAILED",
    );
  });

  it("rejects invalid candidate timestamps", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    expectError(
      () => resolveMutation(input, {
        ...input.steps[0].entity,
        status: "completed",
        completedAt: "invalid-timestamp",
      }),
      "VALIDATION_FAILED",
    );
  });
});

/* =========================================================
   Stored corruption precedence
========================================================= */

describe("Development path progress stored integrity precedence", () => {
  it("rejects inconsistent stored progress before creation", () => {
    const input = createAggregate(1);

    expectError(
      () => resolveCreation(input),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects inconsistent stored progress before mutation", () => {
    const input = createAggregate(1);

    expectError(
      () => resolveMutation(
        input,
        input.steps[0].entity,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects corruption before invalid creation identifiers", () => {
    const input = createAggregate(1);

    expectError(
      () => resolveCreation(
        input,
        createCandidate(),
        "",
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects corruption before missing mutation targets", () => {
    const input = createAggregate(1);

    expectError(
      () => resolveMutation(
        input,
        createCandidate(),
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects stored capacity overflow as integrity failure", () => {
    const input = createAggregate(
      MAXIMUM_STEPS + 1,
    );

    expectError(
      () => resolveCreation(input),
      "INTEGRITY_ERROR",
    );
  });

  it("does not allow archival to conceal inconsistent counters", () => {
    const input = createAggregate(1);

    const candidate = {
      ...input.steps[0].entity,
      archivedAt: ARCHIVED_AT,
    };

    expectError(
      () => resolveMutation(input, candidate),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Resolution isolation
========================================================= */

describe("Development path progress resolution isolation", () => {
  it("does not mutate aggregate or creation candidate", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    const candidate = createCandidate();

    const before = structuredClone(input);
    const candidateBefore =
      structuredClone(candidate);

    resolveCreation(input, candidate);

    expect(input).toEqual(before);
    expect(candidate).toEqual(candidateBefore);
  });

  it("does not mutate aggregate or mutation candidate", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const candidate = {
      ...input.steps[0].entity,
      status: "completed" as const,
      completedAt: COMPLETED_AT,
    };

    const before = structuredClone(input);
    const candidateBefore =
      structuredClone(candidate);

    resolveMutation(input, candidate);

    expect(input).toEqual(before);
    expect(candidate).toEqual(candidateBefore);
  });

  it("returns separate previous and resulting projections", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const resolution = resolveMutation(
      input,
      input.steps[0].entity,
    );

    expect(resolution.previous).toEqual(
      resolution.resulting,
    );

    expect(resolution.previous).not.toBe(
      resolution.resulting,
    );
  });

  it("returns independent results across repeated calls", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    const first = resolveCreation(input);
    const second = resolveCreation(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.previous).not.toBe(
      second.previous,
    );

    expect(first.resulting).not.toBe(
      second.resulting,
    );
  });

  it("does not mutate stored state when resolution fails", () => {
    const input = createAggregate(1);

    const before = structuredClone(input);

    expectError(
      () => resolveCreation(input),
      "INTEGRITY_ERROR",
    );

    expect(input).toEqual(before);
  });
});

/* =========================================================
   Resolution responsibility boundaries
========================================================= */

describe("Development path progress resolution scope", () => {
  it("does not automatically complete a parent", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    expectResolution(
      resolveMutation(input, {
        ...input.steps[0].entity,
        status: "completed",
        completedAt: COMPLETED_AT,
      }),
      1, 0,
      1, 1,
    );

    expect(input.path.entity.status).toBe(
      "active",
    );

    expect(
      input.path.entity.completedAt,
    ).toBeUndefined();
  });

  it("does not authorize parent lifecycle transitions", () => {
    const input =
      createConsistentAggregate(
        ["completed"],
        {
          status: "completed",
          completedAt: COMPLETED_AT,
        },
      );

    expectResolution(
      resolveCreation(input),
      1, 1,
      2, 1,
    );

    expect(input.path.entity.status).toBe(
      "completed",
    );
  });

  it("does not validate dependency reference existence", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    expectResolution(
      resolveMutation(input, {
        ...input.steps[0].entity,
        dependencyIds: ["missing-step"],
      }),
      1, 0,
      1, 0,
    );
  });

  it("does not enforce candidate version equality", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    expectResolution(
      resolveMutation(input, {
        ...input.steps[0].entity,
        version: 50,
      }),
      1, 0,
      1, 0,
    );
  });
});

/* =========================================================
   Independent contribution reference
========================================================= */

const CONTRIBUTION_STATES: readonly ProgressStepState[] = [
  "not-started",
  "in-progress",
  "completed",
  "archived-not-started",
  "archived-in-progress",
  "archived-completed",
];

function referenceAggregateProgress(
  states: readonly ProgressStepState[],
) {
  const active = states.filter(
    (state) => !state.startsWith("archived-"),
  );

  const completed = active.filter(
    (state) => state === "completed",
  );

  return expectedProgress(
    active.length,
    completed.length,
  );
}

function createStateCandidate(
  stored: GrowthPathStep,
  state: ProgressStepState,
): GrowthPathStep {
  const archived =
    state.startsWith("archived-");

  const status = (
    archived
      ? state.slice("archived-".length)
      : state
  ) as GrowthPathStep["status"];

  const candidate: GrowthPathStep = {
    ...stored,
    status,
  };

  delete candidate.archivedAt;
  delete candidate.completedAt;

  if (status === "completed") {
    candidate.completedAt = COMPLETED_AT;
  }

  if (archived) {
    candidate.archivedAt = ARCHIVED_AT;
  }

  return candidate;
}

function expectReferenceResolution(
  resolution: ReturnType<typeof resolveMutation>,
  previousStates: readonly ProgressStepState[],
  resultingStates: readonly ProgressStepState[],
): void {
  const previous =
    referenceAggregateProgress(previousStates);

  const resulting =
    referenceAggregateProgress(resultingStates);

  expect(resolution).toEqual({
    previous,
    resulting,

    changed:
      previous.totalSteps !==
        resulting.totalSteps ||
      previous.completedSteps !==
        resulting.completedSteps ||
      previous.progressBasisPoints !==
        resulting.progressBasisPoints,
  });
}

/* =========================================================
   Exhaustive contribution state transitions

   Every source and destination state is tested against
   every possible combination of two surrounding steps.
========================================================= */

describe("Development path exhaustive contribution transitions", () => {
  for (const previous of CONTRIBUTION_STATES) {
    for (const resulting of CONTRIBUTION_STATES) {
      for (const first of CONTRIBUTION_STATES) {
        for (const second of CONTRIBUTION_STATES) {
          it(
            `resolves ${previous} to ${resulting} with ${first} and ${second}`,
            () => {
              const previousStates = [
                previous,
                first,
                second,
              ];

              const resultingStates = [
                resulting,
                first,
                second,
              ];

              const input =
                createConsistentAggregate(
                  previousStates,
                );

              const candidate =
                createStateCandidate(
                  input.steps[0].entity,
                  resulting,
                );

              expectReferenceResolution(
                resolveMutation(
                  input,
                  candidate,
                ),
                previousStates,
                resultingStates,
              );
            },
          );
        }
      }
    }
  }
});

/* =========================================================
   Exhaustive creation contribution combinations
========================================================= */

describe("Development path exhaustive creation contributions", () => {
  for (const first of CONTRIBUTION_STATES) {
    for (const second of CONTRIBUTION_STATES) {
      for (const third of CONTRIBUTION_STATES) {
        it(
          `creates a step alongside ${first}, ${second}, ${third}`,
          () => {
            const previousStates = [
              first,
              second,
              third,
            ];

            const input =
              createConsistentAggregate(
                previousStates,
              );

            expectReferenceResolution(
              resolveCreation(input),
              previousStates,
              [
                ...previousStates,
                "not-started",
              ],
            );
          },
        );
      }
    }
  }
});

/* =========================================================
   Contribution transitions near capacity boundaries
========================================================= */

describe("Development path contribution capacity boundaries", () => {
  for (const surroundingCount of [
    0,
    1,
    50,
    198,
    199,
    200,
  ]) {
    for (const previous of CONTRIBUTION_STATES) {
      for (const resulting of CONTRIBUTION_STATES) {
        const previousArchived =
          previous.startsWith("archived-");

        if (
          surroundingCount === MAXIMUM_STEPS &&
          !previousArchived
        ) {
          continue;
        }

        it(
          `resolves ${previous} to ${resulting} with ${surroundingCount} surrounding active steps`,
          () => {
            const surrounding: ProgressStepState[] =
              Array.from(
                { length: surroundingCount },
                (_, index) =>
                  CONTRIBUTION_STATES[index % 3],
              );

            const previousStates = [
              previous,
              ...surrounding,
            ];

            const resultingStates = [
              resulting,
              ...surrounding,
            ];

            const input =
              createConsistentAggregate(
                previousStates,
              );

            const candidate =
              createStateCandidate(
                input.steps[0].entity,
                resulting,
              );

            const expected =
              referenceAggregateProgress(
                resultingStates,
              );

            if (
              expected.totalSteps >
              MAXIMUM_STEPS
            ) {
              expectError(
                () => resolveMutation(
                  input,
                  candidate,
                ),
                "LIMIT_EXCEEDED",
              );

              return;
            }

            expectReferenceResolution(
              resolveMutation(
                input,
                candidate,
              ),
              previousStates,
              resultingStates,
            );
          },
        );
      }
    }
  }
});

/* =========================================================
   Target position independence
========================================================= */

describe("Development path contribution target position", () => {
  for (const position of [0, 1, 2, 3]) {
    for (const previous of CONTRIBUTION_STATES) {
      for (const resulting of CONTRIBUTION_STATES) {
        it(
          `resolves ${previous} to ${resulting} at position ${position}`,
          () => {
            const previousStates: ProgressStepState[] = [
              "completed",
              "not-started",
              "in-progress",
              "archived-completed",
            ];

            previousStates[position] = previous;

            const resultingStates = [
              ...previousStates,
            ];

            resultingStates[position] = resulting;

            const input =
              createConsistentAggregate(
                previousStates,
              );

            const candidate =
              createStateCandidate(
                input.steps[position].entity,
                resulting,
              );

            expectReferenceResolution(
              resolveMutation(
                input,
                candidate,
              ),
              previousStates,
              resultingStates,
            );
          },
        );
      }
    }
  }
});

/* =========================================================
   Sequential contribution reconciliation
========================================================= */

describe("Development path sequential progress reconciliation", () => {
  for (const initial of CONTRIBUTION_STATES) {
    for (const intermediate of CONTRIBUTION_STATES) {
      for (const final of CONTRIBUTION_STATES) {
        it(
          `reconciles ${initial} through ${intermediate} to ${final}`,
          () => {
            const input =
              createConsistentAggregate([
                initial,
                "completed",
                "not-started",
              ]);

            const firstCandidate =
              createStateCandidate(
                input.steps[0].entity,
                intermediate,
              );

            const first =
              resolveMutation(
                input,
                firstCandidate,
              );

            expectReferenceResolution(
              first,
              [
                initial,
                "completed",
                "not-started",
              ],
              [
                intermediate,
                "completed",
                "not-started",
              ],
            );

            /*
             * Simulate the resulting aggregate state.
             * This is not a persistence operation.
             */

            input.steps[0] = {
              ...input.steps[0],
              entity: growthPathStepSchema.parse(
                firstCandidate,
              ),
            };

            Object.assign(
              input.path.entity,
              first.resulting,
            );

            const secondCandidate =
              createStateCandidate(
                firstCandidate,
                final,
              );

            const second =
              resolveMutation(
                input,
                secondCandidate,
              );

            expectReferenceResolution(
              second,
              [
                intermediate,
                "completed",
                "not-started",
              ],
              [
                final,
                "completed",
                "not-started",
              ],
            );

            expect(second.previous).toEqual(
              first.resulting,
            );

            expect(second.resulting).toEqual(
              referenceAggregateProgress([
                final,
                "completed",
                "not-started",
              ]),
            );
          },
        );
      }
    }
  }
});

/* =========================================================
   Large historical collection reconciliation
========================================================= */

describe("Development path historical contribution resolution", () => {
  for (const count of [500, 1000, 2000, 5000]) {
    const history: ProgressStepState[] =
      Array.from(
        { length: count },
        (_, index) =>
          CONTRIBUTION_STATES[3 + index % 3],
      );

    it(
      `creates a step with ${count} archived steps`,
      () => {
        const states: ProgressStepState[] = [
          "completed",
          ...history,
        ];

        const input =
          createConsistentAggregate(states);

        expectReferenceResolution(
          resolveCreation(input),
          states,
          [
            ...states,
            "not-started",
          ],
        );
      },
    );

    it(
      `completes a step with ${count} archived steps`,
      () => {
        const states: ProgressStepState[] = [
          "in-progress",
          ...history,
        ];

        const input =
          createConsistentAggregate(states);

        const candidate =
          createStateCandidate(
            input.steps[0].entity,
            "completed",
          );

        expectReferenceResolution(
          resolveMutation(input, candidate),
          states,
          [
            "completed",
            ...history,
          ],
        );
      },
    );

    it(
      `archives a completed step with ${count} archived steps`,
      () => {
        const states: ProgressStepState[] = [
          "completed",
          ...history,
        ];

        const input =
          createConsistentAggregate(states);

        const candidate =
          createStateCandidate(
            input.steps[0].entity,
            "archived-completed",
          );

        expectReferenceResolution(
          resolveMutation(input, candidate),
          states,
          [
            "archived-completed",
            ...history,
          ],
        );
      },
    );

    it(
      `restores a completed step with ${count} archived steps`,
      () => {
        const states: ProgressStepState[] = [
          "archived-completed",
          ...history,
        ];

        const input =
          createConsistentAggregate(states);

        const candidate =
          createStateCandidate(
            input.steps[0].entity,
            "completed",
          );

        expectReferenceResolution(
          resolveMutation(input, candidate),
          states,
          [
            "completed",
            ...history,
          ],
        );
      },
    );
  }
});

/* =========================================================
   Candidate structural safety
========================================================= */

describe("Development path progress candidate structural safety", () => {
  const malformedCandidates: ReadonlyArray<{
    label: string;
    mutate: (candidate: GrowthPathStep) => void;
  }> = [
    {
      label: "unknown property",
      mutate: (candidate) => {
        Object.assign(candidate, {
          unexpectedField: true,
        });
      },
    },
    {
      label: "symbol property",
      mutate: (candidate) => {
        Object.defineProperty(
          candidate,
          Symbol("unexpected"),
          {
            value: true,
            enumerable: true,
          },
        );
      },
    },
    {
      label: "hidden property",
      mutate: (candidate) => {
        Object.defineProperty(
          candidate,
          "hiddenField",
          {
            value: true,
            enumerable: false,
          },
        );
      },
    },
    {
      label: "accessor property",
      mutate: (candidate) => {
        Object.defineProperty(
          candidate,
          "status",
          {
            enumerable: true,
            configurable: true,

            get() {
              throw new Error(
                "Candidate getter must not execute.",
              );
            },
          },
        );
      },
    },
    {
      label: "nonplain prototype",
      mutate: (candidate) => {
        Object.setPrototypeOf(
          candidate,
          {
            inheritedField: true,
          },
        );
      },
    },
    {
      label: "circular reference",
      mutate: (candidate) => {
        Object.assign(candidate, {
          circular: candidate,
        });
      },
    },
    {
      label: "nonfinite order",
      mutate: (candidate) => {
        candidate.order = Number.POSITIVE_INFINITY;
      },
    },
    {
      label: "sparse dependency array",
      mutate: (candidate) => {
        candidate.dependencyIds =
          new Array<string>(2);
      },
    },
  ];

  it.each(malformedCandidates)(
    "rejects creation candidate with $label",
    ({ mutate }) => {
      const input =
        createConsistentAggregate([]);

      const candidate = createCandidate();

      mutate(candidate);

      expectError(
        () => resolveCreation(input, candidate),
        "VALIDATION_FAILED",
      );
    },
  );

  it.each(malformedCandidates)(
    "rejects mutation candidate with $label",
    ({ mutate }) => {
      const input =
        createConsistentAggregate([
          "not-started",
        ]);

      const candidate =
        structuredClone(
          input.steps[0].entity,
        );

      mutate(candidate);

      expectError(
        () => resolveMutation(
          input,
          candidate,
          input.steps[0].entity.id,
        ),
        "VALIDATION_FAILED",
      );
    },
  );

  it("rejects proxied creation candidates", () => {
    const input =
      createConsistentAggregate([]);

    const candidate = new Proxy(
      createCandidate(),
      {
        get() {
          throw new Error(
            "Proxy trap must not execute.",
          );
        },
      },
    );

    expectError(
      () => resolveCreation(input, candidate),
      "VALIDATION_FAILED",
    );
  });

  it("rejects proxied mutation candidates", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const candidate = new Proxy(
      input.steps[0].entity,
      {
        get() {
          throw new Error(
            "Proxy trap must not execute.",
          );
        },
      },
    );

    expectError(
      () => resolveMutation(
        input,
        candidate,
        input.steps[0].entity.id,
      ),
      "VALIDATION_FAILED",
    );
  });
});

/* =========================================================
   Candidate error precedence
========================================================= */

describe("Development path candidate progress error precedence", () => {
  it("rejects stored corruption before malformed creation candidates", () => {
    const input = createAggregate(1);

    const candidate = createCandidate();

    candidate.status = "completed";

    expectError(
      () => resolveCreation(input, candidate),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects stored corruption before malformed mutation candidates", () => {
    const input = createAggregate(1);

    const candidate = {
      ...input.steps[0].entity,
      status: "completed" as const,
    };

    expectError(
      () => resolveMutation(input, candidate),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects identifier collision before malformed creation candidates", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const candidate = {
      ...input.steps[0].entity,
      status: "completed" as const,
    };

    expectError(
      () => resolveCreation(
        input,
        candidate,
        candidate.id,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects missing targets before malformed mutation candidates", () => {
    const input =
      createConsistentAggregate([]);

    const candidate = createCandidate();

    candidate.status = "completed";

    expectError(
      () => resolveMutation(input, candidate),
      "NOT_FOUND",
    );
  });

  it("rejects malformed candidates before capacity overflow", () => {
    const input =
      createConsistentAggregate(
        Array.from(
          { length: MAXIMUM_STEPS },
          () => "not-started" as const,
        ),
      );

    const candidate = createCandidate();

    candidate.status = "completed";

    expectError(
      () => resolveCreation(input, candidate),
      "VALIDATION_FAILED",
    );
  });

  it("rejects invalid initial lifecycle before capacity overflow", () => {
    const input =
      createConsistentAggregate(
        Array.from(
          { length: MAXIMUM_STEPS },
          () => "not-started" as const,
        ),
      );

    expectError(
      () => resolveCreation(
        input,
        createCandidate({
          status: "completed",
          completedAt: COMPLETED_AT,
        }),
      ),
      "INVALID_TRANSITION",
    );
  });
});

/* =========================================================
   Frozen input and result isolation
========================================================= */

describe("Development path candidate progress result isolation", () => {
  it("accepts frozen creation candidates", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    const candidate =
      Object.freeze(createCandidate());

    expectResolution(
      resolveCreation(input, candidate),
      1, 1,
      2, 1,
    );
  });

  it("accepts frozen mutation candidates", () => {
    const input =
      createConsistentAggregate([
        "not-started",
      ]);

    const candidate = Object.freeze(
      createStateCandidate(
        input.steps[0].entity,
        "completed",
      ),
    );

    expectResolution(
      resolveMutation(input, candidate),
      1, 0,
      1, 1,
    );
  });

  it("does not share mutable result state with subsequent resolutions", () => {
    const input =
      createConsistentAggregate([
        "completed",
      ]);

    const first = resolveCreation(input);

    const mutable = first.resulting as {
      totalSteps: number;
      completedSteps: number;
      progressBasisPoints: number;
    };

    mutable.totalSteps = 999;
    mutable.completedSteps = 999;
    mutable.progressBasisPoints = 999;

    expectResolution(
      resolveCreation(input),
      1, 1,
      2, 1,
    );

    expect(first.previous).toEqual({
      totalSteps: 1,
      completedSteps: 1,
      progressBasisPoints: 10000,
    });
  });
});
