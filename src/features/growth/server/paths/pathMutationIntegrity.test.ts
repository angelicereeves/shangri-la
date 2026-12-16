import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  assertGrowthPathMutationIntegrity,
  assertGrowthPathStepMutationIntegrity,
} from "./pathMutationIntegrity";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-1";
const PATH_ID = "path-1";
const STEP_ID = "step-1";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";
const LATER_AT = "2026-12-16T13:00:00.000Z";

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: PATH_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: 7,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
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
    version: 3,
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

/* =========================================================
   Shared integrity test contracts
========================================================= */

type TestEntity = GrowthPath | GrowthPathStep;

interface IntegrityHarness {
  readonly name: string;
  readonly id: string;
  readonly fixture: () => TestEntity;
  readonly assertIntegrity: (
    stored: TestEntity,
    candidate: TestEntity,
    documentId: string,
    userId: string,
  ) => void;
}

const harnesses: IntegrityHarness[] = [
  {
    name: "path",
    id: PATH_ID,
    fixture: createPath,

    assertIntegrity: (
      stored,
      candidate,
      documentId,
      userId,
    ) => {
      assertGrowthPathMutationIntegrity(
        stored as GrowthPath,
        candidate as GrowthPath,
        documentId,
        userId,
      );
    },
  },
  {
    name: "step",
    id: STEP_ID,
    fixture: createStep,

    assertIntegrity: (
      stored,
      candidate,
      documentId,
      userId,
    ) => {
      assertGrowthPathStepMutationIntegrity(
        stored as GrowthPathStep,
        candidate as GrowthPathStep,
        documentId,
        userId,
      );
    },
  },
];

/* =========================================================
   Shared immutable metadata enforcement
========================================================= */

describe.each(harnesses)(
  "Development $name mutation metadata integrity",
  (harness) => {
    it("accepts an unchanged entity", () => {
      const stored = harness.fixture();

      expect(() =>
        harness.assertIntegrity(
          stored,
          structuredClone(stored),
          harness.id,
          USER_ID,
        ),
      ).not.toThrow();
    });

    it("accepts a descriptive change", () => {
      const stored = harness.fixture();

      const candidate = {
        ...stored,
        description: "Updated description.",
      };

      expect(() =>
        harness.assertIntegrity(
          stored,
          candidate,
          harness.id,
          USER_ID,
        ),
      ).not.toThrow();
    });

    const protectedChanges = [
      {
        name: "entity identifier",
        changes: { id: "different-entity" },
      },
      {
        name: "user ownership",
        changes: { userId: "different-user" },
      },
      {
        name: "schema version",
        changes: { schemaVersion: 2 },
      },
      {
        name: "creation timestamp",
        changes: {
          createdAt: "2026-12-16T09:00:00.000Z",
        },
      },
      {
        name: "advanced version",
        changes: { version: 100 },
      },
      {
        name: "reduced version",
        changes: { version: 1 },
      },
      {
        name: "advanced update timestamp",
        changes: { updatedAt: LATER_AT },
      },
      {
        name: "reduced update timestamp",
        changes: { updatedAt: ARCHIVED_AT },
      },
    ];

    it.each(protectedChanges)(
      "rejects a changed $name",
      ({ changes }) => {
        const stored = harness.fixture();

        const candidate = {
          ...stored,
          ...changes,
        };

        expect(() =>
          harness.assertIntegrity(
            stored,
            candidate,
            harness.id,
            USER_ID,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );
      },
    );

    const invalidMetadata = [
      {
        name: "empty identifier",
        changes: { id: "" },
      },
      {
        name: "empty owner",
        changes: { userId: "" },
      },
      {
        name: "zero schema version",
        changes: { schemaVersion: 0 },
      },
      {
        name: "zero entity version",
        changes: { version: 0 },
      },
      {
        name: "negative entity version",
        changes: { version: -1 },
      },
      {
        name: "fractional entity version",
        changes: { version: 1.5 },
      },
      {
        name: "unsafe entity version",
        changes: {
          version: Number.MAX_SAFE_INTEGER + 1,
        },
      },
      {
        name: "invalid creation timestamp",
        changes: { createdAt: "invalid" },
      },
      {
        name: "invalid update timestamp",
        changes: { updatedAt: "invalid" },
      },
      {
        name: "update before creation",
        changes: {
          updatedAt: "2026-12-16T07:00:00.000Z",
        },
      },
      {
        name: "archive before creation",
        changes: {
          archivedAt: "2026-12-16T07:00:00.000Z",
        },
      },
      {
        name: "archive after update",
        changes: {
          archivedAt: LATER_AT,
        },
      },
    ];

    const invalidControlledMetadata =
      invalidMetadata.filter(
        ({ name }) =>
          name !== "archive before creation" &&
          name !== "archive after update",
      );

    it.each(invalidControlledMetadata)(
      "rejects candidate $name",
      ({ changes }) => {
        const stored = harness.fixture();

        const candidate = {
          ...stored,
          ...changes,
        };

        expect(() =>
          harness.assertIntegrity(
            stored,
            candidate,
            harness.id,
            USER_ID,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );
      },
    );

    it.each(invalidMetadata)(
      "rejects stored $name",
      ({ changes }) => {
        const stored = {
          ...harness.fixture(),
          ...changes,
        };

        expect(() =>
          harness.assertIntegrity(
            stored,
            structuredClone(stored),
            harness.id,
            USER_ID,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );
      },
    );

    it("rejects an incorrect document identity expectation", () => {
      const stored = harness.fixture();

      expect(() =>
        harness.assertIntegrity(
          stored,
          structuredClone(stored),
          "different-document",
          USER_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it("rejects an incorrect ownership expectation", () => {
      const stored = harness.fixture();

      expect(() =>
        harness.assertIntegrity(
          stored,
          structuredClone(stored),
          harness.id,
          "different-user",
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it("rejects matching but unauthorized ownership", () => {
      const stored = {
        ...harness.fixture(),
        userId: "different-user",
      };

      expect(() =>
        harness.assertIntegrity(
          stored,
          structuredClone(stored),
          harness.id,
          USER_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it("rejects matching but incorrect document identifiers", () => {
      const stored = {
        ...harness.fixture(),
        id: "different-entity",
      };

      expect(() =>
        harness.assertIntegrity(
          stored,
          structuredClone(stored),
          harness.id,
          USER_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it("accepts valid archival metadata", () => {
      const stored = harness.fixture();

      const candidate = {
        ...stored,
        archivedAt: ARCHIVED_AT,
      };

      expect(() =>
        harness.assertIntegrity(
          stored,
          candidate,
          harness.id,
          USER_ID,
        ),
      ).not.toThrow();
    });

    it("accepts removal of valid archival metadata", () => {
      const stored = {
        ...harness.fixture(),
        archivedAt: ARCHIVED_AT,
      };

      const candidate = { ...stored };

      const {
        archivedAt: _archivedAt,
        ...restored
      } = candidate;

      expect(() =>
        harness.assertIntegrity(
          stored,
          restored,
          harness.id,
          USER_ID,
        ),
      ).not.toThrow();
    });

    it("accepts unchanged maximum-version metadata", () => {
      const stored = {
        ...harness.fixture(),
        version: Number.MAX_SAFE_INTEGER,
      };

      expect(() =>
        harness.assertIntegrity(
          stored,
          structuredClone(stored),
          harness.id,
          USER_ID,
        ),
      ).not.toThrow();
    });

    it("does not mutate either supplied entity", () => {
      const stored = Object.freeze(
        harness.fixture(),
      );

      const candidate = Object.freeze({
        ...structuredClone(stored),
        notes: "Updated notes.",
      });

      const originalStored =
        structuredClone(stored);

      const originalCandidate =
        structuredClone(candidate);

      harness.assertIntegrity(
        stored,
        candidate,
        harness.id,
        USER_ID,
      );

      expect(stored)
        .toStrictEqual(originalStored);

      expect(candidate)
        .toStrictEqual(originalCandidate);
    });
  },
);

/* =========================================================
   Immutable development path parent
========================================================= */

describe("Development path step immutable parent", () => {
  const replacementParents = [
    "different-path",
    "path-2",
    "PATH-1",
    "path-10",
    "path-1-extra",
    "",
    " ",
    "/",
    ".",
    "..",
    "path-1/child",
    "__reserved__",
    null,
    undefined,
    123,
    {},
    [],
  ];

  it.each(replacementParents)(
    "rejects replacement parent %j",
    (pathId) => {
      const stored = createStep();

      const candidate = {
        ...stored,
        pathId,
      } as GrowthPathStep;

      expect(() =>
        assertGrowthPathStepMutationIntegrity(
          stored,
          candidate,
          STEP_ID,
          USER_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );

  it("accepts an unchanged parent", () => {
    const stored = createStep();

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        structuredClone(stored),
        STEP_ID,
        USER_ID,
      ),
    ).not.toThrow();
  });

  it("rejects parent reassignment alongside a valid title change", () => {
    const stored = createStep();

    const candidate = {
      ...stored,
      title: "Updated step title",
      pathId: "different-path",
    };

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        candidate,
        STEP_ID,
        USER_ID,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects parent reassignment alongside archival", () => {
    const stored = createStep();

    const candidate = {
      ...stored,
      pathId: "different-path",
      archivedAt: ARCHIVED_AT,
    };

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        candidate,
        STEP_ID,
        USER_ID,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects parent reassignment alongside restoration", () => {
    const stored = createStep({
      archivedAt: ARCHIVED_AT,
    });

    const candidate = {
      ...stored,
      pathId: "different-path",
    };

    delete candidate.archivedAt;

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        candidate,
        STEP_ID,
        USER_ID,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("preserves the original parent after rejection", () => {
    const stored = Object.freeze(createStep());

    const candidate = Object.freeze({
      ...stored,
      pathId: "different-path",
    });

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        candidate,
        STEP_ID,
        USER_ID,
      ),
    ).toThrow();

    expect(stored.pathId).toBe(PATH_ID);

    expect(candidate.pathId)
      .toBe("different-path");
  });
});

/* =========================================================
   Permitted domain field changes
========================================================= */

describe("Development path permitted domain changes", () => {
  const pathChanges: {
    name: string;
    changes: Partial<GrowthPath>;
  }[] = [
    {
      name: "title",
      changes: {
        title: "Learn JavaScript",
        normalizedTitle: "learn javascript",
      },
    },
    {
      name: "description",
      changes: {
        description: "Updated description.",
      },
    },
    {
      name: "notes",
      changes: {
        notes: "Updated notes.",
      },
    },
    {
      name: "favorite",
      changes: { favorite: true },
    },
    {
      name: "tags",
      changes: { tagIds: ["tag-1"] },
    },
    {
      name: "skills",
      changes: { skillIds: ["skill-1"] },
    },
    {
      name: "organization",
      changes: {
        organization: {
          kind: "domain",
          id: "domain-1",
        },
      },
    },
    {
      name: "target completion date",
      changes: {
        targetCompletionDate: "2027-01-01",
      },
    },
  ];

  it.each(pathChanges)(
    "permits a path $name change at the identity boundary",
    ({ changes }) => {
      const stored = createPath();

      const candidate = {
        ...stored,
        ...changes,
      };

      expect(() =>
        assertGrowthPathMutationIntegrity(
          stored,
          candidate,
          PATH_ID,
          USER_ID,
        ),
      ).not.toThrow();
    },
  );

  const stepChanges: {
    name: string;
    changes: Partial<GrowthPathStep>;
  }[] = [
    {
      name: "title",
      changes: { title: "Updated title" },
    },
    {
      name: "description",
      changes: {
        description: "Updated description.",
      },
    },
    {
      name: "notes",
      changes: {
        notes: "Updated notes.",
      },
    },
    {
      name: "order",
      changes: { order: 2 },
    },
    {
      name: "dependencies",
      changes: {
        dependencyIds: ["step-2"],
      },
    },
    {
      name: "skills",
      changes: {
        skillIds: ["skill-1"],
      },
    },
    {
      name: "learning associations",
      changes: {
        learningItemIds: ["learning-1"],
      },
    },
    {
      name: "practice associations",
      changes: {
        practiceSessionIds: ["practice-1"],
      },
    },
    {
      name: "target completion date",
      changes: {
        targetCompletionDate: "2027-01-01",
      },
    },
    {
      name: "status",
      changes: {
        status: "in-progress",
      },
    },
  ];

  it.each(stepChanges)(
    "permits a step $name change at the identity boundary",
    ({ changes }) => {
      const stored = createStep();

      const candidate = {
        ...stored,
        ...changes,
      };

      expect(() =>
        assertGrowthPathStepMutationIntegrity(
          stored,
          candidate,
          STEP_ID,
          USER_ID,
        ),
      ).not.toThrow();
    },
  );
});

/* =========================================================
   Intermediate lifecycle candidates
========================================================= */

describe("Development path intermediate lifecycle candidates", () => {
  it("accepts pending path archival at the identity boundary", () => {
    const stored = createPath();

    const candidate = {
      ...stored,
      archivedAt: LATER_AT,
    };

    expect(() =>
      assertGrowthPathMutationIntegrity(
        stored,
        candidate,
        PATH_ID,
        USER_ID,
      ),
    ).not.toThrow();
  });

  it("accepts pending step archival at the identity boundary", () => {
    const stored = createStep();

    const candidate = {
      ...stored,
      archivedAt: LATER_AT,
    };

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        candidate,
        STEP_ID,
        USER_ID,
      ),
    ).not.toThrow();
  });

  it("accepts a pending path start at the identity boundary", () => {
    const stored = createPath();

    const candidate: GrowthPath = {
      ...stored,
      status: "active",
      startedAt: LATER_AT,
    };

    expect(() =>
      assertGrowthPathMutationIntegrity(
        stored,
        candidate,
        PATH_ID,
        USER_ID,
      ),
    ).not.toThrow();
  });

  it("accepts pending step completion at the identity boundary", () => {
    const stored = createStep();

    const candidate: GrowthPathStep = {
      ...stored,
      status: "completed",
      completedAt: LATER_AT,
    };

    expect(() =>
      assertGrowthPathStepMutationIntegrity(
        stored,
        candidate,
        STEP_ID,
        USER_ID,
      ),
    ).not.toThrow();
  });
});
