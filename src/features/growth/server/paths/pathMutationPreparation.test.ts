import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentReference,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import {
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import type {
  GrowthLoadedPath,
  GrowthLoadedPathStep,
} from "./pathPersistence";

import {
  prepareGrowthPathMutation,
  prepareGrowthPathStepMutation,
  prepareGrowthPathStepCreation,
} from "./pathMutationPreparation";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-1";
const PATH_ID = "path-1";
const STEP_ID = "step-1";
const NEW_STEP_ID = "step-2";

const PATH_VERSION = 7;
const STEP_VERSION = 3;

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";
const TIMESTAMP = "2026-12-16T13:00:00.000Z";

const CONTEXT = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: PATH_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: PATH_VERSION,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Learn TypeScript",
    normalizedTitle: "learn typescript",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    ...GROWTH_INITIAL_PATH_PROGRESS,
    totalSteps: 1,
    eventSequence: 2,
    ...overrides,
  };
}

function createStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    id: STEP_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: STEP_VERSION,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    pathId: PATH_ID,
    title: "Study TypeScript",
    order: 0,
    status: "not-started",
    dependencyIds: [],
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  };
}

function createNewStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return createStep({
    id: NEW_STEP_ID,
    version: 1,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    title: "Practice TypeScript",
    order: 1,
    ...overrides,
  });
}

function loadPath(
  entity: GrowthPath = createPath(),
): GrowthLoadedPath {
  return {
    entity: growthPathSchema.parse(entity),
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

function loadStep(
  entity: GrowthPathStep = createStep(),
): GrowthLoadedPathStep {
  return {
    entity: growthPathStepSchema.parse(entity),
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

function createPathInput() {
  const loaded = loadPath();

  return {
    loaded,
    candidate: structuredClone(loaded.entity),
    expectedVersion: PATH_VERSION,
  };
}

function createStepInput() {
  const path = loadPath();
  const step = loadStep();

  return {
    path,
    step,
    pathCandidate: structuredClone(path.entity),
    stepCandidate: structuredClone(step.entity),
    expectedPathVersion: PATH_VERSION,
    expectedStepVersion: STEP_VERSION,
  };
}

function createCreationInput() {
  const path = loadPath();

  return {
    path,

    pathCandidate: {
      ...structuredClone(path.entity),
      totalSteps: 2,
      eventSequence: 3,
    },

    stepId: NEW_STEP_ID,
    stepCandidate: createNewStep(),
    expectedPathVersion: PATH_VERSION,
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
   Standalone path preparation
========================================================= */

describe("Development path standalone mutation preparation", () => {
  it("prepares a meaningful descriptive change", () => {
    const input = createPathInput();

    input.candidate.description =
      "Updated description.";

    const result = prepareGrowthPathMutation(
      CONTEXT,
      input,
    );

    expect(result.changed).toBe(true);

    expect(result.entity.description)
      .toBe("Updated description.");

    expect(result.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.entity.updatedAt)
      .toBe(TIMESTAMP);

    expect(result.document)
      .toStrictEqual(result.entity);
  });

  it("preserves immutable creation metadata", () => {
    const input = createPathInput();

    input.candidate.favorite = true;

    const result = prepareGrowthPathMutation(
      CONTEXT,
      input,
    );

    expect(result.entity).toMatchObject({
      id: PATH_ID,
      userId: USER_ID,
      schemaVersion: 1,
      createdAt: CREATED_AT,
      version: PATH_VERSION + 1,
      updatedAt: TIMESTAMP,
    });
  });

  it("returns no prepared document for a no-op", () => {
    const input = createPathInput();

    const result = prepareGrowthPathMutation(
      CONTEXT,
      input,
    );

    expect(result).toStrictEqual({
      entity: input.loaded.entity,
      changed: false,
      document: null,
    });

    expect(result.entity)
      .not.toBe(input.loaded.entity);
  });

  it("rejects a stale meaningful mutation", () => {
    const input = createPathInput();

    input.candidate.favorite = true;

    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          {
            ...input,
            expectedVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a stale no-op", () => {
    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          {
            ...createPathInput(),
            expectedVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a modified candidate version", () => {
    const input = createPathInput();

    input.candidate.version++;

    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid final path document", () => {
    const input = createPathInput();

    input.candidate.title = "";

    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("prepares pending path archival", () => {
    const input = createPathInput();

    input.candidate.archivedAt = TIMESTAMP;

    const result = prepareGrowthPathMutation(
      CONTEXT,
      input,
    );

    expect(result.entity.archivedAt)
      .toBe(TIMESTAMP);

    expect(result.entity.updatedAt)
      .toBe(TIMESTAMP);

    expect(result.entity.version)
      .toBe(PATH_VERSION + 1);
  });

  it("prepares pending path activation", () => {
    const input = createPathInput();

    input.candidate.status = "active";
    input.candidate.startedAt = TIMESTAMP;

    const result = prepareGrowthPathMutation(
      CONTEXT,
      input,
    );

    expect(result.entity.status)
      .toBe("active");

    expect(result.entity.startedAt)
      .toBe(TIMESTAMP);

    expect(result.entity.updatedAt)
      .toBe(TIMESTAMP);
  });

  it("does not mutate the supplied entities", () => {
    const input = createPathInput();

    input.candidate.favorite = true;

    const originalStored =
      structuredClone(input.loaded.entity);

    const originalCandidate =
      structuredClone(input.candidate);

    Object.freeze(input.loaded.entity);
    Object.freeze(input.candidate);

    prepareGrowthPathMutation(CONTEXT, input);

    expect(input.loaded.entity)
      .toStrictEqual(originalStored);

    expect(input.candidate)
      .toStrictEqual(originalCandidate);
  });
});

/* =========================================================
   Existing step aggregate preparation
========================================================= */

describe("Development path existing step preparation", () => {
  it("advances both versions for a step-only change", () => {
    const input = createStepInput();

    input.stepCandidate.description =
      "Updated step description.";

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.changed).toBe(true);
    expect(result.path.changed).toBe(true);
    expect(result.step.changed).toBe(true);

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(STEP_VERSION + 1);

    expect(result.path.entity.updatedAt)
      .toBe(TIMESTAMP);

    expect(result.step.entity.updatedAt)
      .toBe(TIMESTAMP);

    expect(result.path.document)
      .toStrictEqual(result.path.entity);

    expect(result.step.document)
      .toStrictEqual(result.step.entity);
  });

  it("advances the parent exactly once for combined changes", () => {
    const input = createStepInput();

    input.pathCandidate.notes =
      "Updated path notes.";

    input.stepCandidate.notes =
      "Updated step notes.";

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(STEP_VERSION + 1);
  });

  it("does not advance an unchanged step", () => {
    const input = createStepInput();

    input.pathCandidate.favorite = true;

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.changed).toBe(true);
    expect(result.path.changed).toBe(true);
    expect(result.step.changed).toBe(false);

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(STEP_VERSION);

    expect(result.step.document).toBeNull();

    expect(result.step.entity.updatedAt)
      .toBe(UPDATED_AT);
  });

  it("returns no documents for a complete no-op", () => {
    const input = createStepInput();

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.changed).toBe(false);

    expect(result.path).toStrictEqual({
      entity: input.path.entity,
      changed: false,
      document: null,
    });

    expect(result.step).toStrictEqual({
      entity: input.step.entity,
      changed: false,
      document: null,
    });
  });

  it("preserves parent domain fields for a descriptive step edit", () => {
    const input = createStepInput();

    input.stepCandidate.title =
      "Study advanced TypeScript";

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.path.entity).toStrictEqual({
      ...input.path.entity,
      version: PATH_VERSION + 1,
      updatedAt: TIMESTAMP,
    });
  });

  it("rejects a stale parent version", () => {
    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          {
            ...createStepInput(),
            expectedPathVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a stale step version", () => {
    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          {
            ...createStepInput(),
            expectedStepVersion: STEP_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects an unrelated stored step", () => {
    const input = createStepInput();

    const step = loadStep(
      createStep({
        pathId: "different-path",
      }),
    );

    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          {
            ...input,
            step,
            stepCandidate: structuredClone(step.entity),
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects step parent reassignment", () => {
    const input = createStepInput();

    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          {
            ...input,

            stepCandidate: {
              ...input.stepCandidate,
              pathId: "different-path",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid step document", () => {
    const input = createStepInput();

    input.stepCandidate.title = "";

    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid parent document", () => {
    const input = createStepInput();

    input.pathCandidate.title = "";
    input.stepCandidate.notes = "Updated notes.";

    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("prepares coordinated step completion", () => {
    const input = createStepInput();

    input.pathCandidate.status = "active";
    input.pathCandidate.startedAt = TIMESTAMP;
    input.pathCandidate.completedSteps = 1;
    input.pathCandidate.progressBasisPoints = 10000;
    input.pathCandidate.eventSequence++;

    input.stepCandidate.status = "completed";
    input.stepCandidate.completedAt = TIMESTAMP;

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.path.entity).toMatchObject({
      status: "active",
      completedSteps: 1,
      progressBasisPoints: 10000,
      version: PATH_VERSION + 1,
      updatedAt: TIMESTAMP,
    });

    expect(result.step.entity).toMatchObject({
      status: "completed",
      completedAt: TIMESTAMP,
      version: STEP_VERSION + 1,
      updatedAt: TIMESTAMP,
    });
  });

  it("prepares coordinated step archival", () => {
    const input = createStepInput();

    input.pathCandidate.totalSteps = 0;
    input.pathCandidate.eventSequence++;

    input.stepCandidate.archivedAt = TIMESTAMP;

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(result.path.entity.totalSteps)
      .toBe(0);

    expect(result.step.entity.archivedAt)
      .toBe(TIMESTAMP);

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(STEP_VERSION + 1);
  });

  it("does not mutate aggregate inputs", () => {
    const input = createStepInput();

    input.stepCandidate.notes = "Updated notes.";

    const originalPath =
      structuredClone(input.path.entity);

    const originalStep =
      structuredClone(input.step.entity);

    const originalPathCandidate =
      structuredClone(input.pathCandidate);

    const originalStepCandidate =
      structuredClone(input.stepCandidate);

    Object.freeze(input.path.entity);
    Object.freeze(input.step.entity);
    Object.freeze(input.pathCandidate);
    Object.freeze(input.stepCandidate);

    prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(input.path.entity)
      .toStrictEqual(originalPath);

    expect(input.step.entity)
      .toStrictEqual(originalStep);

    expect(input.pathCandidate)
      .toStrictEqual(originalPathCandidate);

    expect(input.stepCandidate)
      .toStrictEqual(originalStepCandidate);
  });
});

/* =========================================================
   Step creation preparation
========================================================= */

describe("Development path step creation preparation", () => {
  it("prepares both parent and new step documents", () => {
    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      createCreationInput(),
    );

    expect(result.changed).toBe(true);
    expect(result.path.changed).toBe(true);
    expect(result.step.changed).toBe(true);

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(1);

    expect(result.path.document)
      .toStrictEqual(result.path.entity);

    expect(result.step.document)
      .toStrictEqual(result.step.entity);
  });

  it("preserves trusted creation metadata", () => {
    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      createCreationInput(),
    );

    expect(result.step.entity).toMatchObject({
      id: NEW_STEP_ID,
      userId: USER_ID,
      schemaVersion: 1,
      version: 1,
      pathId: PATH_ID,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      status: "not-started",
    });
  });

  it("preserves the supplied parent projection", () => {
    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      createCreationInput(),
    );

    expect(result.path.entity.totalSteps)
      .toBe(2);

    expect(result.path.entity.completedSteps)
      .toBe(0);

    expect(result.path.entity.progressBasisPoints)
      .toBe(0);

    expect(result.path.entity.eventSequence)
      .toBe(3);
  });

  it("rejects a stale parent version", () => {
    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          {
            ...createCreationInput(),
            expectedPathVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects an unexpected step parent", () => {
    const input = createCreationInput();

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          {
            ...input,

            stepCandidate: {
              ...input.stepCandidate,
              pathId: "different-path",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected step identifier", () => {
    const input = createCreationInput();

    input.stepCandidate = {
      ...input.stepCandidate,
      id: "different-step",
    };

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected step owner", () => {
    const input = createCreationInput();

    input.stepCandidate = {
      ...input.stepCandidate,
      userId: "different-user",
    };

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected initial version", () => {
    const input = createCreationInput();

    input.stepCandidate.version = 2;

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a step created in progress", () => {
    const input = createCreationInput();

    input.stepCandidate.status = "in-progress";

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a step created completed", () => {
    const input = createCreationInput();

    input.stepCandidate.status = "completed";
    input.stepCandidate.completedAt = TIMESTAMP;

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a step created archived", () => {
    const input = createCreationInput();

    input.stepCandidate.archivedAt = TIMESTAMP;

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid new step document", () => {
    const input = createCreationInput();

    input.stepCandidate.title = "";

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid parent projection", () => {
    const input = createCreationInput();

    input.pathCandidate.completedSteps = 3;

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("does not mutate creation inputs", () => {
    const input = createCreationInput();

    const originalPath =
      structuredClone(input.path.entity);

    const originalPathCandidate =
      structuredClone(input.pathCandidate);

    const originalStepCandidate =
      structuredClone(input.stepCandidate);

    Object.freeze(input.path.entity);
    Object.freeze(input.pathCandidate);
    Object.freeze(input.stepCandidate);

    prepareGrowthPathStepCreation(
      CONTEXT,
      input,
    );

    expect(input.path.entity)
      .toStrictEqual(originalPath);

    expect(input.pathCandidate)
      .toStrictEqual(originalPathCandidate);

    expect(input.stepCandidate)
      .toStrictEqual(originalStepCandidate);
  });
});

/* =========================================================
   Canonical standalone mutation preparation
========================================================= */

describe("Canonical standalone path preparation", () => {
  const MAX_VERSION = Number.MAX_SAFE_INTEGER;

  describe.each([
    1,
    PATH_VERSION,
    MAX_VERSION - 1,
    MAX_VERSION,
  ])("stored version %s", (version) => {
    it.each([
      "description",
      "notes",
      "title",
    ] as const)(
      "preserves metadata for normalized %s",
      (field) => {
        const loaded = loadPath(
          createPath({
            version,
            description: "Existing description",
            notes: "Existing notes",
          }),
        );

        const candidate = {
          ...structuredClone(loaded.entity),
          [field]: `  ${loaded.entity[field]}  `,
        };

        const result = prepareGrowthPathMutation(
          CONTEXT,
          {
            loaded,
            candidate,
            expectedVersion: version,
          },
        );

        expect(result.changed).toBe(false);
        expect(result.document).toBeNull();

        expect(result.entity)
          .toStrictEqual(loaded.entity);

        expect(result.entity.version)
          .toBe(version);

        expect(result.entity.updatedAt)
          .toBe(UPDATED_AT);

        expect(result.entity)
          .not.toBe(loaded.entity);
      },
    );

    it.each([
      "description",
      "notes",
      "targetCompletionDate",
      "archivedAt",
      "organization",
    ] as const)(
      "treats undefined %s as omitted",
      (field) => {
        const loaded = loadPath(
          createPath({ version }),
        );

        const candidate = {
          ...structuredClone(loaded.entity),
          [field]: undefined,
        };

        const result = prepareGrowthPathMutation(
          CONTEXT,
          {
            loaded,
            candidate,
            expectedVersion: version,
          },
        );

        expect(result.changed).toBe(false);
        expect(result.document).toBeNull();

        expect(result.entity)
          .toStrictEqual(loaded.entity);

        expect(Object.hasOwn(result.entity, field))
          .toBe(false);
      },
    );
  });

  it.each([
    "description",
    "notes",
  ] as const)(
    "persists canonical values for changed %s",
    (field) => {
      const input = createPathInput();

      const candidate = {
        ...input.candidate,
        [field]: "  New content  ",
      };

      const result = prepareGrowthPathMutation(
        CONTEXT,
        {
          ...input,
          candidate,
        },
      );

      expect(result.changed).toBe(true);
      expect(result.entity[field]).toBe("New content");
      expect(result.document?.[field]).toBe("New content");

      expect(result.entity.version)
        .toBe(PATH_VERSION + 1);

      expect(candidate[field])
        .toBe("  New content  ");
    },
  );

  it.each([
    "description",
    "notes",
  ] as const)(
    "persists removal of existing %s",
    (field) => {
      const loaded = loadPath(
        createPath({
          [field]: "Existing content",
        }),
      );

      const candidate = {
        ...structuredClone(loaded.entity),
        [field]: undefined,
      };

      const result = prepareGrowthPathMutation(
        CONTEXT,
        {
          loaded,
          candidate,
          expectedVersion: PATH_VERSION,
        },
      );

      expect(result.changed).toBe(true);
      expect(result.document).not.toBeNull();

      expect(Object.hasOwn(result.entity, field))
        .toBe(false);

      expect(Object.hasOwn(result.document!, field))
        .toBe(false);
    },
  );

  it("rejects a meaningful change at maximum version", () => {
    const loaded = loadPath(
      createPath({
        version: MAX_VERSION,
      }),
    );

    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          {
            loaded,
            candidate: {
              ...loaded.entity,
              description: "  New content  ",
            },
            expectedVersion: MAX_VERSION,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("rejects a stale normalized no-op", () => {
    const input = createPathInput();

    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              title: `  ${input.candidate.title}  `,
            },
            expectedVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });
});

/* =========================================================
   Canonical aggregate mutation preparation
========================================================= */

describe("Canonical development path aggregate preparation", () => {
  const MAX_VERSION = Number.MAX_SAFE_INTEGER;

  const versions = [
    1,
    7,
    MAX_VERSION - 1,
    MAX_VERSION,
  ];

  describe.each(versions)(
    "parent version %s",
    (pathVersion) => {
      describe.each(versions)(
        "step version %s",
        (stepVersion) => {
          it("preserves both versions for normalized no-ops", () => {
            const path = loadPath(
              createPath({
                version: pathVersion,
                description: "Existing path description",
              }),
            );

            const step = loadStep(
              createStep({
                version: stepVersion,
                notes: "Existing step notes",
              }),
            );

            const result = prepareGrowthPathStepMutation(
              CONTEXT,
              {
                path,
                step,

                pathCandidate: {
                  ...path.entity,
                  description: "  Existing path description  ",
                },

                stepCandidate: {
                  ...step.entity,
                  notes: "  Existing step notes  ",
                },

                expectedPathVersion: pathVersion,
                expectedStepVersion: stepVersion,
              },
            );

            expect(result.changed).toBe(false);

            expect(result.path.changed).toBe(false);
            expect(result.step.changed).toBe(false);

            expect(result.path.document).toBeNull();
            expect(result.step.document).toBeNull();

            expect(result.path.entity)
              .toStrictEqual(path.entity);

            expect(result.step.entity)
              .toStrictEqual(step.entity);

            expect(result.path.entity.version)
              .toBe(pathVersion);

            expect(result.step.entity.version)
              .toBe(stepVersion);

            expect(result.path.entity.updatedAt)
              .toBe(UPDATED_AT);

            expect(result.step.entity.updatedAt)
              .toBe(UPDATED_AT);
          });
        },
      );
    },
  );

  const changeCases = [
    {
      name: "both normalized no-ops",
      pathChanged: false,
      stepChanged: false,
    },
    {
      name: "meaningful parent change only",
      pathChanged: true,
      stepChanged: false,
    },
    {
      name: "meaningful step change only",
      pathChanged: false,
      stepChanged: true,
    },
    {
      name: "both meaningfully changed",
      pathChanged: true,
      stepChanged: true,
    },
  ];

  describe.each(changeCases)(
    "$name",
    ({ pathChanged, stepChanged }) => {
      it.each([
        "description",
        "notes",
      ] as const)(
        "resolves canonical %s changes",
        (field) => {
          const path = loadPath(
            createPath({
              [field]: "Existing path content",
            }),
          );

          const step = loadStep(
            createStep({
              [field]: "Existing step content",
            }),
          );

          const expectedPathText = pathChanged
            ? "New path content"
            : "Existing path content";

          const expectedStepText = stepChanged
            ? "New step content"
            : "Existing step content";

          const result = prepareGrowthPathStepMutation(
            CONTEXT,
            {
              path,
              step,

              pathCandidate: {
                ...path.entity,
                [field]: `  ${expectedPathText}  `,
              },

              stepCandidate: {
                ...step.entity,
                [field]: `  ${expectedStepText}  `,
              },

              expectedPathVersion: PATH_VERSION,
              expectedStepVersion: STEP_VERSION,
            },
          );

          const aggregateChanged =
            pathChanged || stepChanged;

          expect(result.changed)
            .toBe(aggregateChanged);

          expect(result.path.changed)
            .toBe(aggregateChanged);

          expect(result.step.changed)
            .toBe(stepChanged);

          expect(result.path.entity.version)
            .toBe(
              PATH_VERSION +
              Number(aggregateChanged),
            );

          expect(result.step.entity.version)
            .toBe(
              STEP_VERSION +
              Number(stepChanged),
            );

          expect(result.path.entity[field])
            .toBe(expectedPathText);

          expect(result.step.entity[field])
            .toBe(expectedStepText);

          expect(result.path.entity.updatedAt)
            .toBe(
              aggregateChanged
                ? TIMESTAMP
                : UPDATED_AT,
            );

          expect(result.step.entity.updatedAt)
            .toBe(
              stepChanged
                ? TIMESTAMP
                : UPDATED_AT,
            );

          if (aggregateChanged) {
            expect(result.path.document)
              .toStrictEqual(result.path.entity);
          } else {
            expect(result.path.document).toBeNull();
          }

          if (stepChanged) {
            expect(result.step.document)
              .toStrictEqual(result.step.entity);
          } else {
            expect(result.step.document).toBeNull();
          }
        },
      );
    },
  );

  it("allows a parent change with an exhausted unchanged step", () => {
    const path = loadPath();

    const step = loadStep(
      createStep({
        version: MAX_VERSION,
        description: "Existing description",
      }),
    );

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      {
        path,
        step,

        pathCandidate: {
          ...path.entity,
          favorite: true,
        },

        stepCandidate: {
          ...step.entity,
          description: "  Existing description  ",
        },

        expectedPathVersion: PATH_VERSION,
        expectedStepVersion: MAX_VERSION,
      },
    );

    expect(result.changed).toBe(true);

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(MAX_VERSION);

    expect(result.step.document).toBeNull();
  });

  it("rejects a step change with an exhausted parent", () => {
    const path = loadPath(
      createPath({
        version: MAX_VERSION,
      }),
    );

    const step = loadStep();

    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          {
            path,
            step,

            pathCandidate: {
              ...path.entity,
              title: `  ${path.entity.title}  `,
            },

            stepCandidate: {
              ...step.entity,
              description: "  New description  ",
            },

            expectedPathVersion: MAX_VERSION,
            expectedStepVersion: STEP_VERSION,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("rejects a meaningful change to an exhausted step", () => {
    const path = loadPath();

    const step = loadStep(
      createStep({
        version: MAX_VERSION,
      }),
    );

    expectError(
      () =>
        prepareGrowthPathStepMutation(
          CONTEXT,
          {
            path,
            step,

            pathCandidate: {
              ...path.entity,
              title: `  ${path.entity.title}  `,
            },

            stepCandidate: {
              ...step.entity,
              description: "  New description  ",
            },

            expectedPathVersion: PATH_VERSION,
            expectedStepVersion: MAX_VERSION,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it.each([
    "parent",
    "step",
    "both",
  ])(
    "rejects normalized no-ops with stale %s versions",
    (target) => {
      const input = createStepInput();

      expectError(
        () =>
          prepareGrowthPathStepMutation(
            CONTEXT,
            {
              ...input,

              pathCandidate: {
                ...input.pathCandidate,
                title: `  ${input.pathCandidate.title}  `,
              },

              stepCandidate: {
                ...input.stepCandidate,
                title: `  ${input.stepCandidate.title}  `,
              },

              expectedPathVersion:
                target === "parent" || target === "both"
                  ? PATH_VERSION - 1
                  : PATH_VERSION,

              expectedStepVersion:
                target === "step" || target === "both"
                  ? STEP_VERSION - 1
                  : STEP_VERSION,
            },
          ),
        "VERSION_CONFLICT",
      );
    },
  );
});

/* =========================================================
   Standalone mutation timestamp boundaries
========================================================= */

describe("Standalone path preparation timestamp boundaries", () => {
  const EARLIER_AT = "2026-12-16T11:00:00.000Z";
  const LATER_AT = "2026-12-16T14:00:00.000Z";

  it.each([
    CREATED_AT,
    EARLIER_AT,
    UPDATED_AT,
    TIMESTAMP,
    LATER_AT,
  ])(
    "preserves stored metadata for a no-op at %s",
    (timestamp) => {
      const input = createPathInput();

      const result = prepareGrowthPathMutation(
        {
          ...CONTEXT,
          timestamp,
        },
        {
          ...input,
          candidate: {
            ...input.candidate,
            title: `  ${input.candidate.title}  `,
          },
        },
      );

      expect(result.changed).toBe(false);
      expect(result.document).toBeNull();

      expect(result.entity)
        .toStrictEqual(input.loaded.entity);
    },
  );

  it.each([
    UPDATED_AT,
    TIMESTAMP,
    LATER_AT,
  ])(
    "accepts a meaningful mutation at %s",
    (timestamp) => {
      const input = createPathInput();

      const result = prepareGrowthPathMutation(
        {
          ...CONTEXT,
          timestamp,
        },
        {
          ...input,
          candidate: {
            ...input.candidate,
            description: "New description",
          },
        },
      );

      expect(result.changed).toBe(true);

      expect(result.entity.version)
        .toBe(PATH_VERSION + 1);

      expect(result.entity.createdAt)
        .toBe(CREATED_AT);

      expect(result.entity.updatedAt)
        .toBe(timestamp);

      expect(result.document?.updatedAt)
        .toBe(timestamp);
    },
  );

  it.each([
    CREATED_AT,
    EARLIER_AT,
  ])(
    "rejects a meaningful mutation at earlier time %s",
    (timestamp) => {
      const input = createPathInput();

      expectError(
        () =>
          prepareGrowthPathMutation(
            {
              ...CONTEXT,
              timestamp,
            },
            {
              ...input,
              candidate: {
                ...input.candidate,
                description: "New description",
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  describe.each([
    "",
    "invalid",
    "2026-12-16",
    "2026-12-16T13:00:00",
  ])(
    "invalid operation timestamp %j",
    (timestamp) => {
      it.each([false, true])(
        "rejects candidate with meaningful change %s",
        (changed) => {
          const input = createPathInput();

          expectError(
            () =>
              prepareGrowthPathMutation(
                {
                  ...CONTEXT,
                  timestamp,
                },
                {
                  ...input,
                  candidate: {
                    ...input.candidate,
                    description: changed
                      ? "New description"
                      : undefined,
                  },
                },
              ),
            "INTEGRITY_ERROR",
          );
        },
      );
    },
  );
});

/* =========================================================
   Aggregate timestamp boundaries
========================================================= */

describe("Development path aggregate timestamp boundaries", () => {
  const EARLIER_AT = "2026-12-16T11:00:00.000Z";
  const LATER_AT = "2026-12-16T14:00:00.000Z";

  const changeCases = [
    {
      name: "neither entity changed",
      pathChanged: false,
      stepChanged: false,
    },
    {
      name: "parent changed",
      pathChanged: true,
      stepChanged: false,
    },
    {
      name: "step changed",
      pathChanged: false,
      stepChanged: true,
    },
    {
      name: "both entities changed",
      pathChanged: true,
      stepChanged: true,
    },
  ];

  const storedTimestampCases = [
    {
      name: "both timestamps earlier",
      pathUpdatedAt: EARLIER_AT,
      stepUpdatedAt: EARLIER_AT,
    },
    {
      name: "both timestamps equal",
      pathUpdatedAt: TIMESTAMP,
      stepUpdatedAt: TIMESTAMP,
    },
    {
      name: "parent timestamp later",
      pathUpdatedAt: LATER_AT,
      stepUpdatedAt: EARLIER_AT,
    },
    {
      name: "step timestamp later",
      pathUpdatedAt: EARLIER_AT,
      stepUpdatedAt: LATER_AT,
    },
    {
      name: "both timestamps later",
      pathUpdatedAt: LATER_AT,
      stepUpdatedAt: LATER_AT,
    },
  ];

  describe.each(storedTimestampCases)(
    "$name",
    ({ pathUpdatedAt, stepUpdatedAt }) => {
      it.each(changeCases)(
        "$name",
        ({ pathChanged, stepChanged }) => {
          const path = loadPath(
            createPath({
              updatedAt: pathUpdatedAt,
            }),
          );

          const step = loadStep(
            createStep({
              updatedAt: stepUpdatedAt,
            }),
          );

          const input = {
            path,
            step,

            pathCandidate: {
              ...path.entity,
              description: pathChanged
                ? "New path description"
                : undefined,
            },

            stepCandidate: {
              ...step.entity,
              description: stepChanged
                ? "New step description"
                : undefined,
            },

            expectedPathVersion: PATH_VERSION,
            expectedStepVersion: STEP_VERSION,
          };

          const aggregateChanged =
            pathChanged || stepChanged;

          const invalidParentTimestamp =
            aggregateChanged &&
            Date.parse(pathUpdatedAt) >
              Date.parse(TIMESTAMP);

          const invalidStepTimestamp =
            stepChanged &&
            Date.parse(stepUpdatedAt) >
              Date.parse(TIMESTAMP);

          if (
            invalidParentTimestamp ||
            invalidStepTimestamp
          ) {
            expectError(
              () =>
                prepareGrowthPathStepMutation(
                  CONTEXT,
                  input,
                ),
              "INTEGRITY_ERROR",
            );

            return;
          }

          const result =
            prepareGrowthPathStepMutation(
              CONTEXT,
              input,
            );

          expect(result.changed)
            .toBe(aggregateChanged);

          expect(result.path.changed)
            .toBe(aggregateChanged);

          expect(result.step.changed)
            .toBe(stepChanged);

          expect(result.path.entity.version)
            .toBe(
              PATH_VERSION +
              Number(aggregateChanged),
            );

          expect(result.step.entity.version)
            .toBe(
              STEP_VERSION +
              Number(stepChanged),
            );

          expect(result.path.entity.updatedAt)
            .toBe(
              aggregateChanged
                ? TIMESTAMP
                : pathUpdatedAt,
            );

          expect(result.step.entity.updatedAt)
            .toBe(
              stepChanged
                ? TIMESTAMP
                : stepUpdatedAt,
            );

          expect(result.path.entity.createdAt)
            .toBe(CREATED_AT);

          expect(result.step.entity.createdAt)
            .toBe(CREATED_AT);

          if (aggregateChanged) {
            expect(result.path.document?.updatedAt)
              .toBe(TIMESTAMP);
          } else {
            expect(result.path.document).toBeNull();
          }

          if (stepChanged) {
            expect(result.step.document?.updatedAt)
              .toBe(TIMESTAMP);
          } else {
            expect(result.step.document).toBeNull();
          }
        },
      );
    },
  );
});

/* =========================================================
   Pending lifecycle timestamp validation
========================================================= */

describe("Prepared lifecycle timestamp boundaries", () => {
  const BEFORE_CREATION =
    "2026-12-16T07:00:00.000Z";

  const AFTER_MUTATION =
    "2026-12-16T14:00:00.000Z";

  it.each([
    BEFORE_CREATION,
    AFTER_MUTATION,
  ])(
    "rejects path archival at %s",
    (archivedAt) => {
      const input = createPathInput();

      expectError(
        () =>
          prepareGrowthPathMutation(
            CONTEXT,
            {
              ...input,
              candidate: {
                ...input.candidate,
                archivedAt,
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    BEFORE_CREATION,
    AFTER_MUTATION,
  ])(
    "rejects step archival at %s",
    (archivedAt) => {
      const input = createStepInput();

      expectError(
        () =>
          prepareGrowthPathStepMutation(
            CONTEXT,
            {
              ...input,
              stepCandidate: {
                ...input.stepCandidate,
                archivedAt,
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    BEFORE_CREATION,
    AFTER_MUTATION,
  ])(
    "rejects path activation at %s",
    (startedAt) => {
      const input = createPathInput();

      expectError(
        () =>
          prepareGrowthPathMutation(
            CONTEXT,
            {
              ...input,
              candidate: {
                ...input.candidate,
                status: "active",
                startedAt,
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    BEFORE_CREATION,
    AFTER_MUTATION,
  ])(
    "rejects step completion at %s",
    (completedAt) => {
      const input = createStepInput();

      expectError(
        () =>
          prepareGrowthPathStepMutation(
            CONTEXT,
            {
              ...input,
              stepCandidate: {
                ...input.stepCandidate,
                status: "completed",
                completedAt,
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Controlled metadata tampering fixtures
========================================================= */

const controlledMetadataCases = [
  {
    field: "id",
    value: "different-entity",
  },
  {
    field: "userId",
    value: "different-user",
  },
  {
    field: "schemaVersion",
    value: 2,
  },
  {
    field: "version",
    value: 99,
  },
  {
    field: "createdAt",
    value: "2026-12-16T07:00:00.000Z",
  },
  {
    field: "updatedAt",
    value: TIMESTAMP,
  },
] as const;

const candidateChangeCases = [
  {
    name: "unchanged domain values",
    description: "Existing description",
  },
  {
    name: "normalization-equivalent domain values",
    description: "  Existing description  ",
  },
  {
    name: "meaningfully changed domain values",
    description: "New description",
  },
] as const;

/* =========================================================
   Standalone controlled metadata protection
========================================================= */

describe("Standalone path controlled metadata protection", () => {
  describe.each(candidateChangeCases)(
    "$name",
    ({ description }) => {
      it.each(controlledMetadataCases)(
        "rejects candidate modification of $field",
        ({ field, value }) => {
          const loaded = loadPath(
            createPath({
              description: "Existing description",
            }),
          );

          const candidate = {
            ...structuredClone(loaded.entity),
            description,
            [field]: value,
          };

          const originalStored =
            structuredClone(loaded.entity);

          const originalCandidate =
            structuredClone(candidate);

          expectError(
            () =>
              prepareGrowthPathMutation(
                CONTEXT,
                {
                  loaded,
                  candidate,
                  expectedVersion: PATH_VERSION,
                },
              ),
            "INTEGRITY_ERROR",
          );

          expect(loaded.entity)
            .toStrictEqual(originalStored);

          expect(candidate)
            .toStrictEqual(originalCandidate);
        },
      );
    },
  );
});

/* =========================================================
   Aggregate controlled metadata protection
========================================================= */

describe("Aggregate controlled metadata protection", () => {
  describe.each([
    "parent",
    "step",
    "both",
  ] as const)(
    "%s metadata tampering",
    (target) => {
      describe.each(candidateChangeCases)(
        "$name",
        ({ description }) => {
          it.each(controlledMetadataCases)(
            "rejects candidate modification of $field",
            ({ field, value }) => {
              const path = loadPath(
                createPath({
                  description: "Existing description",
                }),
              );

              const step = loadStep(
                createStep({
                  description: "Existing description",
                }),
              );

              const pathCandidate = {
                ...structuredClone(path.entity),
                description,

                ...(
                  target === "parent" ||
                  target === "both"
                    ? { [field]: value }
                    : {}
                ),
              };

              const stepCandidate = {
                ...structuredClone(step.entity),
                description,

                ...(
                  target === "step" ||
                  target === "both"
                    ? { [field]: value }
                    : {}
                ),
              };

              const originalPath =
                structuredClone(path.entity);

              const originalStep =
                structuredClone(step.entity);

              const originalPathCandidate =
                structuredClone(pathCandidate);

              const originalStepCandidate =
                structuredClone(stepCandidate);

              expectError(
                () =>
                  prepareGrowthPathStepMutation(
                    CONTEXT,
                    {
                      path,
                      step,
                      pathCandidate,
                      stepCandidate,
                      expectedPathVersion: PATH_VERSION,
                      expectedStepVersion: STEP_VERSION,
                    },
                  ),
                "INTEGRITY_ERROR",
              );

              expect(path.entity)
                .toStrictEqual(originalPath);

              expect(step.entity)
                .toStrictEqual(originalStep);

              expect(pathCandidate)
                .toStrictEqual(originalPathCandidate);

              expect(stepCandidate)
                .toStrictEqual(originalStepCandidate);
            },
          );
        },
      );
    },
  );
});

/* =========================================================
   Immutable step parent protection
========================================================= */

describe("Prepared step parent identity protection", () => {
  describe.each(candidateChangeCases)(
    "$name",
    ({ description }) => {
      it.each([
        "different-path",
        "",
        "invalid/path",
      ])(
        "rejects reassignment to %j",
        (pathId) => {
          const path = loadPath();

          const step = loadStep(
            createStep({
              description: "Existing description",
            }),
          );

          expectError(
            () =>
              prepareGrowthPathStepMutation(
                CONTEXT,
                {
                  path,
                  step,

                  pathCandidate: {
                    ...path.entity,
                  },

                  stepCandidate: {
                    ...step.entity,
                    description,
                    pathId,
                  },

                  expectedPathVersion: PATH_VERSION,
                  expectedStepVersion: STEP_VERSION,
                },
              ),
            "INTEGRITY_ERROR",
          );
        },
      );
    },
  );
});

/* =========================================================
   Metadata and concurrency error precedence
========================================================= */

describe("Preparation metadata error precedence", () => {
  it.each(controlledMetadataCases)(
    "rejects standalone $field tampering before stale version",
    ({ field, value }) => {
      const input = createPathInput();

      expectError(
        () =>
          prepareGrowthPathMutation(
            CONTEXT,
            {
              ...input,

              candidate: {
                ...input.candidate,
                [field]: value,
              },

              expectedVersion: PATH_VERSION - 1,
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  describe.each([
    "parent",
    "step",
  ] as const)(
    "%s candidate",
    (target) => {
      it.each(controlledMetadataCases)(
        "rejects $field tampering before stale versions",
        ({ field, value }) => {
          const input = createStepInput();

          expectError(
            () =>
              prepareGrowthPathStepMutation(
                CONTEXT,
                {
                  ...input,

                  pathCandidate: {
                    ...input.pathCandidate,

                    ...(
                      target === "parent"
                        ? { [field]: value }
                        : {}
                    ),
                  },

                  stepCandidate: {
                    ...input.stepCandidate,

                    ...(
                      target === "step"
                        ? { [field]: value }
                        : {}
                    ),
                  },

                  expectedPathVersion: PATH_VERSION - 1,
                  expectedStepVersion: STEP_VERSION - 1,
                },
              ),
            "INTEGRITY_ERROR",
          );
        },
      );
    },
  );

  it("rejects stale standalone versions before domain validation", () => {
    const input = createPathInput();

    expectError(
      () =>
        prepareGrowthPathMutation(
          CONTEXT,
          {
            ...input,

            candidate: {
              ...input.candidate,
              title: "",
            },

            expectedVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  describe.each([
    "parent",
    "step",
    "both",
  ] as const)(
    "invalid %s domain values",
    (target) => {
      it.each([
        "parent",
        "step",
        "both",
      ] as const)(
        "rejects stale %s versions before domain validation",
        (staleTarget) => {
          const input = createStepInput();

          expectError(
            () =>
              prepareGrowthPathStepMutation(
                CONTEXT,
                {
                  ...input,

                  pathCandidate: {
                    ...input.pathCandidate,

                    ...(
                      target === "parent" ||
                      target === "both"
                        ? { title: "" }
                        : {}
                    ),
                  },

                  stepCandidate: {
                    ...input.stepCandidate,

                    ...(
                      target === "step" ||
                      target === "both"
                        ? { title: "" }
                        : {}
                    ),
                  },

                  expectedPathVersion:
                    staleTarget === "parent" ||
                    staleTarget === "both"
                      ? PATH_VERSION - 1
                      : PATH_VERSION,

                  expectedStepVersion:
                    staleTarget === "step" ||
                    staleTarget === "both"
                      ? STEP_VERSION - 1
                      : STEP_VERSION,
                },
              ),
            "VERSION_CONFLICT",
          );
        },
      );
    },
  );
});

/* =========================================================
   Successful trusted metadata resolution
========================================================= */

describe("Trusted prepared metadata resolution", () => {
  it("preserves standalone immutable metadata", () => {
    const input = createPathInput();

    const result = prepareGrowthPathMutation(
      CONTEXT,
      {
        ...input,

        candidate: {
          ...input.candidate,
          description: "  New description  ",
        },
      },
    );

    expect(result.entity).toMatchObject({
      id: PATH_ID,
      userId: USER_ID,
      schemaVersion: 1,
      createdAt: CREATED_AT,
      updatedAt: TIMESTAMP,
      version: PATH_VERSION + 1,
      description: "New description",
    });

    expect(result.document)
      .toStrictEqual(result.entity);
  });

  it("preserves immutable metadata for both aggregate entities", () => {
    const input = createStepInput();

    const result = prepareGrowthPathStepMutation(
      CONTEXT,
      {
        ...input,

        pathCandidate: {
          ...input.pathCandidate,
          description: "  New path description  ",
        },

        stepCandidate: {
          ...input.stepCandidate,
          description: "  New step description  ",
        },
      },
    );

    expect(result.path.entity).toMatchObject({
      id: PATH_ID,
      userId: USER_ID,
      schemaVersion: 1,
      createdAt: CREATED_AT,
      updatedAt: TIMESTAMP,
      version: PATH_VERSION + 1,
      description: "New path description",
    });

    expect(result.step.entity).toMatchObject({
      id: STEP_ID,
      userId: USER_ID,
      schemaVersion: 1,
      pathId: PATH_ID,
      createdAt: CREATED_AT,
      updatedAt: TIMESTAMP,
      version: STEP_VERSION + 1,
      description: "New step description",
    });

    expect(result.path.document)
      .toStrictEqual(result.path.entity);

    expect(result.step.document)
      .toStrictEqual(result.step.entity);
  });
});

/* =========================================================
   Step creation metadata boundaries
========================================================= */

describe("Step creation trusted metadata boundaries", () => {
  const MAX_VERSION = Number.MAX_SAFE_INTEGER;

  const invalidCreationMetadata = [
    {
      field: "id",
      value: "unexpected-step",
    },
    {
      field: "userId",
      value: "unexpected-user",
    },
    {
      field: "schemaVersion",
      value: 2,
    },
    {
      field: "version",
      value: 0,
    },
    {
      field: "version",
      value: 2,
    },
    {
      field: "version",
      value: MAX_VERSION,
    },
    {
      field: "createdAt",
      value: CREATED_AT,
    },
    {
      field: "updatedAt",
      value: UPDATED_AT,
    },
    {
      field: "createdAt",
      value: "2026-12-16T14:00:00.000Z",
    },
    {
      field: "updatedAt",
      value: "2026-12-16T14:00:00.000Z",
    },
  ] as const;

  describe.each([
    {
      name: "canonical candidate",
      description: "New step description",
    },
    {
      name: "normalizable candidate",
      description: "  New step description  ",
    },
  ])("$name", ({ description }) => {
    it.each(invalidCreationMetadata)(
      "rejects creation metadata $field = $value",
      ({ field, value }) => {
        const input = createCreationInput();

        const stepCandidate = {
          ...input.stepCandidate,
          description,
          [field]: value,
        };

        const originalCandidate =
          structuredClone(stepCandidate);

        const originalParent =
          structuredClone(input.path.entity);

        expectError(
          () =>
            prepareGrowthPathStepCreation(
              CONTEXT,
              {
                ...input,
                stepCandidate,
              },
            ),
          "INTEGRITY_ERROR",
        );

        expect(stepCandidate)
          .toStrictEqual(originalCandidate);

        expect(input.path.entity)
          .toStrictEqual(originalParent);
      },
    );
  });

  it.each(controlledMetadataCases)(
    "rejects parent metadata tampering during creation: $field",
    ({ field, value }) => {
      const input = createCreationInput();

      expectError(
        () =>
          prepareGrowthPathStepCreation(
            CONTEXT,
            {
              ...input,

              pathCandidate: {
                ...input.pathCandidate,
                [field]: value,
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Creation timestamp boundaries
========================================================= */

describe("Step creation timestamp boundaries", () => {
  const EARLIER_AT =
    "2026-12-16T11:00:00.000Z";

  const LATER_AT =
    "2026-12-16T14:00:00.000Z";

  it.each([
    UPDATED_AT,
    TIMESTAMP,
    LATER_AT,
  ])(
    "constructs trusted creation metadata at %s",
    (timestamp) => {
      const input = createCreationInput();

      const result = prepareGrowthPathStepCreation(
        {
          ...CONTEXT,
          timestamp,
        },
        {
          ...input,

          stepCandidate: {
            ...input.stepCandidate,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        },
      );

      expect(result.changed).toBe(true);

      expect(result.path.entity).toMatchObject({
        id: PATH_ID,
        userId: USER_ID,
        schemaVersion: 1,
        version: PATH_VERSION + 1,
        createdAt: CREATED_AT,
        updatedAt: timestamp,
      });

      expect(result.step.entity).toMatchObject({
        id: NEW_STEP_ID,
        userId: USER_ID,
        schemaVersion: 1,
        pathId: PATH_ID,
        version: 1,
        createdAt: timestamp,
        updatedAt: timestamp,
        status: "not-started",
      });

      expect(result.path.document)
        .toStrictEqual(result.path.entity);

      expect(result.step.document)
        .toStrictEqual(result.step.entity);
    },
  );

  it.each([
    CREATED_AT,
    EARLIER_AT,
  ])(
    "rejects creation before the parent update time: %s",
    (timestamp) => {
      const input = createCreationInput();

      expectError(
        () =>
          prepareGrowthPathStepCreation(
            {
              ...CONTEXT,
              timestamp,
            },
            {
              ...input,

              stepCandidate: {
                ...input.stepCandidate,
                createdAt: timestamp,
                updatedAt: timestamp,
              },
            },
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    "",
    "invalid",
    "2026-12-16",
    "2026-12-16T13:00:00",
  ])(
    "rejects malformed operation timestamp %j",
    (timestamp) => {
      const input = createCreationInput();

      expectError(
        () =>
          prepareGrowthPathStepCreation(
            {
              ...CONTEXT,
              timestamp,
            },
            input,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Creation version boundaries
========================================================= */

describe("Step creation version boundaries", () => {
  const MAX_VERSION = Number.MAX_SAFE_INTEGER;

  it.each([
    1,
    2,
    PATH_VERSION,
    MAX_VERSION - 2,
    MAX_VERSION - 1,
  ])(
    "advances parent version %s exactly once",
    (version) => {
      const input = createCreationInput();

      const path = loadPath(
        createPath({ version }),
      );

      const result = prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,
          path,

          pathCandidate: {
            ...path.entity,
            totalSteps: 2,
            eventSequence: 3,
          },

          expectedPathVersion: version,
        },
      );

      expect(result.changed).toBe(true);
      expect(result.path.changed).toBe(true);
      expect(result.step.changed).toBe(true);

      expect(result.path.entity.version)
        .toBe(version + 1);

      expect(result.step.entity.version)
        .toBe(1);

      expect(result.path.document.version)
        .toBe(version + 1);

      expect(result.step.document.version)
        .toBe(1);

      expect(path.entity.version)
        .toBe(version);
    },
  );

  it("rejects creation when the parent version is exhausted", () => {
    const input = createCreationInput();

    const path = loadPath(
      createPath({
        version: MAX_VERSION,
      }),
    );

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          {
            ...input,
            path,

            pathCandidate: {
              ...path.entity,
              totalSteps: 2,
              eventSequence: 3,
            },

            expectedPathVersion: MAX_VERSION,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    MAX_VERSION + 1,
  ])(
    "rejects invalid expected parent version %s",
    (expectedPathVersion) => {
      const input = createCreationInput();

      expectError(
        () =>
          prepareGrowthPathStepCreation(
            CONTEXT,
            {
              ...input,
              expectedPathVersion,
            },
          ),
        "VALIDATION_FAILED",
      );
    },
  );

  it.each([
    PATH_VERSION - 1,
    PATH_VERSION + 1,
    MAX_VERSION,
  ])(
    "rejects conflicting expected parent version %s",
    (expectedPathVersion) => {
      const input = createCreationInput();

      expectError(
        () =>
          prepareGrowthPathStepCreation(
            CONTEXT,
            {
              ...input,
              expectedPathVersion,
            },
          ),
        "VERSION_CONFLICT",
      );
    },
  );
});

/* =========================================================
   Canonical creation preparation
========================================================= */

describe("Canonical step creation preparation", () => {
  it.each([
    "title",
    "description",
    "notes",
  ] as const)(
    "normalizes step %s",
    (field) => {
      const input = createCreationInput();

      const result = prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,

          stepCandidate: {
            ...input.stepCandidate,
            [field]: "  New content  ",
          },
        },
      );

      expect(result.step.entity[field])
        .toBe("New content");

      expect(result.step.document[field])
        .toBe("New content");

      expect(result.step.entity.version)
        .toBe(1);
    },
  );

  it.each([
    "description",
    "notes",
    "targetCompletionDate",
    "completedAt",
    "archivedAt",
  ] as const)(
    "omits undefined step property %s",
    (field) => {
      const input = createCreationInput();

      const result = prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,

          stepCandidate: {
            ...input.stepCandidate,
            [field]: undefined,
          },
        },
      );

      expect(Object.hasOwn(result.step.entity, field))
        .toBe(false);

      expect(Object.hasOwn(result.step.document, field))
        .toBe(false);
    },
  );

  it.each([
    "description",
    "notes",
  ] as const)(
    "normalizes the accompanying parent %s",
    (field) => {
      const input = createCreationInput();

      const result = prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,

          pathCandidate: {
            ...input.pathCandidate,
            [field]: "  New parent content  ",
          },
        },
      );

      expect(result.path.entity[field])
        .toBe("New parent content");

      expect(result.path.document[field])
        .toBe("New parent content");
    },
  );

  it("preserves association ordering", () => {
    const input = createCreationInput();

    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      {
        ...input,

        stepCandidate: {
          ...input.stepCandidate,
          dependencyIds: ["step-4", "step-3"],
          skillIds: ["skill-2", "skill-1"],
          learningItemIds: ["learning-2", "learning-1"],
          practiceSessionIds: ["practice-2", "practice-1"],
        },
      },
    );

    expect(result.step.entity).toMatchObject({
      dependencyIds: ["step-4", "step-3"],
      skillIds: ["skill-2", "skill-1"],
      learningItemIds: ["learning-2", "learning-1"],
      practiceSessionIds: ["practice-2", "practice-1"],
    });
  });
});

/* =========================================================
   Creation preparation isolation
========================================================= */

describe("Step creation preparation isolation", () => {
  it("does not mutate normalized input candidates", () => {
    const input = createCreationInput();

    const pathCandidate = Object.freeze({
      ...input.pathCandidate,
      description: "  Parent description  ",
    });

    const stepCandidate = Object.freeze({
      ...input.stepCandidate,
      description: "  Step description  ",
    });

    const originalPath =
      structuredClone(pathCandidate);

    const originalStep =
      structuredClone(stepCandidate);

    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      {
        ...input,
        pathCandidate,
        stepCandidate,
      },
    );

    expect(pathCandidate)
      .toStrictEqual(originalPath);

    expect(stepCandidate)
      .toStrictEqual(originalStep);

    expect(result.path.entity.description)
      .toBe("Parent description");

    expect(result.step.entity.description)
      .toBe("Step description");
  });

  it("returns independent prepared entities and documents", () => {
    const input = createCreationInput();

    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      input,
    );

    expect(result.path.entity)
      .not.toBe(input.pathCandidate);

    expect(result.step.entity)
      .not.toBe(input.stepCandidate);

    expect(result.path.document)
      .not.toBe(result.path.entity);

    expect(result.step.document)
      .not.toBe(result.step.entity);

    expect(result.path.entity.skillIds)
      .not.toBe(input.pathCandidate.skillIds);

    expect(result.step.entity.skillIds)
      .not.toBe(input.stepCandidate.skillIds);
  });

  it("produces deterministic repeated preparation", () => {
    const input = createCreationInput();

    const original =
      prepareGrowthPathStepCreation(
        CONTEXT,
        input,
      );

    for (let index = 0; index < 20; index++) {
      const result =
        prepareGrowthPathStepCreation(
          CONTEXT,
          input,
        );

      expect(result)
        .toStrictEqual(original);

      expect(result)
        .not.toBe(original);

      expect(result.path.document)
        .not.toBe(original.path.document);

      expect(result.step.document)
        .not.toBe(original.step.document);
    }
  });
});

/* =========================================================
   Structural bypass regression harness
========================================================= */

const structuralPreparationTargets = [
  {
    name: "standalone path candidate",
    stored: false,

    execute: (
      transform: (value: GrowthPath) => GrowthPath,
    ) => {
      const input = createPathInput();

      return prepareGrowthPathMutation(
        CONTEXT,
        {
          ...input,
          candidate: transform(input.candidate),
        },
      );
    },
  },
  {
    name: "aggregate parent candidate",
    stored: false,

    execute: (
      transform: (value: GrowthPath) => GrowthPath,
    ) => {
      const input = createStepInput();

      return prepareGrowthPathStepMutation(
        CONTEXT,
        {
          ...input,
          pathCandidate: transform(
            input.pathCandidate,
          ),
        },
      );
    },
  },
  {
    name: "creation parent candidate",
    stored: false,

    execute: (
      transform: (value: GrowthPath) => GrowthPath,
    ) => {
      const input = createCreationInput();

      return prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,
          pathCandidate: transform(
            input.pathCandidate,
          ),
        },
      );
    },
  },
  {
    name: "standalone stored path",
    stored: true,

    execute: (
      transform: (value: GrowthPath) => GrowthPath,
    ) => {
      const input = createPathInput();

      return prepareGrowthPathMutation(
        CONTEXT,
        {
          ...input,

          loaded: {
            ...input.loaded,

            entity: transform(
              input.loaded.entity,
            ) as GrowthLoadedPath["entity"],
          },
        },
      );
    },
  },
  {
    name: "aggregate stored parent",
    stored: true,

    execute: (
      transform: (value: GrowthPath) => GrowthPath,
    ) => {
      const input = createStepInput();

      return prepareGrowthPathStepMutation(
        CONTEXT,
        {
          ...input,

          path: {
            ...input.path,

            entity: transform(
              input.path.entity,
            ) as GrowthLoadedPath["entity"],
          },
        },
      );
    },
  },
  {
    name: "creation stored parent",
    stored: true,

    execute: (
      transform: (value: GrowthPath) => GrowthPath,
    ) => {
      const input = createCreationInput();

      return prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,

          path: {
            ...input.path,

            entity: transform(
              input.path.entity,
            ) as GrowthLoadedPath["entity"],
          },
        },
      );
    },
  },
] as const;

const structuralStepPreparationTargets = [
  {
    name: "existing step candidate",
    stored: false,

    execute: (
      transform: (
        value: GrowthPathStep,
      ) => GrowthPathStep,
    ) => {
      const input = createStepInput();

      return prepareGrowthPathStepMutation(
        CONTEXT,
        {
          ...input,

          stepCandidate: transform(
            input.stepCandidate,
          ),
        },
      );
    },
  },
  {
    name: "new step candidate",
    stored: false,

    execute: (
      transform: (
        value: GrowthPathStep,
      ) => GrowthPathStep,
    ) => {
      const input = createCreationInput();

      return prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,

          stepCandidate: transform(
            input.stepCandidate,
          ),
        },
      );
    },
  },
  {
    name: "stored step",
    stored: true,

    execute: (
      transform: (
        value: GrowthPathStep,
      ) => GrowthPathStep,
    ) => {
      const input = createStepInput();

      return prepareGrowthPathStepMutation(
        CONTEXT,
        {
          ...input,

          step: {
            ...input.step,

            entity: transform(
              input.step.entity,
            ) as GrowthLoadedPathStep["entity"],
          },
        },
      );
    },
  },
] as const;

/* =========================================================
   Reusable structural corruption fixtures
========================================================= */

function installStructuralGetter<T extends object>(
  value: T,
  field: string,
  enumerable: boolean,
  getter: () => unknown,
): T {
  const document = { ...value };

  Object.defineProperty(
    document,
    field,
    {
      enumerable,
      configurable: true,
      get: getter,
    },
  );

  return document;
}

function installHiddenProperty<T extends object>(
  value: T,
): T {
  const document = { ...value };

  Object.defineProperty(
    document,
    "hiddenField",
    {
      enumerable: false,
      value: "unexpected",
    },
  );

  return document;
}

function installCircularProperty<T extends object>(
  value: T,
): T {
  const document = {
    ...value,
    circular: undefined as unknown,
  };

  document.circular = document;

  return document;
}

/* =========================================================
   Path preparation accessor protection
========================================================= */

describe.each(structuralPreparationTargets)(
  "$name structural bypass protection",
  ({ execute, stored }) => {
    const code = stored
      ? "INTEGRITY_ERROR"
      : "VALIDATION_FAILED";

    describe.each([
      true,
      false,
    ])(
      "enumerable accessor %s",
      (enumerable) => {
        it.each([
          "id",
          "userId",
          "schemaVersion",
          "version",
          "createdAt",
          "updatedAt",
          "archivedAt",
          "startedAt",
          "completedAt",
          "status",
          "title",
          "description",
        ])(
          "rejects %s without executing the getter",
          (field) => {
            const getter = vi.fn(() => {
              throw new Error(
                "Unexpected getter execution.",
              );
            });

            expectError(
              () =>
                execute((value) =>
                  installStructuralGetter(
                    value,
                    field,
                    enumerable,
                    getter,
                  ),
                ),
              code,
            );

            expect(getter)
              .not.toHaveBeenCalled();
          },
        );
      },
    );

    it("rejects hidden properties", () => {
      expectError(
        () => execute(installHiddenProperty),
        code,
      );
    });

    it("rejects circular properties", () => {
      expectError(
        () => execute(installCircularProperty),
        code,
      );
    });

    it("rejects root proxies without executing traps", () => {
      const get = vi.fn(() => {
        throw new Error("Unexpected get trap.");
      });

      const ownKeys = vi.fn(() => {
        throw new Error("Unexpected ownKeys trap.");
      });

      expectError(
        () =>
          execute((value) =>
            new Proxy(
              value,
              {
                get,
                ownKeys,
              },
            ),
          ),
        code,
      );

      expect(get).not.toHaveBeenCalled();
      expect(ownKeys).not.toHaveBeenCalled();
    });

    it("rejects nested array accessors without execution", () => {
      const getter = vi.fn(() => {
        throw new Error(
          "Unexpected array getter execution.",
        );
      });

      expectError(
        () =>
          execute((value) => {
            const skillIds = ["skill-1"];

            Object.defineProperty(
              skillIds,
              "0",
              {
                enumerable: true,
                get: getter,
              },
            );

            return {
              ...value,
              skillIds,
            };
          }),
        code,
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects unsupported array properties", () => {
      expectError(
        () =>
          execute((value) => {
            const skillIds = ["skill-1"];

            Object.defineProperty(
              skillIds,
              "unexpected",
              {
                enumerable: true,
                value: "content",
              },
            );

            return {
              ...value,
              skillIds,
            };
          }),
        code,
      );
    });

    it("rejects unsupported nested objects", () => {
      expectError(
        () =>
          execute((value) => ({
            ...value,
            unexpected: new Map(),
          })),
        code,
      );
    });

    it("rejects symbol properties", () => {
      expectError(
        () =>
          execute((value) => ({
            ...value,
            [Symbol("unexpected")]: "content",
          })),
        code,
      );
    });
  },
);

/* =========================================================
   Step preparation accessor protection
========================================================= */

describe.each(structuralStepPreparationTargets)(
  "$name structural bypass protection",
  ({ execute, stored }) => {
    const code = stored
      ? "INTEGRITY_ERROR"
      : "VALIDATION_FAILED";

    describe.each([
      true,
      false,
    ])(
      "enumerable accessor %s",
      (enumerable) => {
        it.each([
          "id",
          "userId",
          "schemaVersion",
          "version",
          "createdAt",
          "updatedAt",
          "pathId",
          "archivedAt",
          "completedAt",
          "status",
          "title",
          "description",
          "order",
        ])(
          "rejects %s without executing the getter",
          (field) => {
            const getter = vi.fn(() => {
              throw new Error(
                "Unexpected getter execution.",
              );
            });

            expectError(
              () =>
                execute((value) =>
                  installStructuralGetter(
                    value,
                    field,
                    enumerable,
                    getter,
                  ),
                ),
              code,
            );

            expect(getter)
              .not.toHaveBeenCalled();
          },
        );
      },
    );

    it("rejects hidden properties", () => {
      expectError(
        () => execute(installHiddenProperty),
        code,
      );
    });

    it("rejects circular properties", () => {
      expectError(
        () => execute(installCircularProperty),
        code,
      );
    });

    it("rejects root proxies without executing traps", () => {
      const get = vi.fn(() => {
        throw new Error("Unexpected get trap.");
      });

      const ownKeys = vi.fn(() => {
        throw new Error("Unexpected ownKeys trap.");
      });

      expectError(
        () =>
          execute((value) =>
            new Proxy(
              value,
              {
                get,
                ownKeys,
              },
            ),
          ),
        code,
      );

      expect(get).not.toHaveBeenCalled();
      expect(ownKeys).not.toHaveBeenCalled();
    });

    it("rejects dependency array accessors without execution", () => {
      const getter = vi.fn(() => {
        throw new Error(
          "Unexpected dependency getter execution.",
        );
      });

      expectError(
        () =>
          execute((value) => {
            const dependencyIds = ["step-3"];

            Object.defineProperty(
              dependencyIds,
              "0",
              {
                enumerable: true,
                get: getter,
              },
            );

            return {
              ...value,
              dependencyIds,
            };
          }),
        code,
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects unsupported dependency array properties", () => {
      expectError(
        () =>
          execute((value) => {
            const dependencyIds = ["step-3"];

            Object.defineProperty(
              dependencyIds,
              "unexpected",
              {
                enumerable: true,
                value: "content",
              },
            );

            return {
              ...value,
              dependencyIds,
            };
          }),
        code,
      );
    });

    it("rejects unsupported nested objects", () => {
      expectError(
        () =>
          execute((value) => ({
            ...value,
            unexpected: new Map(),
          })),
        code,
      );
    });

    it("rejects symbol properties", () => {
      expectError(
        () =>
          execute((value) => ({
            ...value,
            [Symbol("unexpected")]: "content",
          })),
        code,
      );
    });
  },
);

/* =========================================================
   Reference preparation regression harness
========================================================= */

type ReferenceTransform = (
  reference: DocumentReference,
) => DocumentReference;

const referencePreparationTargets = [
  {
    name: "standalone path",
    collection: COLLECTIONS.GROWTH_PATHS,
    otherCollection: COLLECTIONS.GROWTH_PATH_STEPS,

    execute: (
      transform: ReferenceTransform,
      changed: boolean,
      stale: boolean,
    ) => {
      const input = createPathInput();

      if (changed) {
        input.candidate.description =
          "Updated path description.";
      }

      return prepareGrowthPathMutation(
        CONTEXT,
        {
          ...input,

          loaded: {
            ...input.loaded,
            reference: transform(
              input.loaded.reference,
            ),
          },

          expectedVersion: stale
            ? PATH_VERSION - 1
            : PATH_VERSION,
        },
      );
    },
  },
  {
    name: "existing step parent",
    collection: COLLECTIONS.GROWTH_PATHS,
    otherCollection: COLLECTIONS.GROWTH_PATH_STEPS,

    execute: (
      transform: ReferenceTransform,
      changed: boolean,
      stale: boolean,
    ) => {
      const input = createStepInput();

      if (changed) {
        input.stepCandidate.description =
          "Updated step description.";
      }

      return prepareGrowthPathStepMutation(
        CONTEXT,
        {
          ...input,

          path: {
            ...input.path,
            reference: transform(
              input.path.reference,
            ),
          },

          expectedPathVersion: stale
            ? PATH_VERSION - 1
            : PATH_VERSION,
        },
      );
    },
  },
  {
    name: "existing step",
    collection: COLLECTIONS.GROWTH_PATH_STEPS,
    otherCollection: COLLECTIONS.GROWTH_PATHS,

    execute: (
      transform: ReferenceTransform,
      changed: boolean,
      stale: boolean,
    ) => {
      const input = createStepInput();

      if (changed) {
        input.stepCandidate.description =
          "Updated step description.";
      }

      return prepareGrowthPathStepMutation(
        CONTEXT,
        {
          ...input,

          step: {
            ...input.step,
            reference: transform(
              input.step.reference,
            ),
          },

          expectedStepVersion: stale
            ? STEP_VERSION - 1
            : STEP_VERSION,
        },
      );
    },
  },
  {
    name: "step creation parent",
    collection: COLLECTIONS.GROWTH_PATHS,
    otherCollection: COLLECTIONS.GROWTH_PATH_STEPS,

    execute: (
      transform: ReferenceTransform,
      changed: boolean,
      stale: boolean,
    ) => {
      const input = createCreationInput();

      if (changed) {
        input.pathCandidate.description =
          "Updated parent description.";
      }

      return prepareGrowthPathStepCreation(
        CONTEXT,
        {
          ...input,

          path: {
            ...input.path,
            reference: transform(
              input.path.reference,
            ),
          },

          expectedPathVersion: stale
            ? PATH_VERSION - 1
            : PATH_VERSION,
        },
      );
    },
  },
] as const;

/* =========================================================
   Reference fixture construction
========================================================= */

function replacePreparationReference(
  reference: DocumentReference,
  overrides: {
    id?: unknown;
    path?: unknown;
  },
): DocumentReference {
  return {
    id: reference.id,
    path: reference.path,
    ...overrides,
  } as DocumentReference;
}

/* =========================================================
   Reference identity bypass protection
========================================================= */

describe.each(referencePreparationTargets)(
  "$name reference bypass protection",
  ({
    execute,
    collection,
    otherCollection,
  }) => {
    const invalidReferences: {
      name: string;
      transform: ReferenceTransform;
    }[] = [
      {
        name: "different owner",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: growthDocumentPathString(
                "another-user",
                collection,
                reference.id,
              ),
            },
          ),
      },
      {
        name: "different collection",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: growthDocumentPathString(
                USER_ID,
                otherCollection,
                reference.id,
              ),
            },
          ),
      },
      {
        name: "different reference ID",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              id: "another-entity",
            },
          ),
      },
      {
        name: "different path document ID",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: growthDocumentPathString(
                USER_ID,
                collection,
                "another-entity",
              ),
            },
          ),
      },
      {
        name: "missing reference",

        transform: () =>
          undefined as unknown as DocumentReference,
      },
      {
        name: "null reference",

        transform: () =>
          null as unknown as DocumentReference,
      },
      {
        name: "empty reference object",

        transform: () =>
          ({}) as DocumentReference,
      },
      {
        name: "missing reference ID",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              id: undefined,
            },
          ),
      },
      {
        name: "missing reference path",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: undefined,
            },
          ),
      },
      {
        name: "empty reference path",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: "",
            },
          ),
      },
      {
        name: "additional path segments",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path:
                `${reference.path}/nested/document`,
            },
          ),
      },
      {
        name: "leading path separator",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: `/${reference.path}`,
            },
          ),
      },
      {
        name: "trailing path separator",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: `${reference.path}/`,
            },
          ),
      },
      {
        name: "trailing path whitespace",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: `${reference.path} `,
            },
          ),
      },
      {
        name: "incorrect path type",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              path: 123,
            },
          ),
      },
      {
        name: "incorrect reference ID type",

        transform: (reference) =>
          replacePreparationReference(
            reference,
            {
              id: 123,
            },
          ),
      },
    ];

    describe.each([
      {
        name: "baseline candidate",
        changed: false,
        stale: false,
      },
      {
        name: "meaningful descriptive change",
        changed: true,
        stale: false,
      },
      {
        name: "stale expected version",
        changed: true,
        stale: true,
      },
    ])(
      "$name",
      ({ changed, stale }) => {
        it.each(invalidReferences)(
          "rejects $name",
          ({ transform }) => {
            expectError(
              () =>
                execute(
                  transform,
                  changed,
                  stale,
                ),
              "INTEGRITY_ERROR",
            );
          },
        );
      },
    );

    /* =====================================================
       Valid reference controls
    ===================================================== */

    it.each([
      false,
      true,
    ])(
      "accepts canonical reference with additional change %s",
      (changed) => {
        expect(() =>
          execute(
            (reference) => reference,
            changed,
            false,
          ),
        ).not.toThrow();
      },
    );

    it.each([
      false,
      true,
    ])(
      "accepts equivalent reference fixture with additional change %s",
      (changed) => {
        expect(() =>
          execute(
            (reference) =>
              replacePreparationReference(
                reference,
                {},
              ),
            changed,
            false,
          ),
        ).not.toThrow();
      },
    );

    it("accepts frozen canonical reference fixtures", () => {
      expect(() =>
        execute(
          (reference) =>
            Object.freeze(
              replacePreparationReference(
                reference,
                {},
              ),
            ),
          true,
          false,
        ),
      ).not.toThrow();
    });

    it.each([
      false,
      true,
    ])(
      "preserves version conflict with additional change %s",
      (changed) => {
        expectError(
          () =>
            execute(
              (reference) => reference,
              changed,
              true,
            ),
          "VERSION_CONFLICT",
        );
      },
    );
  },
);


/* =========================================================
   Canonical stored parent creation integrity
========================================================= */

describe("Canonical stored parent creation integrity", () => {
  const corruptions: ReadonlyArray<{
    readonly name: string;
    readonly overrides: Record<string, unknown>;
  }> = [
    {
      name: "noncanonical title whitespace",
      overrides: {
        title: "  Learn TypeScript  ",
      },
    },
    {
      name: "incorrect normalized title",
      overrides: {
        normalizedTitle: "incorrect normalized title",
      },
    },
    {
      name: "empty title",
      overrides: {
        title: "",
      },
    },
    {
      name: "invalid lifecycle status",
      overrides: {
        status: "invalid-status",
      },
    },
    {
      name: "invalid favorite value",
      overrides: {
        favorite: "true",
      },
    },
    {
      name: "negative total step count",
      overrides: {
        totalSteps: -1,
      },
    },
    {
      name: "negative completed step count",
      overrides: {
        completedSteps: -1,
      },
    },
    {
      name: "invalid event sequence",
      overrides: {
        eventSequence: 0,
      },
    },
    {
      name: "noncanonical description",
      overrides: {
        description: "  Existing description  ",
      },
    },
    {
      name: "undefined optional property",
      overrides: {
        description: undefined,
      },
    },
    {
      name: "unexpected persisted property",
      overrides: {
        unexpectedProperty: true,
      },
    },
    {
      name: "invalid skill association structure",
      overrides: {
        skillIds: "skill-1",
      },
    },
  ];

  it.each(corruptions)(
    "rejects $name even when the candidate repairs it",
    ({ overrides }) => {
      const input = createCreationInput();

      const corrupted = {
        ...input.path.entity,
        ...overrides,
      } as GrowthLoadedPath["entity"];

      const invalidInput = {
        ...input,

        path: {
          ...input.path,
          entity: corrupted,
        },
      };

      const before = structuredClone(corrupted);

      expectError(
        () =>
          prepareGrowthPathStepCreation(
            CONTEXT,
            invalidInput,
          ),
        "INTEGRITY_ERROR",
      );

      expect(corrupted).toStrictEqual(before);
    },
  );

  it("accepts a canonical stored parent", () => {
    const input = createCreationInput();

    const before = structuredClone(
      input.path.entity,
    );

    const result = prepareGrowthPathStepCreation(
      CONTEXT,
      input,
    );

    expect(result.changed).toBe(true);

    expect(result.path.entity.version)
      .toBe(PATH_VERSION + 1);

    expect(result.step.entity.version)
      .toBe(1);

    expect(result.path.entity.totalSteps)
      .toBe(2);

    expect(result.path.entity.eventSequence)
      .toBe(3);

    expect(input.path.entity)
      .toStrictEqual(before);
  });
});
