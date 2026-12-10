import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalRevision,
} from "@/types/goalRevision";

import type {
  GoalRevisionType,
} from "./goalRevisionIntegrity";

import {
  validateGoalRevisionHistory,
} from "./goalRevisionIntegrity";

import {
  createGoalRevisionIntegrityFixture,
  createRevisionIntegrityContext,
  createConfigurationRevision,
  createMeasurementRevision,
  createPlanningRevision,
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

const context = createRevisionIntegrityContext();

const revisionTypes = [
  "configuration",
  "measurement",
  "planning",
  "structure",
] as const satisfies readonly GoalRevisionType[];

/* =========================================================
   History fixtures
   ========================================================= */

function createHistoryRevision(
  type: GoalRevisionType,
  revision: number,
): GoalRevision {
  const metadata = {
    id: `${type}-${revision}`,
    operationId: `${type}-operation-${revision}`,

    revision,

    previousRevision:
      revision === 1 ? null : revision - 1,

    createdAt: new Date(
      Date.parse("2026-12-07T10:00:00Z") +
        revision * 1000,
    ).toISOString(),
  };

  switch (type) {
    case "configuration":
      return createConfigurationRevision(metadata);

    case "measurement":
      return createMeasurementRevision({
        ...metadata,

        transition:
          revision === 1
            ? {
                type: "initial",
                initialState: {
                  type: "completion",
                  isComplete: false,
                },
              }
            : {
                type: "inherited",
                sourceRevision: revision - 1,
              },
      });

    case "planning":
      return createPlanningRevision(metadata);

    case "structure":
      return createStructuralRevision({
        ...metadata,
        structuralVersion: revision,
      });
  }
}

function createHistory(
  type: GoalRevisionType,
  length: number,
): GoalRevision[] {
  return Array.from(
    { length },
    (_, index) =>
      createHistoryRevision(type, index + 1),
  );
}

function getIssueCodes(
  type: GoalRevisionType,
  revisions: readonly GoalRevision[],
) {
  return validateGoalRevisionHistory(
    type,
    revisions,
    context,
  ).issues.map((issue) => issue.code);
}

/* =========================================================
   Valid historical sequences
   ========================================================= */

describe("Valid revision histories", () => {
  it.each(revisionTypes)(
    "accepts an initial %s revision",
    (type) => {
      expect(
        validateGoalRevisionHistory(
          type,
          createHistory(type, 1),
          context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(revisionTypes)(
    "accepts a complete %s history",
    (type) => {
      expect(
        validateGoalRevisionHistory(
          type,
          createHistory(type, 10),
          context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(revisionTypes)(
    "accepts reversed %s histories",
    (type) => {
      expect(
        validateGoalRevisionHistory(
          type,
          createHistory(type, 10).reverse(),
          context,
        ).valid,
      ).toBe(true);
    },
  );

  it.each(revisionTypes)(
    "accepts equal creation timestamps for %s",
    (type) => {
      const revisions = createHistory(type, 5)
        .map((revision) => ({
          ...revision,
          createdAt: "2026-12-07T10:00:00Z",
        }));

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        ).valid,
      ).toBe(true);
    },
  );

  it.each(revisionTypes)(
    "preserves independent effective dates for %s",
    (type) => {
      const revisions = createHistory(type, 3)
        .map((revision, index) => ({
          ...revision,

          effectiveDateKey: [
            "2026-12-07",
            "2026-12-05",
            "2026-12-06",
          ][index]!,
        }));

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        ).valid,
      ).toBe(true);
    },
  );

  it("preserves independent structural version numbering", () => {
    const revisions = [
      createStructuralRevision({
        id: "structure-1",
        revision: 1,
        structuralVersion: 3,
      }),

      createStructuralRevision({
        id: "structure-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 7,
      }),

      createStructuralRevision({
        id: "structure-3",
        revision: 3,
        previousRevision: 2,
        structuralVersion: 12,
      }),
    ];

    expect(
      validateGoalRevisionHistory(
        "structure",
        revisions,
        context,
      ).valid,
    ).toBe(true);
  });

  it("compares timestamp instants rather than string ordering", () => {
    const revisions = [
      createConfigurationRevision({
        id: "configuration-1",
        createdAt: "2026-12-07T11:00:00+01:00",
      }),

      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,
        createdAt: "2026-12-07T10:00:00Z",
      }),
    ];

    expect(
      validateGoalRevisionHistory(
        "configuration",
        revisions,
        context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Missing revisions
   ========================================================= */

describe("Missing revision history", () => {
  it.each(revisionTypes)(
    "rejects empty %s histories",
    (type) => {
      expect(
        validateGoalRevisionHistory(
          type,
          [],
          context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "empty_revision_history",
            revisionType: type,
            expectedRevision: 1,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "detects a missing initial %s revision",
    (type) => {
      const revisions = createHistory(type, 3)
        .filter((revision) => revision.revision !== 1);

      expect(
        getIssueCodes(type, revisions),
      ).toEqual([
        "missing_initial_revision",
        "missing_revision_range",
      ]);
    },
  );

  it.each(revisionTypes)(
    "detects an internal gap in %s history",
    (type) => {
      const revisions = createHistory(type, 5)
        .filter((revision) => revision.revision !== 3);

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "missing_revision_range",
            revisionType: type,
            expectedRevision: 3,
            missingFromRevision: 3,
            missingThroughRevision: 3,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "compresses consecutive missing %s revisions",
    (type) => {
      const revisions = createHistory(type, 10)
        .filter(
          (revision) =>
            revision.revision < 3 ||
            revision.revision > 7,
        );

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        ).issues,
      ).toEqual([
        {
          code: "missing_revision_range",
          revisionType: type,
          expectedRevision: 3,
          missingFromRevision: 3,
          missingThroughRevision: 7,
        },
      ]);
    },
  );

  it("reports multiple independent missing ranges", () => {
    const revisions = createHistory(
      "configuration",
      10,
    ).filter(
      (revision) =>
        ![2, 3, 6, 8, 9].includes(
          revision.revision,
        ),
    );

    const result = validateGoalRevisionHistory(
      "configuration",
      revisions,
      context,
    );

    expect(result.issues).toEqual([
      {
        code: "missing_revision_range",
        revisionType: "configuration",
        expectedRevision: 2,
        missingFromRevision: 2,
        missingThroughRevision: 3,
      },
      {
        code: "missing_revision_range",
        revisionType: "configuration",
        expectedRevision: 6,
        missingFromRevision: 6,
        missingThroughRevision: 6,
      },
      {
        code: "missing_revision_range",
        revisionType: "configuration",
        expectedRevision: 8,
        missingFromRevision: 8,
        missingThroughRevision: 9,
      },
    ]);
  });

  it("handles extremely large missing ranges without expanding them", () => {
    const revisions = [
      createConfigurationRevision(),

      createConfigurationRevision({
        id: "configuration-maximum",
        revision: Number.MAX_SAFE_INTEGER,
        previousRevision:
          Number.MAX_SAFE_INTEGER - 1,
      }),
    ];

    expect(
      validateGoalRevisionHistory(
        "configuration",
        revisions,
        context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision_range",
        revisionType: "configuration",
        expectedRevision: 2,
        missingFromRevision: 2,
        missingThroughRevision:
          Number.MAX_SAFE_INTEGER - 1,
      },
    ]);
  });
});

/* =========================================================
   Duplicate revisions
   ========================================================= */

describe("Duplicate historical revisions", () => {
  it.each(revisionTypes)(
    "rejects duplicate %s document IDs",
    (type) => {
      const revisions = createHistory(type, 3)
        .map((revision) => ({
          ...revision,
          id: "duplicate-id",
        }));

      const issues = getIssueCodes(
        type,
        revisions,
      );

      expect(issues).toEqual([
        "duplicate_revision_id",
        "duplicate_revision_id",
      ]);
    },
  );

  it.each(revisionTypes)(
    "rejects duplicate %s revision numbers",
    (type) => {
      const revisions = createHistory(type, 3);

      const duplicate = {
        ...createHistoryRevision(type, 2),
        id: "duplicate-revision",
      };

      const issues = getIssueCodes(
        type,
        [...revisions, duplicate],
      );

      expect(issues).toContain(
        "duplicate_revision_number",
      );

      expect(issues).not.toContain(
        "duplicate_revision_id",
      );
    },
  );

  it.each(revisionTypes)(
    "rejects repeated instances of the same %s document",
    (type) => {
      const revision = createHistoryRevision(
        type,
        1,
      );

      const issues = getIssueCodes(
        type,
        [revision, revision],
      );

      expect(issues).toContain(
        "duplicate_revision_id",
      );

      expect(issues).toContain(
        "duplicate_revision_number",
      );
    },
  );

  it("rejects duplicate structural versions independently", () => {
    const revisions = [
      createStructuralRevision({
        id: "structure-1",
        structuralVersion: 5,
      }),

      createStructuralRevision({
        id: "structure-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 5,
      }),
    ];

    expect(
      validateGoalRevisionHistory(
        "structure",
        revisions,
        context,
      ).issues,
    ).toEqual([
      {
        code: "duplicate_structural_version",
        revisionType: "structure",
        expectedRevision: 5,
        revisionId: "structure-2",
      },
    ]);
  });

  it("reports all applicable duplicate structural violations", () => {
    const revision = createStructuralRevision();

    expect(
      getIssueCodes(
        "structure",
        [revision, revision],
      ),
    ).toEqual([
      "duplicate_revision_id",
      "duplicate_revision_number",
      "duplicate_structural_version",
    ]);
  });
});

/* =========================================================
   Ownership and revision type isolation
   ========================================================= */

describe("Historical identity isolation", () => {
  it.each(revisionTypes)(
    "rejects foreign ownership in %s histories",
    (type) => {
      const revisions = createHistory(type, 3)
        .map((revision) =>
          revision.revision === 2
            ? {
                ...revision,
                userId: "another-user",
              }
            : revision,
        );

      expect(
        getIssueCodes(type, revisions),
      ).toEqual([
        "revision_ownership_mismatch",
        "missing_revision_range",
      ]);
    },
  );

  it.each(revisionTypes)(
    "rejects foreign goals in %s histories",
    (type) => {
      const revisions = createHistory(type, 3)
        .map((revision) =>
          revision.revision === 2
            ? {
                ...revision,
                goalId: "another-goal",
              }
            : revision,
        );

      expect(
        getIssueCodes(type, revisions),
      ).toEqual([
        "revision_goal_mismatch",
        "missing_revision_range",
      ]);
    },
  );

  it.each(revisionTypes)(
    "rejects incompatible types in %s histories",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const foreignType = revisionTypes.find(
        (candidate) => candidate !== type,
      )!;

      expect(
        getIssueCodes(
          type,
          [
            fixture[type],
            fixture[foreignType],
          ],
        ),
      ).toEqual([
        "revision_type_mismatch",
      ]);
    },
  );

  it("does not allow foreign documents to satisfy missing revisions", () => {
    const revisions = [
      createConfigurationRevision(),

      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,
        userId: "another-user",
      }),

      createConfigurationRevision({
        id: "configuration-3",
        revision: 3,
        previousRevision: 2,
      }),
    ];

    const result = validateGoalRevisionHistory(
      "configuration",
      revisions,
      context,
    );

    expect(result.issues).toContainEqual({
      code: "missing_revision_range",
      revisionType: "configuration",
      expectedRevision: 2,
      missingFromRevision: 2,
      missingThroughRevision: 2,
    });
  });
});

/* =========================================================
   Predecessor integrity
   ========================================================= */

describe("Historical predecessor integrity", () => {
  it.each(revisionTypes)(
    "rejects a predecessor on the initial %s revision",
    (type) => {
      const revision = {
        ...createHistoryRevision(type, 1),
        previousRevision: 1,
      };

      expect(
        getIssueCodes(type, [revision]),
      ).toEqual([
        "invalid_predecessor",
      ]);
    },
  );

  it.each(revisionTypes)(
    "rejects an absent predecessor on a subsequent %s revision",
    (type) => {
      const revisions = createHistory(type, 3)
        .map((revision) =>
          revision.revision === 2
            ? {
                ...revision,
                previousRevision: null,
              }
            : revision,
        );

      expect(
        getIssueCodes(type, revisions),
      ).toEqual([
        "invalid_predecessor",
      ]);
    },
  );

  it.each(revisionTypes)(
    "rejects skipped predecessor references in %s histories",
    (type) => {
      const revisions = createHistory(type, 3)
        .map((revision) =>
          revision.revision === 3
            ? {
                ...revision,
                previousRevision: 1,
              }
            : revision,
        );

      expect(
        getIssueCodes(type, revisions),
      ).toEqual([
        "invalid_predecessor",
      ]);
    },
  );
});

/* =========================================================
   Historical timestamp integrity
   ========================================================= */

describe("Historical timestamp integrity", () => {
  it.each(revisionTypes)(
    "rejects timestamp regression in %s histories",
    (type) => {
      const revisions = createHistory(type, 2)
        .map((revision) =>
          revision.revision === 2
            ? {
                ...revision,
                createdAt: "2026-12-06T10:00:00Z",
              }
            : revision,
        );

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        ).issues,
      ).toEqual([
        {
          code: "revision_timestamp_regression",
          revisionType: type,
          expectedRevision: 2,
          revisionId: `${type}-2`,
          previousRevisionId: `${type}-1`,
          previousRevision: 1,
        },
      ]);
    },
  );

  it("reports multiple timestamp regressions", () => {
    const revisions = createHistory(
      "configuration",
      4,
    ).map((revision) => ({
      ...revision,

      createdAt: new Date(
        Date.parse("2026-12-07T10:00:00Z") -
          revision.revision * 1000,
      ).toISOString(),
    }));

    expect(
      getIssueCodes(
        "configuration",
        revisions,
      ),
    ).toEqual([
      "revision_timestamp_regression",
      "revision_timestamp_regression",
      "revision_timestamp_regression",
    ]);
  });

  it("does not infer timestamp regressions across missing predecessors", () => {
    const revisions = [
      createConfigurationRevision({
        createdAt: "2026-12-07T10:00:00Z",
      }),

      createConfigurationRevision({
        id: "configuration-3",
        revision: 3,
        previousRevision: 2,
        createdAt: "2026-12-06T10:00:00Z",
      }),
    ];

    expect(
      getIssueCodes(
        "configuration",
        revisions,
      ),
    ).toEqual([
      "missing_revision_range",
    ]);
  });

  it("does not compare timestamps against ambiguous predecessors", () => {
    const revisions = [
      createConfigurationRevision({
        id: "configuration-1a",
        createdAt: "2026-12-08T10:00:00Z",
      }),

      createConfigurationRevision({
        id: "configuration-1b",
        createdAt: "2026-12-09T10:00:00Z",
      }),

      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,
        createdAt: "2026-12-07T10:00:00Z",
      }),
    ];

    expect(
      getIssueCodes(
        "configuration",
        revisions,
      ),
    ).toEqual([
      "duplicate_revision_number",
    ]);
  });
});

/* =========================================================
   Combined integrity failures
   ========================================================= */

describe("Combined historical integrity failures", () => {
  it("reports independent violations without stopping at the first failure", () => {
    const revisions = [
      createConfigurationRevision(),

      createConfigurationRevision({
        id: "configuration-3",
        revision: 3,
        previousRevision: 1,
      }),

      createConfigurationRevision({
        id: "configuration-3-duplicate",
        revision: 3,
        previousRevision: 2,
      }),

      createConfigurationRevision({
        id: "configuration-4",
        revision: 4,
        previousRevision: 3,
        userId: "another-user",
      }),
    ];

    const issues = getIssueCodes(
      "configuration",
      revisions,
    );

    expect(issues).toContain(
      "duplicate_revision_number",
    );

    expect(issues).toContain(
      "revision_ownership_mismatch",
    );

    expect(issues).toContain(
      "missing_revision_range",
    );

    expect(issues).toContain(
      "invalid_predecessor",
    );
  });
});

/* =========================================================
   Immutability and collection boundaries
   ========================================================= */

describe("History collection boundaries", () => {
  it.each(revisionTypes)(
    "does not mutate supplied %s histories",
    (type) => {
      const revisions = createHistory(type, 5)
        .reverse();

      const before = structuredClone(revisions);

      const frozen = Object.freeze(
        revisions.map(
          (revision) => Object.freeze(revision),
        ),
      );

      expect(
        validateGoalRevisionHistory(
          type,
          frozen,
          Object.freeze({ ...context }),
        ).valid,
      ).toBe(true);

      expect(frozen).toEqual(before);
    },
  );

  it("supports large complete histories", () => {
    const revisions = createHistory(
      "configuration",
      10_000,
    ).reverse();

    expect(
      validateGoalRevisionHistory(
        "configuration",
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("supports large histories containing missing ranges", () => {
    const revisions = createHistory(
      "planning",
      10_000,
    ).filter(
      (revision) =>
        revision.revision < 4000 ||
        revision.revision > 6000,
    );

    expect(
      validateGoalRevisionHistory(
        "planning",
        revisions,
        context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision_range",
        revisionType: "planning",
        expectedRevision: 4000,
        missingFromRevision: 4000,
        missingThroughRevision: 6000,
      },
    ]);
  });
});

/* =========================================================
   Large-scale historical continuity
   ========================================================= */

describe("Large-scale historical continuity", () => {
  const historySize = 20_000;

  it("P-001: validates a large unordered configuration history", () => {
    const revisions = createHistory(
      "configuration",
      historySize,
    );

    const unordered = [
      ...revisions.filter((_, index) => index % 2 === 0),
      ...revisions.filter((_, index) => index % 2 !== 0),
    ];

    expect(
      validateGoalRevisionHistory(
        "configuration",
        unordered,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("P-002: validates a large measurement history", () => {
    const revisions = createHistory(
      "measurement",
      historySize,
    ).reverse();

    expect(
      validateGoalRevisionHistory(
        "measurement",
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("P-003: compresses multiple gaps in a large planning history", () => {
    const revisions = createHistory(
      "planning",
      historySize,
    ).filter(
      ({ revision }) =>
        !(revision >= 2000 && revision <= 2999) &&
        !(revision >= 8000 && revision <= 9999) &&
        !(revision >= 15000 && revision <= 15999),
    ).reverse();

    expect(
      validateGoalRevisionHistory(
        "planning",
        revisions,
        context,
      ),
    ).toEqual({
      valid: false,
      issues: [
        {
          code: "missing_revision_range",
          revisionType: "planning",
          expectedRevision: 2000,
          missingFromRevision: 2000,
          missingThroughRevision: 2999,
        },
        {
          code: "missing_revision_range",
          revisionType: "planning",
          expectedRevision: 8000,
          missingFromRevision: 8000,
          missingThroughRevision: 9999,
        },
        {
          code: "missing_revision_range",
          revisionType: "planning",
          expectedRevision: 15000,
          missingFromRevision: 15000,
          missingThroughRevision: 15999,
        },
      ],
    });
  });

  it("P-004: validates a large structural revision history", () => {
    const revisions = createHistory(
      "structure",
      historySize,
    ).reverse();

    expect(
      validateGoalRevisionHistory(
        "structure",
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});