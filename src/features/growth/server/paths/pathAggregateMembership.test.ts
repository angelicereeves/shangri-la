import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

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
  assertGrowthPathAggregateMembership,
} from "./pathAggregateMembership";

/* =========================================================
   Test constants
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

const EXPECTATION = {
  userId: USER_ID,
  pathId: PATH_ID,
} as const;

/* =========================================================
   Canonical entity fixtures
========================================================= */

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthLoadedPath["entity"] {
  return growthPathSchema.parse({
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
}

function createStep(
  index = 0,
  overrides: Partial<GrowthPathStep> = {},
): GrowthLoadedPathStep["entity"] {
  return growthPathStepSchema.parse({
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
}

/* =========================================================
   Loaded document fixtures
========================================================= */

function loadPath(
  entity = createPath(),
): GrowthLoadedPath {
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

function loadStep(
  entity = createStep(),
): GrowthLoadedPathStep {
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

function createSteps(
  count: number,
): GrowthLoadedPathStep[] {
  return Array.from(
    { length: count },
    (_, index) =>
      loadStep(createStep(index)),
  );
}

function expectError(
  operation: () => unknown,
  code = "INTEGRITY_ERROR",
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Valid aggregate membership
========================================================= */

describe("Valid path aggregate membership", () => {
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
    "accepts an aggregate containing %i steps",
    (count) => {
      const path = loadPath(
        createPath({
          totalSteps: count,
          eventSequence: count + 1,
        }),
      );

      expect(() =>
        assertGrowthPathAggregateMembership(
          {
            path,
            steps: createSteps(count),
          },
          EXPECTATION,
        ),
      ).not.toThrow();
    },
  );

  it.each([
    "planned",
    "active",
    "paused",
    "abandoned",
  ] as const)(
    "accepts a %s parent",
    (status) => {
      const path = loadPath(
        createPath({
          status,

          ...(status === "active" ||
          status === "paused"
            ? { startedAt: CREATED_AT }
            : {}),
        }),
      );

      expect(() =>
        assertGrowthPathAggregateMembership(
          {
            path,
            steps: [],
          },
          EXPECTATION,
        ),
      ).not.toThrow();
    },
  );

  it("accepts a completed parent", () => {
    const path = loadPath(
      createPath({
        status: "completed",
        startedAt: CREATED_AT,
        completedAt: COMPLETED_AT,

        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    );

    const step = loadStep(
      createStep(0, {
        status: "completed",
        completedAt: COMPLETED_AT,
      }),
    );

    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path,
          steps: [step],
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("accepts an archived parent", () => {
    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(
            createPath({
              archivedAt: ARCHIVED_AT,
            }),
          ),
          steps: [],
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "accepts an active %s step",
    (status) => {
      const step = loadStep(
        createStep(0, {
          status,

          ...(status === "completed"
            ? { completedAt: COMPLETED_AT }
            : {}),
        }),
      );

      expect(() =>
        assertGrowthPathAggregateMembership(
          {
            path: loadPath(),
            steps: [step],
          },
          EXPECTATION,
        ),
      ).not.toThrow();
    },
  );

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "accepts an archived %s step",
    (status) => {
      const step = loadStep(
        createStep(0, {
          status,
          archivedAt: ARCHIVED_AT,

          ...(status === "completed"
            ? { completedAt: COMPLETED_AT }
            : {}),
        }),
      );

      expect(() =>
        assertGrowthPathAggregateMembership(
          {
            path: loadPath(),
            steps: [step],
          },
          EXPECTATION,
        ),
      ).not.toThrow();
    },
  );

  it("accepts mixed active and archived steps", () => {
    const steps = [
      loadStep(createStep(0)),
      loadStep(
        createStep(1, {
          archivedAt: ARCHIVED_AT,
        }),
      ),
      loadStep(createStep(2)),
    ];

    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("accepts steps supplied in reverse order", () => {
    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: createSteps(10).reverse(),
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("accepts a different valid owner and parent", () => {
    const expectation = {
      userId: "user-2",
      pathId: "path-2",
    };

    const path = loadPath(
      createPath({
        id: expectation.pathId,
        userId: expectation.userId,
      }),
    );

    const step = loadStep(
      createStep(0, {
        userId: expectation.userId,
        pathId: expectation.pathId,
      }),
    );

    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path,
          steps: [step],
        },
        expectation,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Membership responsibility boundaries
========================================================= */

describe("Path aggregate membership boundaries", () => {
  it("does not enforce aggregate capacity", () => {
    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: createSteps(201),
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("does not enforce unique ordering", () => {
    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),

          steps: [
            loadStep(createStep(0)),
            loadStep(
              createStep(1, { order: 0 }),
            ),
          ],
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("does not reconcile aggregate progress", () => {
    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: createSteps(5),
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });

  it("does not resolve dependency membership", () => {
    expect(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),

          steps: [
            loadStep(
              createStep(0, {
                dependencyIds: ["missing-step"],
              }),
            ),
          ],
        },
        EXPECTATION,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Duplicate membership rejection
========================================================= */

describe("Duplicate path aggregate membership", () => {
  it("rejects the same loaded step twice", () => {
    const step = loadStep();

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: [step, step],
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects distinct documents with identical identifiers", () => {
    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),

          steps: [
            loadStep(createStep(0)),
            loadStep(createStep(0)),
          ],
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects duplicate active and archived identifiers", () => {
    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),

          steps: [
            loadStep(createStep(0)),
            loadStep(
              createStep(0, {
                archivedAt: ARCHIVED_AT,
              }),
            ),
          ],
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects duplicate archived identifiers", () => {
    const step = loadStep(
      createStep(0, {
        archivedAt: ARCHIVED_AT,
      }),
    );

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: [step, step],
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects nonadjacent duplicate identifiers", () => {
    const steps = createSteps(10);

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: [...steps, steps[0]],
        },
        EXPECTATION,
      ),
    );
  });
});

/* =========================================================
   Read-only validation
========================================================= */

describe("Path aggregate membership immutability", () => {
  it("does not modify valid input", () => {
    const input = {
      path: loadPath(),
      steps: createSteps(10).reverse(),
    };

    const before = structuredClone(input);

    assertGrowthPathAggregateMembership(
      input,
      EXPECTATION,
    );

    expect(input).toEqual(before);
  });

  it("does not modify rejected input", () => {
    const steps = createSteps(5);

    const input = {
      path: loadPath(),
      steps: [...steps, steps[0]],
    };

    const before = structuredClone(input);

    expectError(() =>
      assertGrowthPathAggregateMembership(
        input,
        EXPECTATION,
      ),
    );

    expect(input).toEqual(before);
  });

  it("accepts frozen wrappers and collections", () => {
    const path = Object.freeze(loadPath());

    const steps = Object.freeze(
      createSteps(5).map((step) =>
        Object.freeze(step),
      ),
    );

    expect(() =>
      assertGrowthPathAggregateMembership(
        Object.freeze({ path, steps }),
        Object.freeze({ ...EXPECTATION }),
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Aggregate ownership and identity corruption
========================================================= */

describe("Path aggregate ownership integrity", () => {
  it.each([false, true])(
    "rejects a foreign parent (archived=%s)",
    (archived) => {
      const path = loadPath(
        createPath({
          userId: "user-2",

          ...(archived
            ? { archivedAt: ARCHIVED_AT }
            : {}),
        }),
      );

      expectError(() =>
        assertGrowthPathAggregateMembership(
          { path, steps: [] },
          EXPECTATION,
        ),
      );
    },
  );

  it.each([false, true])(
    "rejects an incorrect parent identifier (archived=%s)",
    (archived) => {
      const path = loadPath(
        createPath({
          id: "path-2",

          ...(archived
            ? { archivedAt: ARCHIVED_AT }
            : {}),
        }),
      );

      expectError(() =>
        assertGrowthPathAggregateMembership(
          { path, steps: [] },
          EXPECTATION,
        ),
      );
    },
  );

  const positions = [0, 2, 4] as const;

  const corruptions = [
    {
      name: "foreign owner",
      overrides: { userId: "user-2" },
    },
    {
      name: "foreign parent",
      overrides: { pathId: "path-2" },
    },
    {
      name: "foreign owner and parent",
      overrides: {
        userId: "user-2",
        pathId: "path-2",
      },
    },
  ] satisfies ReadonlyArray<{
    name: string;
    overrides: Partial<GrowthPathStep>;
  }>;

  for (const corruption of corruptions) {
    for (const archived of [false, true]) {
      it.each(positions)(
        `rejects ${corruption.name} at position %i (archived=${archived})`,
        (position) => {
          const steps = createSteps(5);

          steps[position] = loadStep(
            createStep(position, {
              ...corruption.overrides,

              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const input = {
            path: loadPath(),
            steps,
          };

          const before = structuredClone(input);

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              EXPECTATION,
            ),
          );

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Aggregate reference identity corruption
========================================================= */

describe("Path aggregate reference identity", () => {
  const targets = [
    "parent",
    "active step",
    "archived step",
  ] as const;

  const corruptions: ReadonlyArray<{
    name: string;
    replace: (
      reference: DocumentReference,
    ) => unknown;
  }> = [
    {
      name: "incorrect reference identifier",
      replace: (reference) => ({
        id: "incorrect-id",
        path: reference.path,
      }),
    },
    {
      name: "incorrect reference owner",
      replace: (reference) => ({
        id: reference.id,
        path: reference.path.replace(
          USER_ID,
          "user-2",
        ),
      }),
    },
    {
      name: "incorrect reference collection",
      replace: (reference) => ({
        id: reference.id,
        path: reference.path.replace(
          /\/[^/]+\/[^/]+$/,
          `/incorrect-collection/${reference.id}`,
        ),
      }),
    },
    {
      name: "incorrect reference path identifier",
      replace: (reference) => ({
        id: reference.id,
        path: reference.path.replace(
          /[^/]+$/,
          "incorrect-id",
        ),
      }),
    },
    {
      name: "missing reference",
      replace: () => undefined,
    },
    {
      name: "null reference",
      replace: () => null,
    },
    {
      name: "empty reference",
      replace: () => ({}),
    },
    {
      name: "missing reference identifier",
      replace: (reference) => ({
        path: reference.path,
      }),
    },
    {
      name: "missing reference path",
      replace: (reference) => ({
        id: reference.id,
      }),
    },
    {
      name: "extra reference path segment",
      replace: (reference) => ({
        id: reference.id,
        path: `${reference.path}/extra`,
      }),
    },
    {
      name: "leading reference path slash",
      replace: (reference) => ({
        id: reference.id,
        path: `/${reference.path}`,
      }),
    },
    {
      name: "trailing reference path slash",
      replace: (reference) => ({
        id: reference.id,
        path: `${reference.path}/`,
      }),
    },
    {
      name: "reference path whitespace",
      replace: (reference) => ({
        id: reference.id,
        path: `${reference.path} `,
      }),
    },
  ];

  for (const target of targets) {
    for (const corruption of corruptions) {
      it(
        `rejects ${corruption.name} on ${target}`,
        () => {
          const path = loadPath();

          const step = loadStep(
            createStep(0, {
              ...(target === "archived step"
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const input = {
            path:
              target === "parent"
                ? {
                    ...path,
                    reference: corruption.replace(
                      path.reference,
                    ) as DocumentReference,
                  }
                : path,

            steps: [
              target !== "parent"
                ? {
                    ...step,
                    reference: corruption.replace(
                      step.reference,
                    ) as DocumentReference,
                  }
                : step,
            ],
          };

          const before = structuredClone(input);

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              EXPECTATION,
            ),
          );

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Aggregate expectation validation
========================================================= */

describe("Path aggregate expectation integrity", () => {
  const invalidIdentifiers: readonly unknown[] = [
    undefined,
    null,
    "",
    " ",
    "/",
    "invalid/id",
    123,
    true,
    {},
    [],
  ];

  for (const field of [
    "userId",
    "pathId",
  ] as const) {
    it.each(
      invalidIdentifiers.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects invalid ${field} expectation $index`,
      ({ value }) => {
        const expectation = {
          ...EXPECTATION,
          [field]: value,
        } as typeof EXPECTATION;

        expectError(() =>
          assertGrowthPathAggregateMembership(
            {
              path: loadPath(),
              steps: createSteps(2),
            },
            expectation,
          ),
        );
      },
    );
  }
});

/* =========================================================
   Canonical parent document corruption
========================================================= */

describe("Path aggregate canonical parent integrity", () => {
  const corruptions: ReadonlyArray<{
    name: string;
    overrides: Record<string, unknown>;
  }> = [
    {
      name: "empty title",
      overrides: { title: "" },
    },
    {
      name: "noncanonical title",
      overrides: { title: " Learn TypeScript " },
    },
    {
      name: "incorrect normalized title",
      overrides: { normalizedTitle: "incorrect" },
    },
    {
      name: "invalid lifecycle status",
      overrides: { status: "invalid" },
    },
    {
      name: "invalid favorite",
      overrides: { favorite: "false" },
    },
    {
      name: "negative total steps",
      overrides: { totalSteps: -1 },
    },
    {
      name: "excessive total steps",
      overrides: { totalSteps: 201 },
    },
    {
      name: "negative completed steps",
      overrides: { completedSteps: -1 },
    },
    {
      name: "completed steps exceed total",
      overrides: { completedSteps: 1 },
    },
    {
      name: "inconsistent progress",
      overrides: { progressBasisPoints: 5000 },
    },
    {
      name: "invalid event sequence",
      overrides: { eventSequence: 0 },
    },
    {
      name: "invalid schema version",
      overrides: { schemaVersion: 999 },
    },
    {
      name: "invalid entity version",
      overrides: { version: 0 },
    },
    {
      name: "unsafe entity version",
      overrides: {
        version: Number.MAX_SAFE_INTEGER + 1,
      },
    },
    {
      name: "invalid creation timestamp",
      overrides: { createdAt: "invalid" },
    },
    {
      name: "invalid update timestamp",
      overrides: { updatedAt: "invalid" },
    },
    {
      name: "update precedes creation",
      overrides: {
        updatedAt: "2026-12-15T12:00:00.000Z",
      },
    },
    {
      name: "invalid skill associations",
      overrides: { skillIds: "skill-1" },
    },
    {
      name: "invalid tag associations",
      overrides: { tagIds: null },
    },
    {
      name: "noncanonical description",
      overrides: { description: " Description " },
    },
    {
      name: "explicit undefined description",
      overrides: { description: undefined },
    },
    {
      name: "unexpected property",
      overrides: { unexpectedProperty: true },
    },
  ];

  for (const archived of [false, true]) {
    for (const corruption of corruptions) {
      it(
        `rejects ${corruption.name} (archived=${archived})`,
        () => {
          const path = loadPath(
            createPath({
              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const corrupted = {
            ...path.entity,
            ...corruption.overrides,
          } as GrowthLoadedPath["entity"];

          const input = {
            path: {
              ...path,
              entity: corrupted,
            },

            steps: createSteps(3),
          };

          const before = structuredClone(input);

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              EXPECTATION,
            ),
          );

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Canonical step document corruption
========================================================= */

describe("Path aggregate canonical step integrity", () => {
  const corruptions: ReadonlyArray<{
    name: string;
    overrides: Record<string, unknown>;
  }> = [
    {
      name: "empty title",
      overrides: { title: "" },
    },
    {
      name: "noncanonical title",
      overrides: { title: " Practice TypeScript " },
    },
    {
      name: "invalid lifecycle status",
      overrides: { status: "invalid" },
    },
    {
      name: "completion without timestamp",
      overrides: { status: "completed" },
    },
    {
      name: "unexpected completion timestamp",
      overrides: { completedAt: COMPLETED_AT },
    },
    {
      name: "negative order",
      overrides: { order: -1 },
    },
    {
      name: "fractional order",
      overrides: { order: 1.5 },
    },
    {
      name: "invalid order type",
      overrides: { order: "1" },
    },
    {
      name: "invalid dependency collection",
      overrides: { dependencyIds: "step-2" },
    },
    {
      name: "duplicate dependencies",
      overrides: {
        dependencyIds: ["step-2", "step-2"],
      },
    },
    {
      name: "self dependency",
      overrides: { dependencyIds: ["step-1"] },
    },
    {
      name: "invalid dependency identifier",
      overrides: { dependencyIds: ["invalid/id"] },
    },
    {
      name: "invalid skill associations",
      overrides: { skillIds: null },
    },
    {
      name: "invalid learning associations",
      overrides: { learningItemIds: "learning-1" },
    },
    {
      name: "invalid practice associations",
      overrides: { practiceSessionIds: {} },
    },
    {
      name: "invalid schema version",
      overrides: { schemaVersion: 999 },
    },
    {
      name: "invalid entity version",
      overrides: { version: 0 },
    },
    {
      name: "unsafe entity version",
      overrides: {
        version: Number.MAX_SAFE_INTEGER + 1,
      },
    },
    {
      name: "invalid creation timestamp",
      overrides: { createdAt: "invalid" },
    },
    {
      name: "invalid update timestamp",
      overrides: { updatedAt: "invalid" },
    },
    {
      name: "update precedes creation",
      overrides: {
        updatedAt: "2026-12-15T12:00:00.000Z",
      },
    },
    {
      name: "invalid archive timestamp",
      overrides: { archivedAt: "invalid" },
    },
    {
      name: "archive precedes creation",
      overrides: {
        archivedAt: "2026-12-15T12:00:00.000Z",
      },
    },
    {
      name: "archive follows update",
      overrides: {
        archivedAt: "2026-12-16T13:00:00.000Z",
      },
    },
    {
      name: "noncanonical description",
      overrides: { description: " Description " },
    },
    {
      name: "explicit undefined description",
      overrides: { description: undefined },
    },
    {
      name: "unexpected property",
      overrides: { unexpectedProperty: true },
    },
  ];

  for (const archived of [false, true]) {
    for (const corruption of corruptions) {
      it(
        `rejects ${corruption.name} (archived=${archived})`,
        () => {
          const step = loadStep(
            createStep(0, {
              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const corrupted = {
            ...step.entity,
            ...corruption.overrides,
          } as GrowthLoadedPathStep["entity"];

          const input = {
            path: loadPath(),

            steps: [
              {
                ...step,
                entity: corrupted,
              },

              loadStep(createStep(1)),
              loadStep(createStep(2)),
            ],
          };

          const before = structuredClone(input);

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              EXPECTATION,
            ),
          );

          expect(input).toEqual(before);
        },
      );
    }
  }
});

/* =========================================================
   Missing and malformed entity documents
========================================================= */

describe("Path aggregate malformed entity documents", () => {
  const invalidDocuments: readonly unknown[] = [
    undefined,
    null,
    "",
    123,
    true,
    [],
    {},
  ];

  for (const target of [
    "parent",
    "active step",
    "archived step",
  ] as const) {
    it.each(
      invalidDocuments.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects malformed ${target} document $index`,
      ({ value }) => {
        const path = loadPath();

        const step = loadStep(
          createStep(0, {
            ...(target === "archived step"
              ? { archivedAt: ARCHIVED_AT }
              : {}),
          }),
        );

        const input = {
          path:
            target === "parent"
              ? {
                  ...path,
                  entity:
                    value as GrowthLoadedPath["entity"],
                }
              : path,

          steps: [
            target !== "parent"
              ? {
                  ...step,
                  entity:
                    value as GrowthLoadedPathStep["entity"],
                }
              : step,
          ],
        };

        expectError(() =>
          assertGrowthPathAggregateMembership(
            input,
            EXPECTATION,
          ),
        );
      },
    );
  }
});

/* =========================================================
   Aggregate document accessor protection
========================================================= */

describe("Path aggregate document accessor integrity", () => {
  const parentFields = [
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "title",
    "normalizedTitle",
    "status",
    "archivedAt",
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
    "eventSequence",
    "skillIds",
    "tagIds",
  ] as const;

  const stepFields = [
    "id",
    "userId",
    "pathId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "title",
    "status",
    "archivedAt",
    "completedAt",
    "order",
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const;

  for (const target of [
    "parent",
    "active step",
    "archived step",
  ] as const) {
    const fields =
      target === "parent"
        ? parentFields
        : stepFields;

    for (const field of fields) {
      for (const enumerable of [false, true]) {
        it(
          `rejects ${target} accessor ${field} (enumerable=${enumerable})`,
          () => {
            const path = loadPath();

            const step = loadStep(
              createStep(0, {
                ...(target === "archived step"
                  ? { archivedAt: ARCHIVED_AT }
                  : {}),
              }),
            );

            const entity = {
              ...(target === "parent"
                ? path.entity
                : step.entity),
            };

            const getter = vi.fn(() => {
              throw new Error(
                "Entity getter must not execute.",
              );
            });

            Object.defineProperty(
              entity,
              field,
              {
                configurable: true,
                enumerable,
                get: getter,
              },
            );

            const input = {
              path:
                target === "parent"
                  ? {
                      ...path,
                      entity:
                        entity as GrowthLoadedPath["entity"],
                    }
                  : path,

              steps: [
                target !== "parent"
                  ? {
                      ...step,
                      entity:
                        entity as GrowthLoadedPathStep["entity"],
                    }
                  : step,
              ],
            };

            expectError(() =>
              assertGrowthPathAggregateMembership(
                input,
                EXPECTATION,
              ),
            );

            expect(getter).not.toHaveBeenCalled();

            expect(
              Object.getOwnPropertyDescriptor(
                entity,
                field,
              )?.get,
            ).toBe(getter);
          },
        );
      }
    }
  }
});

/* =========================================================
   Aggregate document structural corruption
========================================================= */

describe("Path aggregate structural document integrity", () => {
  const corruptions: ReadonlyArray<{
    name: string;
    apply: (
      entity: Record<string, unknown>,
    ) => unknown;
  }> = [
    {
      name: "hidden property",
      apply: (entity) => {
        Object.defineProperty(
          entity,
          "hiddenProperty",
          {
            value: true,
            enumerable: false,
          },
        );

        return entity;
      },
    },
    {
      name: "symbol property",
      apply: (entity) => {
        Object.defineProperty(
          entity,
          Symbol("hidden"),
          {
            value: true,
            enumerable: true,
          },
        );

        return entity;
      },
    },
    {
      name: "circular object",
      apply: (entity) => {
        entity.description = entity;

        return entity;
      },
    },
    {
      name: "nonplain nested object",
      apply: (entity) => ({
        ...entity,
        description: new Map(),
      }),
    },
    {
      name: "nonfinite numeric value",
      apply: (entity) => ({
        ...entity,
        version: Infinity,
      }),
    },
    {
      name: "unsupported function value",
      apply: (entity) => ({
        ...entity,
        description: () => "invalid",
      }),
    },
    {
      name: "unsupported bigint value",
      apply: (entity) => ({
        ...entity,
        version: BigInt(7),
      }),
    },
    {
      name: "array with extra property",
      apply: (entity) => {
        const skillIds: string[] = [];

        Object.defineProperty(
          skillIds,
          "unexpectedProperty",
          {
            value: true,
            enumerable: true,
          },
        );

        return {
          ...entity,
          skillIds,
        };
      },
    },
    {
      name: "nested circular array",
      apply: (entity) => {
        const skillIds: unknown[] = [];

        skillIds.push(skillIds);

        return {
          ...entity,
          skillIds,
        };
      },
    },
  ];

  for (const target of [
    "parent",
    "active step",
    "archived step",
  ] as const) {
    for (const corruption of corruptions) {
      it(
        `rejects ${corruption.name} on ${target}`,
        () => {
          const path = loadPath();

          const step = loadStep(
            createStep(0, {
              ...(target === "archived step"
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const corrupted = corruption.apply({
            ...(target === "parent"
              ? path.entity
              : step.entity),
          });

          const input = {
            path:
              target === "parent"
                ? {
                    ...path,
                    entity:
                      corrupted as GrowthLoadedPath["entity"],
                  }
                : path,

            steps: [
              target !== "parent"
                ? {
                    ...step,
                    entity:
                      corrupted as GrowthLoadedPathStep["entity"],
                  }
                : step,
            ],
          };

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              EXPECTATION,
            ),
          );
        },
      );
    }
  }
});

/* =========================================================
   Proxy and nested accessor protection
========================================================= */

describe("Path aggregate proxy integrity", () => {
  for (const target of [
    "parent",
    "active step",
    "archived step",
  ] as const) {
    for (const mode of [
      "root proxy",
      "nested proxy",
      "nested accessor",
    ] as const) {
      it(
        `rejects ${mode} on ${target} without executing traps`,
        () => {
          const path = loadPath();

          const step = loadStep(
            createStep(0, {
              ...(target === "archived step"
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const entity = {
            ...(target === "parent"
              ? path.entity
              : step.entity),
          };

          const trap = vi.fn((): never => {
            throw new Error(
              "Structural trap must not execute.",
            );
          });

          let corrupted: unknown;

          if (mode === "root proxy") {
            corrupted = new Proxy(entity, {
              get: trap,
              ownKeys: trap,
              getPrototypeOf: trap,
              getOwnPropertyDescriptor: trap,
            });
          } else if (mode === "nested proxy") {
            corrupted = {
              ...entity,

              skillIds: new Proxy([], {
                get: trap,
                ownKeys: trap,
                getPrototypeOf: trap,
                getOwnPropertyDescriptor: trap,
              }),
            };
          } else {
            const skillIds: string[] = [];

            Object.defineProperty(
              skillIds,
              "0",
              {
                enumerable: true,
                configurable: true,
                get: trap,
              },
            );

            corrupted = {
              ...entity,
              skillIds,
            };
          }

          const input = {
            path:
              target === "parent"
                ? {
                    ...path,
                    entity:
                      corrupted as GrowthLoadedPath["entity"],
                  }
                : path,

            steps: [
              target !== "parent"
                ? {
                    ...step,
                    entity:
                      corrupted as GrowthLoadedPathStep["entity"],
                  }
                : step,
            ],
          };

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              EXPECTATION,
            ),
          );

          expect(trap).not.toHaveBeenCalled();
        },
      );
    }
  }
});

/* =========================================================
   Malformed aggregate containers
========================================================= */

describe("Path aggregate container integrity", () => {
  const invalidContainers: readonly unknown[] = [
    undefined,
    null,
    "",
    123,
    true,
    [],
    {},
    new Map(),
    new Set(),
  ];

  for (const target of [
    "aggregate input",
    "expectation",
    "parent wrapper",
    "step wrapper",
  ] as const) {
    it.each(
      invalidContainers.map(
        (value, index) => ({ value, index }),
      ),
    )(
      `rejects malformed ${target} $index`,
      ({ value }) => {
        const input = {
          path: loadPath(),
          steps: createSteps(2),
        };

        const expectation = {
          ...EXPECTATION,
        };

        type MembershipInput = Parameters<
          typeof assertGrowthPathAggregateMembership
        >[0];

        type MembershipExpectation = Parameters<
          typeof assertGrowthPathAggregateMembership
        >[1];

        if (target === "aggregate input") {
          expectError(() =>
            assertGrowthPathAggregateMembership(
              value as MembershipInput,
              expectation,
            ),
          );
        } else if (target === "expectation") {
          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              value as MembershipExpectation,
            ),
          );
        } else if (target === "parent wrapper") {
          expectError(() =>
            assertGrowthPathAggregateMembership(
              {
                ...input,
                path: value as GrowthLoadedPath,
              },
              expectation,
            ),
          );
        } else {
          expectError(() =>
            assertGrowthPathAggregateMembership(
              {
                ...input,
                steps: [
                  input.steps[0],
                  value as GrowthLoadedPathStep,
                ],
              },
              expectation,
            ),
          );
        }
      },
    );
  }
});

/* =========================================================
   Aggregate wrapper accessor protection
========================================================= */

describe("Path aggregate wrapper accessor integrity", () => {
  const targets = [
    {
      target: "aggregate",
      fields: ["path", "steps"],
    },
    {
      target: "expectation",
      fields: ["userId", "pathId"],
    },
    {
      target: "parent",
      fields: ["entity", "reference"],
    },
    {
      target: "step",
      fields: ["entity", "reference"],
    },
  ] as const;

  for (const { target, fields } of targets) {
    for (const field of fields) {
      for (const enumerable of [false, true]) {
        it(
          `rejects ${target}.${field} accessor (enumerable=${enumerable})`,
          () => {
            const input = {
              path: loadPath(),
              steps: createSteps(2),
            };

            const expectation = {
              ...EXPECTATION,
            };

            const wrapper =
              target === "aggregate"
                ? input
                : target === "expectation"
                  ? expectation
                  : target === "parent"
                    ? input.path
                    : input.steps[1];

            const getter = vi.fn((): never => {
              throw new Error(
                "Wrapper getter must not execute.",
              );
            });

            Object.defineProperty(
              wrapper,
              field,
              {
                configurable: true,
                enumerable,
                get: getter,
              },
            );

            expectError(() =>
              assertGrowthPathAggregateMembership(
                input,
                expectation,
              ),
            );

            expect(getter).not.toHaveBeenCalled();
          },
        );
      }
    }
  }
});

/* =========================================================
   Aggregate wrapper proxy protection
========================================================= */

describe("Path aggregate wrapper proxy integrity", () => {
  for (const target of [
    "aggregate",
    "expectation",
    "parent",
    "step",
    "collection",
  ] as const) {
    it(
      `rejects ${target} proxy without executing traps`,
      () => {
        const input = {
          path: loadPath(),
          steps: createSteps(2),
        };

        const expectation = {
          ...EXPECTATION,
        };

        const trap = vi.fn((): never => {
          throw new Error(
            "Wrapper proxy trap must not execute.",
          );
        });

        function proxied<T extends object>(
          value: T,
        ): T {
          return new Proxy(value, {
            get: trap,
            ownKeys: trap,
            getPrototypeOf: trap,
            getOwnPropertyDescriptor: trap,
            has: trap,
          });
        }

        const candidate =
          target === "aggregate"
            ? proxied(input)
            : target === "parent"
              ? {
                  ...input,
                  path: proxied(input.path),
                }
              : target === "step"
                ? {
                    ...input,
                    steps: [
                      input.steps[0],
                      proxied(input.steps[1]),
                    ],
                  }
                : target === "collection"
                  ? {
                      ...input,
                      steps: proxied(input.steps),
                    }
                  : input;

        expectError(() =>
          assertGrowthPathAggregateMembership(
            candidate,

            target === "expectation"
              ? proxied(expectation)
              : expectation,
          ),
        );

        expect(trap).not.toHaveBeenCalled();
      },
    );
  }
});

/* =========================================================
   Aggregate collection structure
========================================================= */

describe("Path aggregate collection integrity", () => {
  const invalidCollections: readonly unknown[] = [
    undefined,
    null,
    "",
    123,
    true,
    {},
    new Map(),
    new Set(),
  ];

  it.each(
    invalidCollections.map(
      (value, index) => ({ value, index }),
    ),
  )(
    "rejects malformed steps collection $index",
    ({ value }) => {
      expectError(() =>
        assertGrowthPathAggregateMembership(
          {
            path: loadPath(),

            steps:
              value as readonly GrowthLoadedPathStep[],
          },
          EXPECTATION,
        ),
      );
    },
  );

  it("rejects sparse step collections", () => {
    const steps = createSteps(3);

    delete steps[1];

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    );
  });

  it.each([false, true])(
    "rejects collection index accessor (enumerable=%s)",
    (enumerable) => {
      const steps = createSteps(3);

      const getter = vi.fn((): never => {
        throw new Error(
          "Collection getter must not execute.",
        );
      });

      Object.defineProperty(
        steps,
        "1",
        {
          configurable: true,
          enumerable,
          get: getter,
        },
      );

      expectError(() =>
        assertGrowthPathAggregateMembership(
          {
            path: loadPath(),
            steps,
          },
          EXPECTATION,
        ),
      );

      expect(getter).not.toHaveBeenCalled();
    },
  );

  it("rejects a custom collection iterator", () => {
    const steps = createSteps(3);

    const iterator = vi.fn((): never => {
      throw new Error(
        "Custom iterator must not execute.",
      );
    });

    Object.defineProperty(
      steps,
      Symbol.iterator,
      {
        configurable: true,
        value: iterator,
      },
    );

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    );

    expect(iterator).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "rejects extra collection properties (enumerable=%s)",
    (enumerable) => {
      const steps = createSteps(3);

      Object.defineProperty(
        steps,
        "unexpectedProperty",
        {
          enumerable,
          value: true,
        },
      );

      expectError(() =>
        assertGrowthPathAggregateMembership(
          {
            path: loadPath(),
            steps,
          },
          EXPECTATION,
        ),
      );
    },
  );

  it("rejects array subclasses", () => {
    class StepCollection extends Array<
      GrowthLoadedPathStep
    > {}

    const steps = new StepCollection();

    steps.push(...createSteps(3));

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    );
  });
});

/* =========================================================
   Strict wrapper property boundaries
========================================================= */

describe("Path aggregate strict wrapper boundaries", () => {
  const targets = [
    "aggregate",
    "expectation",
    "parent",
    "step",
  ] as const;

  const corruptions: ReadonlyArray<{
    name: string;
    apply: (wrapper: object) => void;
  }> = [
    {
      name: "extra enumerable property",
      apply: (wrapper) => {
        Object.defineProperty(
          wrapper,
          "unexpectedProperty",
          {
            value: true,
            enumerable: true,
          },
        );
      },
    },
    {
      name: "extra hidden property",
      apply: (wrapper) => {
        Object.defineProperty(
          wrapper,
          "unexpectedProperty",
          {
            value: true,
            enumerable: false,
          },
        );
      },
    },
    {
      name: "extra symbol property",
      apply: (wrapper) => {
        Object.defineProperty(
          wrapper,
          Symbol("unexpected"),
          {
            value: true,
            enumerable: true,
          },
        );
      },
    },
    {
      name: "custom prototype",
      apply: (wrapper) => {
        Object.setPrototypeOf(
          wrapper,
          { inheritedProperty: true },
        );
      },
    },
    {
      name: "class prototype",
      apply: (wrapper) => {
        class InvalidWrapper {}

        Object.setPrototypeOf(
          wrapper,
          InvalidWrapper.prototype,
        );
      },
    },
  ];

  for (const target of targets) {
    for (const corruption of corruptions) {
      it(
        `rejects ${corruption.name} on ${target}`,
        () => {
          const input = {
            path: loadPath(),
            steps: createSteps(2),
          };

          const expectation = {
            ...EXPECTATION,
          };

          const wrapper =
            target === "aggregate"
              ? input
              : target === "expectation"
                ? expectation
                : target === "parent"
                  ? input.path
                  : input.steps[1];

          corruption.apply(wrapper);

          expectError(() =>
            assertGrowthPathAggregateMembership(
              input,
              expectation,
            ),
          );
        },
      );
    }
  }
});

/* =========================================================
   Valid wrapper compatibility
========================================================= */

describe("Path aggregate valid wrapper compatibility", () => {
  for (const target of [
    "aggregate",
    "expectation",
    "parent",
    "step",
  ] as const) {
    for (const mode of [
      "frozen",
      "sealed",
      "nonextensible",
      "null prototype",
    ] as const) {
      it(
        `accepts ${mode} ${target} wrapper`,
        () => {
          const input = {
            path: loadPath(),
            steps: createSteps(2),
          };

          const expectation = {
            ...EXPECTATION,
          };

          const wrapper =
            target === "aggregate"
              ? input
              : target === "expectation"
                ? expectation
                : target === "parent"
                  ? input.path
                  : input.steps[1];

          if (mode === "frozen") {
            Object.freeze(wrapper);
          } else if (mode === "sealed") {
            Object.seal(wrapper);
          } else if (mode === "nonextensible") {
            Object.preventExtensions(wrapper);
          } else {
            Object.setPrototypeOf(
              wrapper,
              null,
            );
          }

          expect(() =>
            assertGrowthPathAggregateMembership(
              input,
              expectation,
            ),
          ).not.toThrow();
        },
      );
    }
  }

  for (const mode of [
    "frozen",
    "sealed",
    "nonextensible",
  ] as const) {
    it.each([0, 1, 200])(
      `accepts ${mode} collection containing %i steps`,
      (count) => {
        const steps = createSteps(count);

        if (mode === "frozen") {
          Object.freeze(steps);
        } else if (mode === "sealed") {
          Object.seal(steps);
        } else {
          Object.preventExtensions(steps);
        }

        expect(() =>
          assertGrowthPathAggregateMembership(
            {
              path: loadPath(),
              steps,
            },
            EXPECTATION,
          ),
        ).not.toThrow();
      },
    );
  }
});

/* =========================================================
   Firestore-style reference compatibility
========================================================= */

describe("Path aggregate reference object compatibility", () => {
  class ReferenceLike {
    constructor(
      private readonly identifier: string,
      private readonly documentPath: string,
    ) {}

    get id(): string {
      return this.identifier;
    }

    get path(): string {
      return this.documentPath;
    }
  }

  for (const target of [
    "parent",
    "active step",
    "archived step",
  ] as const) {
    for (const frozen of [false, true]) {
      it(
        `accepts class reference on ${target} (frozen=${frozen})`,
        () => {
          const path = loadPath();

          const step = loadStep(
            createStep(0, {
              ...(target === "archived step"
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            }),
          );

          const original =
            target === "parent"
              ? path.reference
              : step.reference;

          const reference = new ReferenceLike(
            original.id,
            original.path,
          );

          if (frozen) {
            Object.freeze(reference);
          }

          const replacement =
            reference as unknown as DocumentReference;

          expect(() =>
            assertGrowthPathAggregateMembership(
              {
                path:
                  target === "parent"
                    ? {
                        ...path,
                        reference: replacement,
                      }
                    : path,

                steps: [
                  target !== "parent"
                    ? {
                        ...step,
                        reference: replacement,
                      }
                    : step,
                ],
              },
              EXPECTATION,
            ),
          ).not.toThrow();
        },
      );
    }
  }
});

/* =========================================================
   Collection descriptor edge cases
========================================================= */

describe("Path aggregate collection descriptor boundaries", () => {
  it.each([
    "01",
    "-1",
    "1.5",
    "NaN",
    "Infinity",
    "4294967295",
  ])(
    "rejects noncanonical collection index %s",
    (key) => {
      const steps = createSteps(3);

      Object.defineProperty(
        steps,
        key,
        {
          value: loadStep(createStep(4)),
          enumerable: true,
        },
      );

      expectError(() =>
        assertGrowthPathAggregateMembership(
          {
            path: loadPath(),
            steps,
          },
          EXPECTATION,
        ),
      );
    },
  );

  it("rejects a sparse collection disguised by an extra property", () => {
    const steps = createSteps(3);

    delete steps[1];

    Object.defineProperty(
      steps,
      "unexpectedProperty",
      {
        value: loadStep(createStep(1)),
        enumerable: true,
      },
    );

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects a nonenumerable collection index", () => {
    const steps = createSteps(3);

    Object.defineProperty(
      steps,
      "1",
      {
        value: steps[1],
        enumerable: false,
      },
    );

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects a collection with a null prototype", () => {
    const steps = createSteps(3);

    Object.setPrototypeOf(
      steps,
      null,
    );

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps,
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects a revoked collection proxy", () => {
    const revocable = Proxy.revocable(
      createSteps(3),
      {},
    );

    revocable.revoke();

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: loadPath(),
          steps: revocable.proxy,
        },
        EXPECTATION,
      ),
    );
  });

  it("rejects a revoked parent wrapper proxy", () => {
    const revocable = Proxy.revocable(
      loadPath(),
      {},
    );

    revocable.revoke();

    expectError(() =>
      assertGrowthPathAggregateMembership(
        {
          path: revocable.proxy,
          steps: [],
        },
        EXPECTATION,
      ),
    );
  });
});
