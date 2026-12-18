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

import {
  growthCreatePathPayloadSchema,
  growthCreatePathStepPayloadSchema,
  growthPathChangesSchema,
  growthPathStepChangesSchema,
} from "@/lib/validation/growth/pathMutations";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import type {
  GrowthLoadedPath,
  GrowthLoadedPathStep,
} from "./pathPersistence";

import {
  createGrowthPathCandidate,
  createGrowthPathStepCandidate,
  createGrowthPathUpdateCandidate,
  createGrowthPathStepUpdateCandidate,
} from "./pathCandidates";

import {
  prepareGrowthPathMutation,
  prepareGrowthPathStepMutation,
  prepareGrowthPathStepCreation,
} from "./pathMutationPreparation";

/* =========================================================
   Canonical fixtures
========================================================= */

const USER_ID = "user-001";
const PATH_ID = "path-001";
const STEP_ID = "step-001";
const NEW_STEP_ID = "step-002";

const PATH_VERSION = 7;
const STEP_VERSION = 3;

const CREATED_AT =
  "2026-12-16T08:00:00.000Z";

const UPDATED_AT =
  "2026-12-16T12:00:00.000Z";

const TIMESTAMP =
  "2026-12-17T13:00:00.000Z";

const CREATION_CONTEXT = Object.freeze({
  userId: USER_ID,
  timestamp: CREATED_AT,
});

const CONTEXT = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

function createStoredPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    ...createGrowthPathCandidate(
      CREATION_CONTEXT,
      {
        entityId: PATH_ID,

        payload: growthCreatePathPayloadSchema.parse({
          title: "Learn TypeScript",
          description: "Original description",
          notes: "Original notes",
          favorite: true,
          organization: {
            kind: "domain",
            id: "domain-001",
          },
          targetCompletionDate: "2027-03-01",
          tagIds: ["tag-001"],
          skillIds: ["skill-001"],
        }),
      },
    ),

    version: PATH_VERSION,
    updatedAt: UPDATED_AT,
    totalSteps: 1,
    eventSequence: 2,

    ...overrides,
  };
}

function createStoredStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    ...createGrowthPathStepCandidate(
      CREATION_CONTEXT,
      {
        entityId: STEP_ID,
        pathId: PATH_ID,
        order: 0,

        payload:
          growthCreatePathStepPayloadSchema.parse({
            pathId: PATH_ID,
            expectedPathVersion: 1,
            title: "Study TypeScript",
            description: "Original description",
            notes: "Original notes",
            targetCompletionDate: "2027-02-01",
            skillIds: ["skill-001"],
            learningItemIds: ["learning-001"],
            practiceSessionIds: ["practice-001"],
          }),
      },
    ),

    version: STEP_VERSION,
    updatedAt: UPDATED_AT,

    ...overrides,
  };
}

function loadPath(
  entity = createStoredPath(),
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
  entity = createStoredStep(),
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

function createPathInput(
  changes: Record<string, unknown>,
  stored = createStoredPath(),
) {
  const loaded = loadPath(stored);

  return {
    loaded,

    candidate: createGrowthPathUpdateCandidate(
      loaded.entity,
      growthPathChangesSchema.parse(changes),
    ),

    expectedVersion: loaded.entity.version,
  };
}

function createStepInput(
  changes: Record<string, unknown>,
  storedPath = createStoredPath(),
  storedStep = createStoredStep(),
) {
  const path = loadPath(storedPath);
  const step = loadStep(storedStep);

  return {
    path,
    step,

    pathCandidate: structuredClone(path.entity),

    stepCandidate:
      createGrowthPathStepUpdateCandidate(
        step.entity,
        growthPathStepChangesSchema.parse(changes),
      ),

    expectedPathVersion: path.entity.version,
    expectedStepVersion: step.entity.version,
  };
}

function createStepCreationInput(
  overrides: Record<string, unknown> = {},
) {
  const path = loadPath();

  const stepCandidate =
    createGrowthPathStepCandidate(
      CONTEXT,
      {
        entityId: NEW_STEP_ID,
        pathId: PATH_ID,
        order: 1,

        payload:
          growthCreatePathStepPayloadSchema.parse({
            pathId: PATH_ID,
            expectedPathVersion: PATH_VERSION,
            title: "Practice TypeScript",
            ...overrides,
          }),
      },
    );

  return {
    path,

    pathCandidate: {
      ...structuredClone(path.entity),
      totalSteps: 2,
      eventSequence: 3,
    },

    stepId: NEW_STEP_ID,
    stepCandidate,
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
   Standalone path candidate preparation
========================================================= */

describe("Path candidate preparation compatibility", () => {
  it.each([
    ["title", "Advanced TypeScript"],
    ["description", "Updated description"],
    ["notes", "Updated notes"],
    ["favorite", false],
    ["targetCompletionDate", "2027-06-01"],
    ["tagIds", ["tag-002"]],
    ["skillIds", ["skill-002"]],
    [
      "organization",
      {
        kind: "domain",
        id: "domain-002",
      },
    ],
  ] as const)(
    "prepares meaningful %s changes",
    (field, value) => {
      const input = createPathInput({
        [field]: value,
      });

      const result = prepareGrowthPathMutation(
        CONTEXT,
        input,
      );

      expect(result.changed).toBe(true);

      expect(result.entity[field]).toStrictEqual(
        value,
      );

      expect(result.entity.version).toBe(
        PATH_VERSION + 1,
      );

      expect(result.entity.updatedAt).toBe(
        TIMESTAMP,
      );

      expect(result.document).toStrictEqual(
        result.entity,
      );

      expect(
        parseCanonicalGrowthDocument(
          result.document,
          growthPathSchema,
        ),
      ).toStrictEqual(result.entity);
    },
  );

  it.each([
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
  ] as const)(
    "prepares explicit removal of %s",
    (field) => {
      const result = prepareGrowthPathMutation(
        CONTEXT,
        createPathInput({
          [field]: null,
        }),
      );

      expect(result.changed).toBe(true);

      expect(result.entity).not.toHaveProperty(
        field,
      );

      expect(result.document).not.toHaveProperty(
        field,
      );

      expect(result.entity.version).toBe(
        PATH_VERSION + 1,
      );
    },
  );

  it.each([
    "title",
    "description",
    "notes",
    "favorite",
    "organization",
    "targetCompletionDate",
    "tagIds",
    "skillIds",
  ] as const)(
    "preserves version for identical %s",
    (field) => {
      const stored = createStoredPath();

      const result = prepareGrowthPathMutation(
        CONTEXT,
        createPathInput(
          {
            [field]: stored[field],
          },
          stored,
        ),
      );

      expect(result).toStrictEqual({
        entity: stored,
        changed: false,
        document: null,
      });
    },
  );

  it("preserves progress and historical sequencing", () => {
    const stored = createStoredPath({
      status: "active",
      startedAt: CREATED_AT,
      totalSteps: 4,
      completedSteps: 2,
      progressBasisPoints: 5000,
      eventSequence: 9,
    });

    const result = prepareGrowthPathMutation(
      CONTEXT,
      createPathInput(
        {
          notes: "Updated notes",
        },
        stored,
      ),
    );

    expect(result.entity).toMatchObject({
      status: "active",
      startedAt: CREATED_AT,
      totalSteps: 4,
      completedSteps: 2,
      progressBasisPoints: 5000,
      eventSequence: 9,
      version: PATH_VERSION + 1,
    });
  });

  it.each([false, true])(
    "rejects stale versions when changed=%s",
    (changed) => {
      const input = createPathInput({
        favorite: changed ? false : true,
      });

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
    },
  );

  it("does not mutate construction or preparation inputs", () => {
    const input = createPathInput({
      title: "Updated title",
      tagIds: ["tag-002"],
      description: null,
    });

    const originalStored =
      structuredClone(input.loaded.entity);

    const originalCandidate =
      structuredClone(input.candidate);

    prepareGrowthPathMutation(CONTEXT, input);

    expect(input.loaded.entity).toStrictEqual(
      originalStored,
    );

    expect(input.candidate).toStrictEqual(
      originalCandidate,
    );
  });
});

/* =========================================================
   Existing step candidate preparation
========================================================= */

describe("Step candidate preparation compatibility", () => {
  it.each([
    ["title", "Advanced TypeScript"],
    ["description", "Updated description"],
    ["notes", "Updated notes"],
    ["targetCompletionDate", "2027-06-01"],
    ["skillIds", ["skill-002"]],
    ["learningItemIds", ["learning-002"]],
    ["practiceSessionIds", ["practice-002"]],
  ] as const)(
    "prepares coordinated %s changes",
    (field, value) => {
      const input = createStepInput({
        [field]: value,
      });

      const result =
        prepareGrowthPathStepMutation(
          CONTEXT,
          input,
        );

      expect(result.changed).toBe(true);
      expect(result.path.changed).toBe(true);
      expect(result.step.changed).toBe(true);

      expect(result.path.entity.version).toBe(
        PATH_VERSION + 1,
      );

      expect(result.step.entity.version).toBe(
        STEP_VERSION + 1,
      );

      expect(result.step.entity[field]).toStrictEqual(
        value,
      );

      expect(result.path.entity.updatedAt).toBe(
        TIMESTAMP,
      );

      expect(result.step.entity.updatedAt).toBe(
        TIMESTAMP,
      );

      expect(
        parseCanonicalGrowthDocument(
          result.path.document,
          growthPathSchema,
        ),
      ).toStrictEqual(result.path.entity);

      expect(
        parseCanonicalGrowthDocument(
          result.step.document,
          growthPathStepSchema,
        ),
      ).toStrictEqual(result.step.entity);
    },
  );

  it.each([
    "description",
    "notes",
    "targetCompletionDate",
  ] as const)(
    "prepares explicit removal of %s",
    (field) => {
      const result =
        prepareGrowthPathStepMutation(
          CONTEXT,
          createStepInput({
            [field]: null,
          }),
        );

      expect(result.changed).toBe(true);

      expect(result.step.entity).not.toHaveProperty(
        field,
      );

      expect(result.step.document).not.toHaveProperty(
        field,
      );

      expect(result.path.entity.version).toBe(
        PATH_VERSION + 1,
      );

      expect(result.step.entity.version).toBe(
        STEP_VERSION + 1,
      );
    },
  );

  it.each([
    "title",
    "description",
    "notes",
    "targetCompletionDate",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "preserves both versions for identical %s",
    (field) => {
      const storedPath = createStoredPath();
      const storedStep = createStoredStep();

      const result =
        prepareGrowthPathStepMutation(
          CONTEXT,
          createStepInput(
            {
              [field]: storedStep[field],
            },
            storedPath,
            storedStep,
          ),
        );

      expect(result).toStrictEqual({
        changed: false,

        path: {
          entity: storedPath,
          changed: false,
          document: null,
        },

        step: {
          entity: storedStep,
          changed: false,
          document: null,
        },
      });
    },
  );

  it("preserves parent domain fields during ordinary step edits", () => {
    const input = createStepInput({
      notes: "Updated notes",
    });

    const result =
      prepareGrowthPathStepMutation(
        CONTEXT,
        input,
      );

    expect(result.path.entity).toStrictEqual({
      ...input.path.entity,
      version: PATH_VERSION + 1,
      updatedAt: TIMESTAMP,
    });
  });

  it("preserves step lifecycle and aggregate relationships", () => {
    const storedPath = createStoredPath({
      status: "active",
      startedAt: CREATED_AT,
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
      eventSequence: 5,
    });

    const storedStep = createStoredStep({
      status: "completed",
      completedAt: UPDATED_AT,
      order: 1,
      dependencyIds: ["another-step"],
    });

    const result =
      prepareGrowthPathStepMutation(
        CONTEXT,
        createStepInput(
          {
            notes: "Updated notes",
          },
          storedPath,
          storedStep,
        ),
      );

    expect(result.path.entity).toStrictEqual({
      ...storedPath,
      version: PATH_VERSION + 1,
      updatedAt: TIMESTAMP,
    });

    expect(result.step.entity).toStrictEqual({
      ...storedStep,
      notes: "Updated notes",
      version: STEP_VERSION + 1,
      updatedAt: TIMESTAMP,
    });
  });

  it.each([
    "expectedPathVersion",
    "expectedStepVersion",
  ] as const)(
    "rejects stale %s for meaningful edits",
    (field) => {
      const input = createStepInput({
        title: "Updated title",
      });

      expectError(
        () =>
          prepareGrowthPathStepMutation(
            CONTEXT,
            {
              ...input,
              [field]: input[field] - 1,
            },
          ),
        "VERSION_CONFLICT",
      );
    },
  );

  it.each([
    "expectedPathVersion",
    "expectedStepVersion",
  ] as const)(
    "rejects stale %s for no-op edits",
    (field) => {
      const input = createStepInput({
        title: "Study TypeScript",
      });

      expectError(
        () =>
          prepareGrowthPathStepMutation(
            CONTEXT,
            {
              ...input,
              [field]: input[field] - 1,
            },
          ),
        "VERSION_CONFLICT",
      );
    },
  );

  it("does not mutate coordinated inputs", () => {
    const input = createStepInput({
      notes: "Updated notes",
      skillIds: ["skill-002"],
    });

    const original = {
      path: structuredClone(input.path.entity),
      step: structuredClone(input.step.entity),

      pathCandidate:
        structuredClone(input.pathCandidate),

      stepCandidate:
        structuredClone(input.stepCandidate),
    };

    prepareGrowthPathStepMutation(
      CONTEXT,
      input,
    );

    expect(input.path.entity).toStrictEqual(
      original.path,
    );

    expect(input.step.entity).toStrictEqual(
      original.step,
    );

    expect(input.pathCandidate).toStrictEqual(
      original.pathCandidate,
    );

    expect(input.stepCandidate).toStrictEqual(
      original.stepCandidate,
    );
  });
});

/* =========================================================
   New step candidate preparation
========================================================= */

describe("Step creation candidate preparation compatibility", () => {
  it("prepares canonical parent and step documents", () => {
    const result =
      prepareGrowthPathStepCreation(
        CONTEXT,
        createStepCreationInput(),
      );

    expect(result.changed).toBe(true);
    expect(result.path.changed).toBe(true);
    expect(result.step.changed).toBe(true);

    expect(
      parseCanonicalGrowthDocument(
        result.path.document,
        growthPathSchema,
      ),
    ).toStrictEqual(result.path.entity);

    expect(
      parseCanonicalGrowthDocument(
        result.step.document,
        growthPathStepSchema,
      ),
    ).toStrictEqual(result.step.entity);
  });

  it("preserves trusted initial step metadata", () => {
    const result =
      prepareGrowthPathStepCreation(
        CONTEXT,
        createStepCreationInput(),
      );

    expect(result.step.entity).toMatchObject({
      id: NEW_STEP_ID,
      userId: USER_ID,
      pathId: PATH_ID,
      schemaVersion: 1,
      version: 1,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      order: 1,
      status: "not-started",
    });
  });

  it("advances the parent version exactly once", () => {
    const result =
      prepareGrowthPathStepCreation(
        CONTEXT,
        createStepCreationInput(),
      );

    expect(result.path.entity.version).toBe(
      PATH_VERSION + 1,
    );

    expect(result.path.entity.updatedAt).toBe(
      TIMESTAMP,
    );
  });

  it("preserves the supplied parent projection", () => {
    const result =
      prepareGrowthPathStepCreation(
        CONTEXT,
        createStepCreationInput(),
      );

    expect(result.path.entity).toMatchObject({
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
      eventSequence: 3,
      status: "planned",
    });
  });

  it("preserves populated creation fields", () => {
    const result =
      prepareGrowthPathStepCreation(
        CONTEXT,
        createStepCreationInput({
          description: "Practice fundamentals",
          notes: "Daily practice",
          targetCompletionDate: "2027-04-01",
          dependencyIds: [STEP_ID],
          skillIds: ["skill-001"],
          learningItemIds: ["learning-001"],
          practiceSessionIds: ["practice-001"],
        }),
      );

    expect(result.step.entity).toMatchObject({
      description: "Practice fundamentals",
      notes: "Daily practice",
      targetCompletionDate: "2027-04-01",
      dependencyIds: [STEP_ID],
      skillIds: ["skill-001"],
      learningItemIds: ["learning-001"],
      practiceSessionIds: ["practice-001"],
    });
  });

  it("rejects stale parent versions", () => {
    const input = createStepCreationInput();

    expectError(
      () =>
        prepareGrowthPathStepCreation(
          CONTEXT,
          {
            ...input,
            expectedPathVersion: PATH_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a mismatched candidate parent", () => {
    const input = createStepCreationInput();

    const stepCandidate =
      createGrowthPathStepCandidate(
        CONTEXT,
        {
          entityId: NEW_STEP_ID,
          pathId: "another-path",
          order: 1,

          payload:
            growthCreatePathStepPayloadSchema.parse({
              pathId: "another-path",
              expectedPathVersion: PATH_VERSION,
              title: "Practice TypeScript",
            }),
        },
      );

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
  });

  it("does not mutate creation inputs", () => {
    const input = createStepCreationInput({
      dependencyIds: [STEP_ID],
      skillIds: ["skill-001"],
    });

    const originalPath =
      structuredClone(input.path.entity);

    const originalPathCandidate =
      structuredClone(input.pathCandidate);

    const originalStepCandidate =
      structuredClone(input.stepCandidate);

    prepareGrowthPathStepCreation(
      CONTEXT,
      input,
    );

    expect(input.path.entity).toStrictEqual(
      originalPath,
    );

    expect(input.pathCandidate).toStrictEqual(
      originalPathCandidate,
    );

    expect(input.stepCandidate).toStrictEqual(
      originalStepCandidate,
    );
  });
});
