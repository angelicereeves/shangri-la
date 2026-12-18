import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  loadGrowthPathMutationTarget,
  loadGrowthPathParentMutationTarget,
  loadGrowthPathStepMutationTarget,
} from "./pathMutationTargets";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-1";
const PATH_ID = "path-1";
const STEP_ID = "step-1";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const PATH_VERSION = 7;
const STEP_VERSION = 3;

const PATH_TARGET = {
  entityId: PATH_ID,
  expectedVersion: PATH_VERSION,
};

const PARENT_TARGET = {
  pathId: PATH_ID,
  expectedPathVersion: PATH_VERSION,
};

const STEP_TARGET = {
  ...PARENT_TARGET,
  entityId: STEP_ID,
  expectedVersion: STEP_VERSION,
};

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: PATH_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: PATH_VERSION,
    createdAt: CREATED_AT,
    updatedAt: TIMESTAMP,
    title: "Learn TypeScript",
    normalizedTitle: "learn typescript",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    ...GROWTH_INITIAL_PATH_PROGRESS,
    eventSequence: 1,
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
    updatedAt: TIMESTAMP,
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

/* =========================================================
   Transaction harness
========================================================= */

interface HarnessOptions {
  readonly path?: unknown;
  readonly step?: unknown;
  readonly missingPath?: boolean;
  readonly missingStep?: boolean;
  readonly userId?: string;
}

function createHarness(
  options: HarnessOptions = {},
) {
  const userId = options.userId ?? USER_ID;

  const pathReference = growthDocumentPathString(
    userId,
    COLLECTIONS.GROWTH_PATHS,
    PATH_ID,
  );

  const stepReference = growthDocumentPathString(
    userId,
    COLLECTIONS.GROWTH_PATH_STEPS,
    STEP_ID,
  );

  const documents = new Map<string, unknown>();

  if (!options.missingPath) {
    documents.set(
      pathReference,
      options.path ?? createPath({ userId }),
    );
  }

  if (!options.missingStep) {
    documents.set(
      stepReference,
      options.step ?? createStep({ userId }),
    );
  }

  const doc = vi.fn((path: string) => ({
    id: path.split("/").at(-1)!,
    path,
  }));

  const get = vi.fn(
    async (reference: { path: string }) => ({
      exists: documents.has(reference.path),
      data: () => documents.get(reference.path),
    }),
  );

  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const database = {
    doc,
  } as unknown as Firestore;

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const context: GrowthPersistenceContext = {
    userId,
    timestamp: TIMESTAMP,
    database,
    transaction,
  };

  function assertReadOnly(): void {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    doc,
    get,
    pathReference,
    stepReference,
    assertReadOnly,
  };
}

/* =========================================================
   Path mutation targets
========================================================= */

describe("Development path mutation targets", () => {
  it("loads the authoritative versioned path", async () => {
    const harness = createHarness();

    const result = await loadGrowthPathMutationTarget(
      harness.context,
      PATH_TARGET,
    );

    expect(result.entity).toStrictEqual(createPath());

    expect(result.reference.path)
      .toBe(harness.pathReference);

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("rejects a missing path", async () => {
    const harness = createHarness({
      missingPath: true,
    });

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.assertReadOnly();
  });

  it.each([1, 6, 8, 100])(
    "rejects incorrect expected version %s",
    async (expectedVersion) => {
      const harness = createHarness();

      await expect(
        loadGrowthPathMutationTarget(
          harness.context,
          {
            ...PATH_TARGET,
            expectedVersion,
          },
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      harness.assertReadOnly();
    },
  );

  it("rejects an archived path by default", async () => {
    const harness = createHarness({
      path: createPath({
        archivedAt: ARCHIVED_AT,
      }),
    });

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.assertReadOnly();
  });

  it("loads an archived path for restoration", async () => {
    const harness = createHarness({
      path: createPath({
        archivedAt: ARCHIVED_AT,
      }),
    });

    const result = await loadGrowthPathMutationTarget(
      harness.context,
      PATH_TARGET,
      "archived",
    );

    expect(result.entity.archivedAt)
      .toBe(ARCHIVED_AT);

    harness.assertReadOnly();
  });

  it("rejects an active path when archival is required", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
        "archived",
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.assertReadOnly();
  });

  it.each([false, true])(
    "supports unrestricted archive policy: archived=%s",
    async (archived) => {
      const document = createPath(
        archived
          ? { archivedAt: ARCHIVED_AT }
          : {},
      );

      const harness = createHarness({
        path: document,
      });

      const result = await loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
        "any",
      );

      expect(result.entity).toStrictEqual(document);

      harness.assertReadOnly();
    },
  );

  it("rejects incorrect stored ownership", async () => {
    const harness = createHarness({
      path: createPath({
        userId: "different-user",
      }),
    });

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("rejects incorrect stored identity", async () => {
    const harness = createHarness({
      path: createPath({
        id: "different-path",
      }),
    });

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("uses the authoritative context owner", async () => {
    const harness = createHarness({
      userId: "alternate-user",
    });

    const result = await loadGrowthPathMutationTarget(
      harness.context,
      PATH_TARGET,
    );

    expect(result.entity.userId)
      .toBe("alternate-user");

    expect(harness.doc)
      .toHaveBeenCalledWith(harness.pathReference);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Parent mutation targets
========================================================= */

describe("Development path parent mutation targets", () => {
  it("loads the authoritative parent version", async () => {
    const harness = createHarness();

    const result =
      await loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      );

    expect(result.entity).toStrictEqual(createPath());

    expect(result.reference.path)
      .toBe(harness.pathReference);

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("rejects a missing parent", async () => {
    const harness = createHarness({
      missingPath: true,
    });

    await expect(
      loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.assertReadOnly();
  });

  it.each([1, 6, 8, 100])(
    "rejects incorrect expected parent version %s",
    async (expectedPathVersion) => {
      const harness = createHarness();

      await expect(
        loadGrowthPathParentMutationTarget(
          harness.context,
          {
            ...PARENT_TARGET,
            expectedPathVersion,
          },
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      harness.assertReadOnly();
    },
  );

  it("rejects an archived parent", async () => {
    const harness = createHarness({
      path: createPath({
        archivedAt: ARCHIVED_AT,
      }),
    });

    await expect(
      loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.assertReadOnly();
  });

  it("rejects incorrect parent ownership", async () => {
    const harness = createHarness({
      path: createPath({
        userId: "different-user",
      }),
    });

    await expect(
      loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("rejects incorrect parent identity", async () => {
    const harness = createHarness({
      path: createPath({
        id: "different-path",
      }),
    });

    await expect(
      loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("uses the authoritative context owner", async () => {
    const harness = createHarness({
      userId: "alternate-user",
    });

    const result =
      await loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      );

    expect(result.entity.userId)
      .toBe("alternate-user");

    expect(harness.doc)
      .toHaveBeenCalledWith(harness.pathReference);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Step mutation target baseline
========================================================= */

describe("Development path step mutation targets", () => {
  it("loads both authoritative mutation targets", async () => {
    const harness = createHarness();

    const result = await loadGrowthPathStepMutationTarget(
      harness.context,
      STEP_TARGET,
    );

    expect(result.path.entity)
      .toStrictEqual(createPath());

    expect(result.step.entity)
      .toStrictEqual(createStep());

    expect(result.path.reference.path)
      .toBe(harness.pathReference);

    expect(result.step.reference.path)
      .toBe(harness.stepReference);

    harness.assertReadOnly();
  });

  it("loads the parent before the step", async () => {
    const harness = createHarness();

    await loadGrowthPathStepMutationTarget(
      harness.context,
      STEP_TARGET,
    );

    expect(harness.get).toHaveBeenCalledTimes(2);

    expect(harness.get.mock.calls.map(
      ([reference]) => reference.path,
    )).toEqual([
      harness.pathReference,
      harness.stepReference,
    ]);

    harness.assertReadOnly();
  });

  it("rejects a missing step", async () => {
    const harness = createHarness({
      missingStep: true,
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.assertReadOnly();
  });

  it("rejects a step belonging to another parent", async () => {
    const harness = createHarness({
      step: createStep({
        pathId: "different-path",
      }),
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.assertReadOnly();
  });

  it.each([1, 2, 4, 100])(
    "rejects incorrect expected step version %s",
    async (expectedVersion) => {
      const harness = createHarness();

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          {
            ...STEP_TARGET,
            expectedVersion,
          },
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      harness.assertReadOnly();
    },
  );

  it.each([1, 6, 8, 100])(
    "rejects incorrect parent version %s before reading the step",
    async (expectedPathVersion) => {
      const harness = createHarness();

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          {
            ...STEP_TARGET,
            expectedPathVersion,
          },
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.assertReadOnly();
    },
  );

  it("rejects an archived step by default", async () => {
    const harness = createHarness({
      step: createStep({
        archivedAt: ARCHIVED_AT,
      }),
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.assertReadOnly();
  });

  it("loads an archived step for restoration", async () => {
    const harness = createHarness({
      step: createStep({
        archivedAt: ARCHIVED_AT,
      }),
    });

    const result = await loadGrowthPathStepMutationTarget(
      harness.context,
      STEP_TARGET,
      "archived",
    );

    expect(result.step.entity.archivedAt)
      .toBe(ARCHIVED_AT);

    harness.assertReadOnly();
  });

  it("rejects an active step when archival is required", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
        "archived",
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.assertReadOnly();
  });

  it.each([false, true])(
    "supports unrestricted step archive policy: archived=%s",
    async (archived) => {
      const document = createStep(
        archived
          ? { archivedAt: ARCHIVED_AT }
          : {},
      );

      const harness = createHarness({
        step: document,
      });

      const result =
        await loadGrowthPathStepMutationTarget(
          harness.context,
          STEP_TARGET,
          "any",
        );

      expect(result.step.entity)
        .toStrictEqual(document);

      harness.assertReadOnly();
    },
  );

  it("rejects incorrect step ownership", async () => {
    const harness = createHarness({
      step: createStep({
        userId: "different-user",
      }),
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("rejects incorrect step identity", async () => {
    const harness = createHarness({
      step: createStep({
        id: "different-step",
      }),
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("scopes both targets to the authoritative context owner", async () => {
    const harness = createHarness({
      userId: "alternate-user",
    });

    const result = await loadGrowthPathStepMutationTarget(
      harness.context,
      STEP_TARGET,
    );

    expect(result.path.entity.userId)
      .toBe("alternate-user");

    expect(result.step.entity.userId)
      .toBe("alternate-user");

    expect(harness.doc.mock.calls).toEqual([
      [harness.pathReference],
      [harness.stepReference],
    ]);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Parent validation short-circuiting
========================================================= */

describe("Development path parent validation short-circuiting", () => {
  const parentFailures: {
    name: string;
    options: HarnessOptions;
    code: string;
  }[] = [
    {
      name: "missing parent",
      options: { missingPath: true },
      code: "NOT_FOUND",
    },
    {
      name: "incorrect parent ownership",
      options: {
        path: createPath({ userId: "different-user" }),
      },
      code: "INTEGRITY_ERROR",
    },
    {
      name: "incorrect parent identity",
      options: {
        path: createPath({ id: "different-path" }),
      },
      code: "INTEGRITY_ERROR",
    },
    {
      name: "invalid parent metadata",
      options: {
        path: createPath({ schemaVersion: 0 }),
      },
      code: "INTEGRITY_ERROR",
    },
    {
      name: "stale parent version",
      options: {
        path: createPath({ version: PATH_VERSION + 1 }),
      },
      code: "VERSION_CONFLICT",
    },
    {
      name: "archived parent",
      options: {
        path: createPath({ archivedAt: ARCHIVED_AT }),
      },
      code: "INVALID_TRANSITION",
    },
  ];

  const stepConditions: {
    name: string;
    options: HarnessOptions;
  }[] = [
    {
      name: "valid step",
      options: {},
    },
    {
      name: "missing step",
      options: { missingStep: true },
    },
    {
      name: "incorrect step ownership",
      options: {
        step: createStep({ userId: "different-user" }),
      },
    },
    {
      name: "incorrect step identity",
      options: {
        step: createStep({ id: "different-step" }),
      },
    },
    {
      name: "stale step version",
      options: {
        step: createStep({ version: STEP_VERSION + 1 }),
      },
    },
    {
      name: "archived step",
      options: {
        step: createStep({ archivedAt: ARCHIVED_AT }),
      },
    },
    {
      name: "unrelated step",
      options: {
        step: createStep({ pathId: "different-path" }),
      },
    },
    {
      name: "corrupted step",
      options: {
        step: createStep({ schemaVersion: 0 }),
      },
    },
  ];

  describe.each(parentFailures)(
    "$name",
    (parentFailure) => {
      it.each(stepConditions)(
        "takes precedence over $name",
        async (stepCondition) => {
          const harness = createHarness({
            ...parentFailure.options,
            ...stepCondition.options,
          });

          await expect(
            loadGrowthPathStepMutationTarget(
              harness.context,
              STEP_TARGET,
            ),
          ).rejects.toMatchObject({
            code: parentFailure.code,
          });

          expect(harness.get).toHaveBeenCalledTimes(1);

          expect(harness.get.mock.calls.map(
            ([reference]) => reference.path,
          )).toEqual([
            harness.pathReference,
          ]);

          expect(harness.doc).toHaveBeenCalledTimes(1);

          expect(harness.doc.mock.calls).toEqual([
            [harness.pathReference],
          ]);

          harness.assertReadOnly();
        },
      );
    },
  );
});

/* =========================================================
   Parent error precedence
========================================================= */

describe("Development path parent error precedence", () => {
  const corruptions = [
    {
      name: "incorrect ownership",
      changes: { userId: "different-user" },
    },
    {
      name: "incorrect identity",
      changes: { id: "different-path" },
    },
    {
      name: "invalid schema version",
      changes: { schemaVersion: 0 },
    },
    {
      name: "invalid stored version",
      changes: { version: 0 },
    },
    {
      name: "invalid normalized title",
      changes: { normalizedTitle: "incorrect-title" },
    },
  ];

  const parentLoaders = [
    {
      name: "path target",
      load: (context: GrowthPersistenceContext) =>
        loadGrowthPathMutationTarget(
          context,
          PATH_TARGET,
        ),
    },
    {
      name: "parent target",
      load: (context: GrowthPersistenceContext) =>
        loadGrowthPathParentMutationTarget(
          context,
          PARENT_TARGET,
        ),
    },
    {
      name: "step target",
      load: (context: GrowthPersistenceContext) =>
        loadGrowthPathStepMutationTarget(
          context,
          STEP_TARGET,
        ),
    },
  ];

  describe.each(parentLoaders)(
    "$name",
    (loader) => {
      it.each(corruptions)(
        "prioritizes $name over version and archive restrictions",
        async (corruption) => {
          const harness = createHarness({
            path: createPath({
              version: PATH_VERSION + 1,
              archivedAt: ARCHIVED_AT,
              ...corruption.changes,
            }),
          });

          await expect(
            loader.load(harness.context),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.get).toHaveBeenCalledTimes(1);

          harness.assertReadOnly();
        },
      );

      it("prioritizes version conflicts over archive restrictions", async () => {
        const harness = createHarness({
          path: createPath({
            version: PATH_VERSION + 1,
            archivedAt: ARCHIVED_AT,
          }),
        });

        await expect(
          loader.load(harness.context),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(harness.get).toHaveBeenCalledTimes(1);

        harness.assertReadOnly();
      });
    },
  );
});

/* =========================================================
   Step error precedence
========================================================= */

describe("Development path step error precedence", () => {
  const corruptions = [
    {
      name: "incorrect ownership",
      changes: { userId: "different-user" },
    },
    {
      name: "incorrect identity",
      changes: { id: "different-step" },
    },
    {
      name: "invalid schema version",
      changes: { schemaVersion: 0 },
    },
    {
      name: "invalid stored version",
      changes: { version: 0 },
    },
    {
      name: "invalid order",
      changes: { order: -1 },
    },
    {
      name: "invalid parent identifier",
      changes: { pathId: "" },
    },
    {
      name: "self dependency",
      changes: { dependencyIds: [STEP_ID] },
    },
  ];

  it.each(corruptions)(
    "prioritizes $name over version and archive restrictions",
    async (corruption) => {
      const harness = createHarness({
        step: createStep({
          version: STEP_VERSION + 1,
          archivedAt: ARCHIVED_AT,
          ...corruption.changes,
        }),
      });

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          STEP_TARGET,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get).toHaveBeenCalledTimes(2);

      harness.assertReadOnly();
    },
  );

  it("prioritizes step version conflicts over archive restrictions", async () => {
    const harness = createHarness({
      step: createStep({
        version: STEP_VERSION + 1,
        archivedAt: ARCHIVED_AT,
      }),
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.assertReadOnly();
  });

  it.each([
    "active",
    "archived",
    "any",
  ] as const)(
    "rejects unrelated steps under the %s archive policy",
    async (archive) => {
      const harness = createHarness({
        step: createStep({
          pathId: "different-path",
          ...(archive === "archived"
            ? { archivedAt: ARCHIVED_AT }
            : {}),
        }),
      });

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          STEP_TARGET,
          archive,
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.get).toHaveBeenCalledTimes(2);

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Transaction read failure propagation
========================================================= */

describe("Development path mutation target read failures", () => {
  it("propagates a path read failure unchanged", async () => {
    const harness = createHarness();

    const failure = new Error("Injected path read failure.");

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        PATH_TARGET,
      ),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("propagates a parent read failure unchanged", async () => {
    const harness = createHarness();

    const failure = new Error("Injected parent read failure.");

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      loadGrowthPathParentMutationTarget(
        harness.context,
        PARENT_TARGET,
      ),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("does not read the step following a parent read failure", async () => {
    const harness = createHarness();

    const failure = new Error("Injected parent read failure.");

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

    expect(harness.doc).toHaveBeenCalledTimes(1);

    expect(harness.doc.mock.calls).toEqual([
      [harness.pathReference],
    ]);

    harness.assertReadOnly();
  });

  it("propagates a step read failure unchanged", async () => {
    const harness = createHarness();

    const failure = new Error("Injected step read failure.");

    harness.get.mockImplementationOnce(
      async () => ({
        exists: true,
        data: () => createPath(),
      }),
    );

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      ),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Parent membership precedence
========================================================= */

describe("Development path step membership precedence", () => {
  const policies = [
    "active",
    "archived",
    "any",
  ] as const;

  const versions = [
    STEP_VERSION - 1,
    STEP_VERSION,
    STEP_VERSION + 1,
  ];

  describe.each(policies)(
    "%s archive policy",
    (archive) => {
      describe.each([false, true])(
        "archived=%s",
        (archived) => {
          it.each(versions)(
            "rejects unrelated membership with expected version %s",
            async (expectedVersion) => {
              const harness = createHarness({
                step: createStep({
                  pathId: "different-path",
                  ...(archived
                    ? { archivedAt: ARCHIVED_AT }
                    : {}),
                }),
              });

              await expect(
                loadGrowthPathStepMutationTarget(
                  harness.context,
                  {
                    ...STEP_TARGET,
                    expectedVersion,
                  },
                  archive,
                ),
              ).rejects.toMatchObject({
                code: "NOT_FOUND",
              });

              expect(harness.get)
                .toHaveBeenCalledTimes(2);

              harness.assertReadOnly();
            },
          );
        },
      );
    },
  );
});

/* =========================================================
   Dual-version concurrency matrix
========================================================= */

describe("Development path dual-version concurrency", () => {
  const parentVersions = [
    PATH_VERSION - 1,
    PATH_VERSION,
    PATH_VERSION + 1,
  ];

  const stepVersions = [
    STEP_VERSION - 1,
    STEP_VERSION,
    STEP_VERSION + 1,
  ];

  describe.each(parentVersions)(
    "expected parent version %s",
    (expectedPathVersion) => {
      it.each(stepVersions)(
        "evaluates expected step version %s",
        async (expectedVersion) => {
          const harness = createHarness();

          const operation =
            loadGrowthPathStepMutationTarget(
              harness.context,
              {
                ...STEP_TARGET,
                expectedPathVersion,
                expectedVersion,
              },
            );

          if (expectedPathVersion !== PATH_VERSION) {
            await expect(operation)
              .rejects.toMatchObject({
                code: "VERSION_CONFLICT",
              });

            expect(harness.get)
              .toHaveBeenCalledTimes(1);
          } else if (expectedVersion !== STEP_VERSION) {
            await expect(operation)
              .rejects.toMatchObject({
                code: "VERSION_CONFLICT",
              });

            expect(harness.get)
              .toHaveBeenCalledTimes(2);
          } else {
            const result = await operation;

            expect(result.path.entity.version)
              .toBe(PATH_VERSION);

            expect(result.step.entity.version)
              .toBe(STEP_VERSION);

            expect(harness.get)
              .toHaveBeenCalledTimes(2);
          }

          harness.assertReadOnly();
        },
      );
    },
  );
});

/* =========================================================
   Combined archive-state matrix
========================================================= */

describe("Development path combined archive restrictions", () => {
  const policies = [
    "active",
    "archived",
    "any",
  ] as const;

  describe.each([false, true])(
    "parent archived=%s",
    (parentArchived) => {
      describe.each([false, true])(
        "step archived=%s",
        (stepArchived) => {
          it.each(policies)(
            "enforces the %s step archive policy",
            async (archive) => {
              const harness = createHarness({
                path: createPath(
                  parentArchived
                    ? { archivedAt: ARCHIVED_AT }
                    : {},
                ),

                step: createStep(
                  stepArchived
                    ? { archivedAt: ARCHIVED_AT }
                    : {},
                ),
              });

              const operation =
                loadGrowthPathStepMutationTarget(
                  harness.context,
                  STEP_TARGET,
                  archive,
                );

              if (parentArchived) {
                await expect(operation)
                  .rejects.toMatchObject({
                    code: "INVALID_TRANSITION",
                  });

                expect(harness.get)
                  .toHaveBeenCalledTimes(1);
              } else {
                const rejected =
                  (archive === "active" && stepArchived) ||
                  (archive === "archived" && !stepArchived);

                if (rejected) {
                  await expect(operation)
                    .rejects.toMatchObject({
                      code: "INVALID_TRANSITION",
                    });
                } else {
                  const result = await operation;

                  expect(
                    result.step.entity.archivedAt !== undefined,
                  ).toBe(stepArchived);

                  expect(result.path.entity.archivedAt)
                    .toBeUndefined();
                }

                expect(harness.get)
                  .toHaveBeenCalledTimes(2);
              }

              harness.assertReadOnly();
            },
          );
        },
      );
    },
  );
});

/* =========================================================
   Version boundary retrieval
========================================================= */

describe("Development path version boundary retrieval", () => {
  const versions = [
    1,
    2,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ];

  it.each(versions)(
    "loads a standalone path at version %s",
    async (version) => {
      const harness = createHarness({
        path: createPath({ version }),
      });

      const result =
        await loadGrowthPathMutationTarget(
          harness.context,
          {
            entityId: PATH_ID,
            expectedVersion: version,
          },
        );

      expect(result.entity.version).toBe(version);

      harness.assertReadOnly();
    },
  );

  it.each(versions)(
    "loads a parent path at version %s",
    async (version) => {
      const harness = createHarness({
        path: createPath({ version }),
      });

      const result =
        await loadGrowthPathParentMutationTarget(
          harness.context,
          {
            pathId: PATH_ID,
            expectedPathVersion: version,
          },
        );

      expect(result.entity.version).toBe(version);

      harness.assertReadOnly();
    },
  );

  describe.each(versions)(
    "parent version %s",
    (pathVersion) => {
      it.each(versions)(
        "loads a step at version %s",
        async (stepVersion) => {
          const harness = createHarness({
            path: createPath({
              version: pathVersion,
            }),

            step: createStep({
              version: stepVersion,
            }),
          });

          const result =
            await loadGrowthPathStepMutationTarget(
              harness.context,
              {
                pathId: PATH_ID,
                expectedPathVersion: pathVersion,
                entityId: STEP_ID,
                expectedVersion: stepVersion,
              },
            );

          expect(result.path.entity.version)
            .toBe(pathVersion);

          expect(result.step.entity.version)
            .toBe(stepVersion);

          expect(harness.get)
            .toHaveBeenCalledTimes(2);

          harness.assertReadOnly();
        },
      );
    },
  );
});

/* =========================================================
   Mutation target isolation
========================================================= */

describe("Development path mutation target isolation", () => {
  it("does not mutate the supplied path target", async () => {
    const harness = createHarness();

    const target = Object.freeze({
      ...PATH_TARGET,
    });

    await loadGrowthPathMutationTarget(
      harness.context,
      target,
    );

    expect(target).toStrictEqual(PATH_TARGET);

    harness.assertReadOnly();
  });

  it("does not mutate the supplied parent target", async () => {
    const harness = createHarness();

    const target = Object.freeze({
      ...PARENT_TARGET,
    });

    await loadGrowthPathParentMutationTarget(
      harness.context,
      target,
    );

    expect(target).toStrictEqual(PARENT_TARGET);

    harness.assertReadOnly();
  });

  it("does not mutate the supplied step target", async () => {
    const harness = createHarness();

    const target = Object.freeze({
      ...STEP_TARGET,
    });

    await loadGrowthPathStepMutationTarget(
      harness.context,
      target,
    );

    expect(target).toStrictEqual(STEP_TARGET);

    harness.assertReadOnly();
  });

  it("does not mutate a rejected step target", async () => {
    const harness = createHarness();

    const target = Object.freeze({
      ...STEP_TARGET,
      expectedVersion: STEP_VERSION + 1,
    });

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        target,
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(target).toStrictEqual({
      ...STEP_TARGET,
      expectedVersion: STEP_VERSION + 1,
    });

    harness.assertReadOnly();
  });

  it("returns independent parent and step snapshots on repeated reads", async () => {
    const harness = createHarness();

    const first =
      await loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      );

    const second =
      await loadGrowthPathStepMutationTarget(
        harness.context,
        STEP_TARGET,
      );

    expect(first.path.entity)
      .toStrictEqual(second.path.entity);

    expect(first.step.entity)
      .toStrictEqual(second.step.entity);

    expect(first.path.entity)
      .not.toBe(second.path.entity);

    expect(first.step.entity)
      .not.toBe(second.step.entity);

    first.path.entity.skillIds.push("skill-1");
    first.step.entity.dependencyIds.push("step-2");

    expect(second.path.entity.skillIds)
      .toEqual([]);

    expect(second.step.entity.dependencyIds)
      .toEqual([]);

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Invalid expected version fixtures
========================================================= */

const invalidTargetVersions = [
  { name: "undefined", value: undefined },
  { name: "null", value: null },
  { name: "zero", value: 0 },
  { name: "negative zero", value: -0 },
  { name: "negative integer", value: -1 },
  { name: "fractional number", value: 1.5 },
  { name: "NaN", value: Number.NaN },
  { name: "positive infinity", value: Infinity },
  { name: "negative infinity", value: -Infinity },
  {
    name: "unsafe integer",
    value: Number.MAX_SAFE_INTEGER + 1,
  },
  { name: "numeric string", value: "7" },
  { name: "empty string", value: "" },
  { name: "boolean true", value: true },
  { name: "boolean false", value: false },
  { name: "object", value: {} },
  { name: "array", value: [] },
  { name: "bigint", value: BigInt(7) },
  { name: "symbol", value: Symbol("version") },
];

/* =========================================================
   Parent version validation harness
========================================================= */

const parentVersionValidationTargets = [
  {
    name: "standalone path",

    execute: (
      context: GrowthPersistenceContext,
      expectedVersion: number,
    ) =>
      loadGrowthPathMutationTarget(
        context,
        {
          ...PATH_TARGET,
          expectedVersion,
        },
      ),
  },
  {
    name: "direct parent",

    execute: (
      context: GrowthPersistenceContext,
      expectedVersion: number,
    ) =>
      loadGrowthPathParentMutationTarget(
        context,
        {
          ...PARENT_TARGET,
          expectedPathVersion: expectedVersion,
        },
      ),
  },
  {
    name: "step mutation parent",

    execute: (
      context: GrowthPersistenceContext,
      expectedVersion: number,
    ) =>
      loadGrowthPathStepMutationTarget(
        context,
        {
          ...STEP_TARGET,
          expectedPathVersion: expectedVersion,
        },
      ),
  },
] as const;

/* =========================================================
   Parent expected version validation
========================================================= */

describe.each(parentVersionValidationTargets)(
  "$name expected version validation",
  ({ execute }) => {
    describe.each([false, true])(
      "parent archived=%s",
      (archived) => {
        it.each(invalidTargetVersions)(
          "rejects $name before archive restrictions",
          async ({ value }) => {
            const harness = createHarness({
              path: createPath(
                archived
                  ? { archivedAt: ARCHIVED_AT }
                  : {},
              ),
            });

            await expect(
              execute(
                harness.context,
                value as number,
              ),
            ).rejects.toMatchObject({
              code: "VALIDATION_FAILED",
            });

            expect(harness.get)
              .toHaveBeenCalledTimes(1);

            expect(harness.doc).toHaveBeenCalledTimes(1);

            expect(harness.doc.mock.calls).toEqual([
              [harness.pathReference],
            ]);

            harness.assertReadOnly();
          },
        );
      },
    );

    it.each(invalidTargetVersions)(
      "prioritizes missing parent over $name",
      async ({ value }) => {
        const harness = createHarness({
          missingPath: true,
        });

        await expect(
          execute(
            harness.context,
            value as number,
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(harness.get)
          .toHaveBeenCalledTimes(1);

        harness.assertReadOnly();
      },
    );

    it.each(invalidTargetVersions)(
      "prioritizes stored corruption over $name",
      async ({ value }) => {
        const harness = createHarness({
          path: createPath({
            version: 0,
            archivedAt: ARCHIVED_AT,
          }),
        });

        await expect(
          execute(
            harness.context,
            value as number,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.get)
          .toHaveBeenCalledTimes(1);

        harness.assertReadOnly();
      },
    );
  },
);

/* =========================================================
   Step expected version validation
========================================================= */

describe("Development path step invalid expected versions", () => {
  describe.each([
    "active",
    "archived",
    "any",
  ] as const)(
    "%s archive policy",
    (archive) => {
      describe.each([false, true])(
        "step archived=%s",
        (archived) => {
          it.each(invalidTargetVersions)(
            "rejects $name before archive restrictions",
            async ({ value }) => {
              const harness = createHarness({
                step: createStep(
                  archived
                    ? { archivedAt: ARCHIVED_AT }
                    : {},
                ),
              });

              await expect(
                loadGrowthPathStepMutationTarget(
                  harness.context,
                  {
                    ...STEP_TARGET,
                    expectedVersion: value as number,
                  },
                  archive,
                ),
              ).rejects.toMatchObject({
                code: "VALIDATION_FAILED",
              });

              expect(harness.get)
                .toHaveBeenCalledTimes(2);

              harness.assertReadOnly();
            },
          );
        },
      );
    },
  );

  it.each(invalidTargetVersions)(
    "prioritizes missing step over $name",
    async ({ value }) => {
      const harness = createHarness({
        missingStep: true,
      });

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          {
            ...STEP_TARGET,
            expectedVersion: value as number,
          },
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      harness.assertReadOnly();
    },
  );

  it.each(invalidTargetVersions)(
    "prioritizes stored step corruption over $name",
    async ({ value }) => {
      const harness = createHarness({
        step: createStep({
          version: 0,
        }),
      });

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          {
            ...STEP_TARGET,
            expectedVersion: value as number,
          },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      harness.assertReadOnly();
    },
  );

  it.each(invalidTargetVersions)(
    "prioritizes unrelated membership over $name",
    async ({ value }) => {
      const harness = createHarness({
        step: createStep({
          pathId: "different-path",
          archivedAt: ARCHIVED_AT,
        }),
      });

      await expect(
        loadGrowthPathStepMutationTarget(
          harness.context,
          {
            ...STEP_TARGET,
            expectedVersion: value as number,
          },
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Invalid parent version short-circuiting
========================================================= */

describe("Invalid parent version short-circuiting", () => {
  const stepConditions: {
    name: string;
    options: HarnessOptions;
  }[] = [
    {
      name: "valid step",
      options: {},
    },
    {
      name: "missing step",
      options: { missingStep: true },
    },
    {
      name: "corrupted step",
      options: {
        step: createStep({ version: 0 }),
      },
    },
    {
      name: "unrelated step",
      options: {
        step: createStep({
          pathId: "different-path",
        }),
      },
    },
    {
      name: "archived step",
      options: {
        step: createStep({
          archivedAt: ARCHIVED_AT,
        }),
      },
    },
    {
      name: "stale step",
      options: {
        step: createStep({
          version: STEP_VERSION + 1,
        }),
      },
    },
  ];

  describe.each(stepConditions)(
    "$name",
    ({ options }) => {
      it.each(invalidTargetVersions)(
        "rejects parent version $name without reading the step",
        async ({ value }) => {
          const harness = createHarness(options);

          await expect(
            loadGrowthPathStepMutationTarget(
              harness.context,
              {
                ...STEP_TARGET,
                expectedPathVersion: value as number,
              },
            ),
          ).rejects.toMatchObject({
            code: "VALIDATION_FAILED",
          });

          expect(harness.get)
            .toHaveBeenCalledTimes(1);

          expect(harness.doc).toHaveBeenCalledTimes(1);

          expect(harness.doc.mock.calls).toEqual([
            [harness.pathReference],
          ]);

          harness.assertReadOnly();
        },
      );
    },
  );
});

/* =========================================================
   Explicitly omitted expected versions
========================================================= */

describe("Required mutation target versions", () => {
  it("rejects an omitted standalone expected version", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathMutationTarget(
        harness.context,
        {
          entityId: PATH_ID,
        } as typeof PATH_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("rejects an omitted parent expected version", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathParentMutationTarget(
        harness.context,
        {
          pathId: PATH_ID,
        } as typeof PARENT_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("rejects an omitted aggregate parent version", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        {
          pathId: PATH_ID,
          entityId: STEP_ID,
          expectedVersion: STEP_VERSION,
        } as typeof STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it("rejects an omitted aggregate step version", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        {
          ...PARENT_TARGET,
          entityId: STEP_ID,
        } as typeof STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.assertReadOnly();
  });

  it("rejects both omitted aggregate versions at the parent boundary", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathStepMutationTarget(
        harness.context,
        {
          pathId: PATH_ID,
          entityId: STEP_ID,
        } as typeof STEP_TARGET,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });
});
