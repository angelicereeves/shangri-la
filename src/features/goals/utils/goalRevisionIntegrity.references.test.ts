import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalRevision,
} from "@/types/goalRevision";

import {
  validateGoalHistoricalRevisionReferences,
  validateGoalHistoricalRevisionCollectionReferences,
} from "./goalRevisionIntegrity";

import {
  createGoalRevisionIntegrityFixture,
  createConfigurationRevision,
  createMeasurementRevision,
  createPlanningRevision,
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

/* =========================================================
   Valid historical references
   ========================================================= */

describe("Valid historical references", () => {
  it.each([
    "configuration",
    "measurement",
    "planning",
    "structure",
  ] as const)(
    "accepts valid %s references",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        validateGoalHistoricalRevisionReferences(
          fixture[type],
          fixture.revisions,
          fixture.context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("accepts a complete initial revision collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        fixture.revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts an empty reference collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        [],
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it.each([
    "planning",
    "structure",
  ] as const)(
    "does not invent cross-revision references for %s",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        validateGoalHistoricalRevisionReferences(
          fixture[type],
          [],
          fixture.context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );
});

/* =========================================================
   Configuration revision references
   ========================================================= */

describe("Configuration revision references", () => {
  const referenceCases = [
    {
      type: "measurement",
      field: "measurementRevision",
    },
    {
      type: "planning",
      field: "planningRevision",
    },
    {
      type: "structure",
      field: "structuralVersion",
    },
  ] as const;

  it.each(referenceCases)(
    "detects a missing $field reference",
    ({ type, field }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = fixture.revisions.filter(
        (revision) => revision.type !== type,
      );

      expect(
        validateGoalHistoricalRevisionReferences(
          fixture.configuration,
          revisions,
          fixture.context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "missing_revision",
            revisionType: type,
            expectedRevision: 1,

            sourceRevisionId:
              fixture.configuration.id,

            sourceRevisionType: "configuration",
            sourceRevisionNumber: 1,
            referenceField: field,
          },
        ],
      });
    },
  );

  it.each(referenceCases)(
    "detects an ambiguous $field reference",
    ({ type, field }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = [
        ...fixture.revisions,
        {
          ...fixture[type],
          id: "duplicate-revision",
        },
      ];

      expect(
        validateGoalHistoricalRevisionReferences(
          fixture.configuration,
          revisions,
          fixture.context,
        ).issues,
      ).toEqual([
        {
          code: "ambiguous_revision",
          revisionType: type,
          expectedRevision: 1,

          sourceRevisionId:
            fixture.configuration.id,

          sourceRevisionType: "configuration",
          sourceRevisionNumber: 1,
          referenceField: field,
        },
      ]);
    },
  );

  it("reports all missing configuration references", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const result =
      validateGoalHistoricalRevisionReferences(
        fixture.configuration,
        [],
        fixture.context,
      );

    expect(result.issues).toEqual(
      referenceCases.map(({ type, field }) => ({
        code: "missing_revision",
        revisionType: type,
        expectedRevision: 1,

        sourceRevisionId:
          fixture.configuration.id,

        sourceRevisionType: "configuration",
        sourceRevisionNumber: 1,
        referenceField: field,
      })),
    );
  });

  it("supports independently numbered historical references", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const configuration =
      createConfigurationRevision({
        revision: 3,
        previousRevision: 2,

        measurementRevision: 5,
        planningRevision: 2,
        structuralVersion: 10,
      });

    const revisions: GoalRevision[] = [
      createMeasurementRevision({
        revision: 5,
        previousRevision: 4,

        transition: {
          type: "inherited",
          sourceRevision: 4,
        },
      }),

      createPlanningRevision({
        revision: 2,
        previousRevision: 1,
      }),

      createStructuralRevision({
        revision: 4,
        previousRevision: 3,
        structuralVersion: 10,
      }),
    ];

    expect(
      validateGoalHistoricalRevisionReferences(
        configuration,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Measurement structural references
   ========================================================= */

describe("Measurement structural references", () => {
  it("requires the referenced structural snapshot", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalHistoricalRevisionReferences(
        fixture.measurement,
        [],
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision",
        revisionType: "structure",
        expectedRevision: 1,

        sourceRevisionId:
          fixture.measurement.id,

        sourceRevisionType: "measurement",
        sourceRevisionNumber: 1,
        referenceField: "structuralVersion",
      },
    ]);
  });

  it("rejects ambiguous structural snapshots", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      fixture.structure,
      {
        ...fixture.structure,
        id: "duplicate-structure",
      },
    ];

    expect(
      validateGoalHistoricalRevisionReferences(
        fixture.measurement,
        revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "ambiguous_revision",
        revisionType: "structure",
        expectedRevision: 1,

        sourceRevisionId:
          fixture.measurement.id,

        sourceRevisionType: "measurement",
        sourceRevisionNumber: 1,
        referenceField: "structuralVersion",
      },
    ]);
  });

  it("resolves structuralVersion independently of revision number", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        structuralVersion: 10,
      });

    const structure =
      createStructuralRevision({
        revision: 3,
        previousRevision: 2,
        structuralVersion: 10,
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        [structure],
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Measurement transition references
   ========================================================= */

describe("Measurement transition references", () => {
  it("resolves an inherited measurement source", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        fixture.revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("rejects a missing inherited measurement source", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        [fixture.structure],
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision",
        revisionType: "measurement",
        expectedRevision: 1,

        sourceRevisionId: measurement.id,
        sourceRevisionType: "measurement",
        sourceRevisionNumber: 2,

        referenceField:
          "transition.sourceRevision",
      },
    ]);
  });

  it("rejects an ambiguous inherited measurement source", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      });

    const revisions = [
      ...fixture.revisions,
      {
        ...fixture.measurement,
        id: "duplicate-measurement",
      },
    ];

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "ambiguous_revision",
        revisionType: "measurement",
        expectedRevision: 1,

        sourceRevisionId: measurement.id,
        sourceRevisionType: "measurement",
        sourceRevisionNumber: 2,

        referenceField:
          "transition.sourceRevision",
      },
    ]);
  });

  it("resolves converted measurement source references", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator: 100,
          denominator: 1,
          roundingMode: "reject",
        },
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        fixture.revisions,
        fixture.context,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        [fixture.structure],
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision",
        revisionType: "measurement",
        expectedRevision: 1,

        sourceRevisionId: measurement.id,
        sourceRevisionType: "measurement",
        sourceRevisionNumber: 2,

        referenceField:
          "transition.sourceRevision",
      },
    ]);
  });

  it("resolves derived structural references", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "derived",
          structuralVersion: 1,
        },
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        [fixture.structure],
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("reports both missing structural reference fields for derived transitions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "derived",
          structuralVersion: 1,
        },
      });

    const result =
      validateGoalHistoricalRevisionReferences(
        measurement,
        [],
        fixture.context,
      );

    expect(result.issues).toEqual(
      [
        "structuralVersion",
        "transition.structuralVersion",
      ].map((referenceField) => ({
        code: "missing_revision",
        revisionType: "structure",
        expectedRevision: 1,

        sourceRevisionId: measurement.id,
        sourceRevisionType: "measurement",
        sourceRevisionNumber: 2,
        referenceField,
      })),
    );
  });

  it("does not invent a source reference for explicit resets", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "explicit_reset",
          initialState: {
            type: "completion",
            isComplete: false,
          },
        },
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        [fixture.structure],
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("does not interpret historyVersion as a revision reference", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const measurement =
      createMeasurementRevision({
        historyVersion: 500,
      });

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        [fixture.structure],
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Historical ownership isolation
   ========================================================= */

describe("Historical reference ownership isolation", () => {
  it.each([
    {
      field: "userId",
      value: "another-user",
      code: "revision_ownership_mismatch",
    },
    {
      field: "goalId",
      value: "another-goal",
      code: "revision_goal_mismatch",
    },
  ] as const)(
    "rejects incorrect source $field",
    ({ field, value, code }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const source = {
        ...fixture.configuration,
        [field]: value,
      };

      const result =
        validateGoalHistoricalRevisionReferences(
          source,
          fixture.revisions,
          fixture.context,
        );

      expect(result.issues).toEqual([
        {
          code,
          revisionType: "configuration",
          expectedRevision: 1,
          revisionId: source.id,

          sourceRevisionId: source.id,
          sourceRevisionType: "configuration",
          sourceRevisionNumber: 1,
        },
      ]);

      expect(result.issues[0]).not.toHaveProperty(
        "referenceField",
      );
    },
  );

  it("reports independent source ownership failures", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const source =
      createConfigurationRevision({
        userId: "another-user",
        goalId: "another-goal",
      });

    const result =
      validateGoalHistoricalRevisionReferences(
        source,
        [],
        fixture.context,
      );

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "revision_ownership_mismatch",
      "revision_goal_mismatch",
    ]);
  });

  it.each([
    "userId",
    "goalId",
  ] as const)(
    "does not resolve a target with foreign %s",
    (field) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = fixture.revisions.map(
        (revision) =>
          revision.type === "measurement"
            ? {
                ...revision,
                [field]: "foreign-identity",
              }
            : revision,
      );

      const result =
        validateGoalHistoricalRevisionReferences(
          fixture.configuration,
          revisions,
          fixture.context,
        );

      expect(result.issues).toEqual([
        {
          code: "missing_revision",
          revisionType: "measurement",
          expectedRevision: 1,

          sourceRevisionId:
            fixture.configuration.id,

          sourceRevisionType: "configuration",
          sourceRevisionNumber: 1,
          referenceField: "measurementRevision",
        },
      ]);
    },
  );

  it("ignores unrelated targets when an exact scoped target exists", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions,
      {
        ...fixture.measurement,
        userId: "another-user",
      },
      {
        ...fixture.measurement,
        goalId: "another-goal",
      },
    ];

    expect(
      validateGoalHistoricalRevisionReferences(
        fixture.configuration,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Historical reference independence
   ========================================================= */

describe("Historical reference independence", () => {
  it("does not substitute current revisions for missing historical references", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      createMeasurementRevision({
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),

      createPlanningRevision({
        revision: 2,
        previousRevision: 1,
      }),

      createStructuralRevision({
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,
      }),
    ];

    const result =
      validateGoalHistoricalRevisionReferences(
        fixture.configuration,
        revisions,
        fixture.context,
      );

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "missing_revision",
      "missing_revision",
      "missing_revision",
    ]);
  });

  it("preserves historical references alongside newer revisions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions,

      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),

      createPlanningRevision({
        id: "planning-2",
        revision: 2,
        previousRevision: 1,
      }),

      createStructuralRevision({
        id: "structure-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,
      }),
    ];

    expect(
      validateGoalHistoricalRevisionReferences(
        fixture.configuration,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("rejects repeated instances of a referenced document", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const result =
      validateGoalHistoricalRevisionReferences(
        fixture.configuration,
        [
          ...fixture.revisions,
          fixture.measurement,
        ],
        fixture.context,
      );

    expect(result.issues[0]?.code).toBe(
      "ambiguous_revision",
    );
  });
});

/* =========================================================
   Collection-level reference validation
   ========================================================= */

describe("Historical reference collections", () => {
  it("accepts multiple generations of valid references", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions,

      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,

        measurementRevision: 2,
        planningRevision: 2,
        structuralVersion: 2,
      }),

      createMeasurementRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),

      createPlanningRevision({
        id: "planning-2",
        revision: 2,
        previousRevision: 1,
      }),

      createStructuralRevision({
        id: "structure-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,
      }),
    ];

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("reports failures belonging to multiple source revisions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      fixture.configuration,
      fixture.measurement,
    ];

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      );

    expect(result.issues).toHaveLength(3);

    expect(
      result.issues.map((issue) => ({
        source: issue.sourceRevisionId,
        field: issue.referenceField,
      })),
    ).toEqual([
      {
        source: fixture.configuration.id,
        field: "planningRevision",
      },
      {
        source: fixture.configuration.id,
        field: "structuralVersion",
      },
      {
        source: fixture.measurement.id,
        field: "structuralVersion",
      },
    ]);
  });

  it("rejects foreign source revisions without inventing reference fields", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const foreign = {
      ...fixture.configuration,
      id: "foreign-configuration",
      userId: "another-user",
    };

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        [...fixture.revisions, foreign],
        fixture.context,
      );

    expect(result.issues).toEqual([
      {
        code: "revision_ownership_mismatch",
        revisionType: "configuration",
        expectedRevision: 1,
        revisionId: foreign.id,

        sourceRevisionId: foreign.id,
        sourceRevisionType: "configuration",
        sourceRevisionNumber: 1,
      },
    ]);
  });

  it("matches independently validating every source revision", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      fixture.configuration,
      fixture.measurement,

      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,

        measurementRevision: 5,
        planningRevision: 3,
        structuralVersion: 7,
      }),

      {
        ...fixture.measurement,
        id: "duplicate-measurement",
      },
    ];

    const expected = revisions.flatMap(
      (revision) =>
        validateGoalHistoricalRevisionReferences(
          revision,
          revisions,
          fixture.context,
        ).issues,
    );

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ).issues,
    ).toEqual(expected);
  });

  it("accepts valid collections in reverse order", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        [...fixture.revisions].reverse(),
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("preserves input documents and collection ordering", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const before = structuredClone(
      fixture.revisions,
    );

    const revisions = Object.freeze(
      fixture.revisions.map(
        (revision) => Object.freeze(revision),
      ),
    );

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        Object.freeze(fixture.context),
      ).valid,
    ).toBe(true);

    expect(revisions).toEqual(before);
  });
});

/* =========================================================
   Large-scale historical cross-revision references
   ========================================================= */

describe("Large-scale historical cross-revision references", () => {
  const generationCount = 5_000;

  function createLargeHistoricalCollection(): GoalRevision[] {
    const revisions: GoalRevision[] = [];

    for (
      let revision = 1;
      revision <= generationCount;
      revision += 1
    ) {
      const previousRevision =
        revision === 1 ? null : revision - 1;

      revisions.push(
        createConfigurationRevision({
          id: `configuration-${revision}`,
          revision,
          previousRevision,
          measurementRevision: revision,
          planningRevision: revision,
          structuralVersion: revision,
        }),

        createMeasurementRevision({
          id: `measurement-${revision}`,
          revision,
          previousRevision,
          structuralVersion: revision,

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
        }),

        createPlanningRevision({
          id: `planning-${revision}`,
          revision,
          previousRevision,
        }),

        createStructuralRevision({
          id: `structure-${revision}`,
          revision,
          previousRevision,
          structuralVersion: revision,
        }),
      );
    }

    return revisions;
  }

  it("P-011: validates a large interconnected historical collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions =
      createLargeHistoricalCollection();

    expect(revisions).toHaveLength(20_000);

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("P-012: validates a large historical collection in reverse order", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions =
      createLargeHistoricalCollection().reverse();

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("P-013: identifies a missing historical reference in a large collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const missingRevision = 2_500;

    const revisions =
      createLargeHistoricalCollection().filter(
        (revision) =>
          revision.id !==
          `planning-${missingRevision}`,
      );

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues).toHaveLength(1);

    expect(result.issues[0]).toMatchObject({
      code: "missing_revision",
      revisionType: "planning",
      expectedRevision: missingRevision,
      sourceRevisionId:
        `configuration-${missingRevision}`,
      sourceRevisionType: "configuration",
      sourceRevisionNumber: missingRevision,
      referenceField: "planningRevision",
    });
  });

  it("P-014: detects an ambiguous historical reference in a large collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const duplicateRevision = 2_500;

    const revisions =
      createLargeHistoricalCollection();

    revisions.push(
      createPlanningRevision({
        id: "duplicate-planning-2500",
        revision: duplicateRevision,
        previousRevision: duplicateRevision - 1,
      }),
    );

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues).toHaveLength(1);

    expect(result.issues[0]).toMatchObject({
      code: "ambiguous_revision",
      revisionType: "planning",
      expectedRevision: duplicateRevision,
      sourceRevisionId:
        `configuration-${duplicateRevision}`,
      sourceRevisionType: "configuration",
      sourceRevisionNumber: duplicateRevision,
      referenceField: "planningRevision",
    });
  });

  it("P-015: isolates foreign revisions within a large historical collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const foreignRevision = 2_500;

    const revisions =
      createLargeHistoricalCollection();

    const foreign = createPlanningRevision({
      id: "foreign-planning-2500",
      revision: foreignRevision,
      previousRevision: foreignRevision - 1,
      userId: "another-user",
    });

    revisions.push(foreign);

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual([
      {
        code: "revision_ownership_mismatch",
        revisionType: "planning",
        expectedRevision: foreignRevision,
        revisionId: foreign.id,
        sourceRevisionId: foreign.id,
        sourceRevisionType: "planning",
        sourceRevisionNumber: foreignRevision,
      },
    ]);
  });
});

/* =========================================================
   Deterministic algorithmic efficiency
   ========================================================= */

describe("Deterministic algorithmic efficiency", () => {
  function measureCollectionAccesses(
    generationCount: number,
  ) {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions: GoalRevision[] = [];

    for (
      let revision = 1;
      revision <= generationCount;
      revision += 1
    ) {
      const previousRevision =
        revision === 1 ? null : revision - 1;

      revisions.push(
        createConfigurationRevision({
          id: `configuration-${revision}`,
          revision,
          previousRevision,
          measurementRevision: revision,
          planningRevision: revision,
          structuralVersion: revision,
        }),

        createMeasurementRevision({
          id: `measurement-${revision}`,
          revision,
          previousRevision,
          structuralVersion: revision,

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
        }),

        createPlanningRevision({
          id: `planning-${revision}`,
          revision,
          previousRevision,
        }),

        createStructuralRevision({
          id: `structure-${revision}`,
          revision,
          previousRevision,
          structuralVersion: revision,
        }),
      );
    }

    let collectionAccesses = 0;

    const monitoredRevisions = new Proxy(
      revisions,
      {
        get(target, property, receiver) {
          if (
            typeof property === "string" &&
            /^\d+$/.test(property)
          ) {
            collectionAccesses += 1;
          }

          return Reflect.get(
            target,
            property,
            receiver,
          );
        },
      },
    );

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        monitoredRevisions,
        fixture.context,
      );

    expect(result).toEqual({
      valid: true,
      issues: [],
    });

    return {
      revisionCount: revisions.length,
      collectionAccesses,
    };
  }

  it("P-016: maintains linear collection access growth", () => {
    const small =
      measureCollectionAccesses(250);

    const medium =
      measureCollectionAccesses(500);

    const large =
      measureCollectionAccesses(1_000);

    expect(small.revisionCount).toBe(1_000);
    expect(medium.revisionCount).toBe(2_000);
    expect(large.revisionCount).toBe(4_000);

    // One traversal to construct the index.
    // One traversal to validate historical references.

    expect(small.collectionAccesses).toBe(
      small.revisionCount * 2,
    );

    expect(medium.collectionAccesses).toBe(
      medium.revisionCount * 2,
    );

    expect(large.collectionAccesses).toBe(
      large.revisionCount * 2,
    );

    // Doubling the dataset must double collection
    // accesses rather than quadrupling them.

    expect(medium.collectionAccesses).toBe(
      small.collectionAccesses * 2,
    );

    expect(large.collectionAccesses).toBe(
      medium.collectionAccesses * 2,
    );
  });
});