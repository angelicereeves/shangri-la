import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalRevisionType,
} from "./goalRevisionIntegrity";

import {
  validateGoalDocumentRevisionConsistency,
} from "./goalRevisionIntegrity";

import {
  createGoalRevisionIntegrityFixture,
  createConfigurationRevision,
  createMeasurementRevision,
  createPlanningRevision,
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

const revisionTypes = [
  "configuration",
  "measurement",
  "planning",
  "structure",
] as const satisfies readonly GoalRevisionType[];

/* =========================================================
   Valid authoritative documents
   ========================================================= */

describe("Valid authoritative goal documents", () => {
  it("accepts a fully consistent initial goal", () => {
    const { goal, revisions, context } =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts revisions supplied in reverse order", () => {
    const { goal, revisions, context } =
      createGoalRevisionIntegrityFixture();

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        [...revisions].reverse(),
        context,
      ).valid,
    ).toBe(true);
  });

  it("accepts independently advancing revision counters", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,

      configurationRevision: 3,
      measurementRevision: 5,
      planningRevision: 2,
      structuralVersion: 8,

      measurementProjection: {
        ...fixture.goal.measurementProjection,
        measurementRevision: 5,
      },
    };

    const revisions = [
      createConfigurationRevision({
        revision: 3,
        previousRevision: 2,
      }),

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
        structuralVersion: 8,
      }),
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts unrelated historical revisions alongside referenced revisions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions,

      createConfigurationRevision({
        id: "configuration-2",
        revision: 2,
        previousRevision: 1,
        title: "Different historical title",
      }),
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("ignores unrelated ownership scopes during reference resolution", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions,

      ...fixture.revisions.map((revision) => ({
        ...revision,
        userId: "another-user",
      })),

      ...fixture.revisions.map((revision) => ({
        ...revision,
        goalId: "another-goal",
      })),
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Authoritative goal identity
   ========================================================= */

describe("Authoritative goal identity", () => {
  it("rejects an incorrect goal identity", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,
      id: "another-goal",
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        fixture.revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: false,
      issues: [
        {
          code: "goal_identity_mismatch",
          goalId: "another-goal",
          revisionType: "configuration",
          expectedRevision: 1,
        },
      ],
    });
  });

  it("rejects incorrect goal ownership", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,
      userId: "another-user",
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        fixture.revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: false,
      issues: [
        {
          code: "goal_ownership_mismatch",
          goalId: goal.id,
          revisionType: "configuration",
          expectedRevision: 1,
        },
      ],
    });
  });

  it("reports both authoritative identity failures", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,
      id: "another-goal",
      userId: "another-user",
    };

    const result =
      validateGoalDocumentRevisionConsistency(
        goal,
        fixture.revisions,
        fixture.context,
      );

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "goal_identity_mismatch",
      "goal_ownership_mismatch",
    ]);
  });

  it("does not resolve references for an incorrectly scoped goal", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,
      userId: "another-user",
    };

    const result =
      validateGoalDocumentRevisionConsistency(
        goal,
        [],
        fixture.context,
      );

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "goal_ownership_mismatch",
    ]);
  });
});

/* =========================================================
   Missing and ambiguous references
   ========================================================= */

describe("Authoritative revision resolution", () => {
  it.each(revisionTypes)(
    "rejects a missing %s revision",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = fixture.revisions.filter(
        (revision) => revision.type !== type,
      );

      expect(
        validateGoalDocumentRevisionConsistency(
          fixture.goal,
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
            goalId: fixture.goal.id,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects an ambiguous %s revision",
    (type) => {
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
        validateGoalDocumentRevisionConsistency(
          fixture.goal,
          revisions,
          fixture.context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "ambiguous_revision",
            revisionType: type,
            expectedRevision: 1,
            goalId: fixture.goal.id,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects foreign ownership as a substitute for %s",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = fixture.revisions.map(
        (revision) =>
          revision.type === type
            ? {
                ...revision,
                userId: "another-user",
              }
            : revision,
      );

      const result =
        validateGoalDocumentRevisionConsistency(
          fixture.goal,
          revisions,
          fixture.context,
        );

      expect(result.issues).toEqual([
        {
          code: "missing_revision",
          revisionType: type,
          expectedRevision: 1,
          goalId: fixture.goal.id,
        },
      ]);
    },
  );

  it.each(revisionTypes)(
    "rejects foreign goals as a substitute for %s",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = fixture.revisions.map(
        (revision) =>
          revision.type === type
            ? {
                ...revision,
                goalId: "another-goal",
              }
            : revision,
      );

      const result =
        validateGoalDocumentRevisionConsistency(
          fixture.goal,
          revisions,
          fixture.context,
        );

      expect(result.issues).toEqual([
        {
          code: "missing_revision",
          revisionType: type,
          expectedRevision: 1,
          goalId: fixture.goal.id,
        },
      ]);
    },
  );

  it("reports all missing references in an empty collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const result =
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        [],
        fixture.context,
      );

    expect(result.issues).toEqual(
      revisionTypes.map((type) => ({
        code: "missing_revision",
        revisionType: type,
        expectedRevision: 1,
        goalId: fixture.goal.id,
      })),
    );
  });

  it("does not substitute a newer configuration revision", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions.filter(
        (revision) =>
          revision.type !== "configuration",
      ),

      createConfigurationRevision({
        revision: 2,
        previousRevision: 1,
      }),
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision",
        revisionType: "configuration",
        expectedRevision: 1,
        goalId: fixture.goal.id,
      },
    ]);
  });

  it("does not confuse structural versions with revision numbers", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      ...fixture.revisions.filter(
        (revision) =>
          revision.type !== "structure",
      ),

      createStructuralRevision({
        revision: 1,
        structuralVersion: 5,
      }),
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision",
        revisionType: "structure",
        expectedRevision: 1,
        goalId: fixture.goal.id,
      },
    ]);
  });
});

/* =========================================================
   Configuration consistency
   ========================================================= */

describe("Authoritative configuration consistency", () => {
  it("rejects a title mismatch", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,
      title: "Different goal title",
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        fixture.revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "goal_title_mismatch",
        goalId: goal.id,
        revisionType: "configuration",
        expectedRevision: 1,
        revisionId: fixture.configuration.id,
      },
    ]);
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ] as const)(
    "rejects a mismatch in association field %s",
    (field) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const goal = {
        ...fixture.goal,

        associations: {
          ...fixture.goal.associations,
          [field]: ["different-value"],
        },
      };

      expect(
        validateGoalDocumentRevisionConsistency(
          goal,
          fixture.revisions,
          fixture.context,
        ).issues,
      ).toEqual([
        {
          code: "goal_associations_mismatch",
          goalId: goal.id,
          revisionType: "configuration",
          expectedRevision: 1,
          revisionId: fixture.configuration.id,
        },
      ]);
    },
  );

  it("accepts independently constructed equivalent associations", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.associations = {
      visionIds: ["vision-1"],
      valueIds: ["value-1"],
      aspirationIds: ["aspiration-1"],
      tags: ["learning", "language"],
    };

    fixture.configuration.associations =
      structuredClone(fixture.goal.associations);

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("ignores association object property ordering", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.associations = {
      tags: [],
      aspirationIds: [],
      valueIds: [],
      visionIds: [],
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("detects additional association values", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.associations.tags = [
      "learning",
      "language",
    ];

    fixture.configuration.associations.tags = [
      "learning",
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "goal_associations_mismatch",
    ]);
  });

  it("reports title and association mismatches together", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.title = "Different title";

    fixture.goal.associations.tags = [
      "different-tag",
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "goal_title_mismatch",
      "goal_associations_mismatch",
    ]);
  });
});

/* =========================================================
   Measurement configuration consistency
   ========================================================= */

describe("Authoritative measurement consistency", () => {
  it("rejects a different measurement type", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.measurement = {
      type: "percentage",
      startingPercentage: 0,
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "goal_measurement_configuration_mismatch",
        goalId: fixture.goal.id,
        revisionType: "measurement",
        expectedRevision: 1,
        revisionId: fixture.measurement.id,
      },
    ]);
  });

  it("accepts equivalent measurement configurations", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.measurement = {
      type: "percentage",
      startingPercentage: 2500,
    };

    fixture.measurement.configuration = {
      startingPercentage: 2500,
      type: "percentage",
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("rejects different starting percentages", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.measurement = {
      type: "percentage",
      startingPercentage: 2500,
    };

    fixture.measurement.configuration = {
      type: "percentage",
      startingPercentage: 5000,
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "goal_measurement_configuration_mismatch",
    ]);
  });
});

/* =========================================================
   Planning configuration consistency
   ========================================================= */

describe("Authoritative planning consistency", () => {
  it("accepts independently constructed equivalent planning configurations", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.planning = {
      linearPacingEnabled: false,
      type: "open_ended",
    };

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Combined authoritative failures
   ========================================================= */

describe("Combined authoritative integrity failures", () => {
  it("reports independent document and reference failures", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.title = "Different title";

    fixture.goal.associations.tags = [
      "different-tag",
    ];

    fixture.goal.measurement = {
      type: "percentage",
      startingPercentage: 0,
    };

    const revisions = fixture.revisions.filter(
      (revision) => revision.type !== "planning",
    );

    revisions.push({
      ...fixture.structure,
      id: "duplicate-structure",
    });

    const result =
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      );

    expect(result.valid).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "goal_title_mismatch",
      "goal_associations_mismatch",
      "goal_measurement_configuration_mismatch",
      "missing_revision",
      "ambiguous_revision",
    ]);
  });

  it("does not compare payloads against ambiguous revisions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.title = "Different title";

    const revisions = [
      ...fixture.revisions,
      {
        ...fixture.configuration,
        id: "duplicate-configuration",
      },
    ];

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "ambiguous_revision",
    ]);
  });
});

/* =========================================================
   Input immutability
   ========================================================= */

describe("Authoritative document immutability", () => {
  it("does not mutate authoritative documents or revisions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const before = structuredClone(fixture);

    const goal = Object.freeze(fixture.goal);

    const revisions = Object.freeze(
      fixture.revisions.map(
        (revision) => Object.freeze(revision),
      ),
    );

    const context = Object.freeze(
      fixture.context,
    );

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        context,
      ).valid,
    ).toBe(true);

    expect(fixture).toEqual(before);
  });
});

/* =========================================================
   Large-scale authoritative document consistency
   ========================================================= */

describe("Large-scale authoritative document consistency", () => {
  const collectionSize = 20_000;

  it("P-008: validates an authoritative goal against a large revision collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const historicalRevisions = Array.from(
      { length: collectionSize / 4 },
      (_, index) => {
        const revision = index + 2;

        return [
          createConfigurationRevision({
            id: `configuration-${revision}`,
            revision,
            previousRevision: revision - 1,
          }),

          createMeasurementRevision({
            id: `measurement-${revision}`,
            revision,
            previousRevision: revision - 1,
          }),

          createPlanningRevision({
            id: `planning-${revision}`,
            revision,
            previousRevision: revision - 1,
          }),

          createStructuralRevision({
            id: `structure-${revision}`,
            revision,
            previousRevision: revision - 1,
            structuralVersion: revision,
          }),
        ];
      },
    ).flat();

    const revisions = [
      ...historicalRevisions,
      ...fixture.revisions,
    ];

    expect(revisions).toHaveLength(
      collectionSize + 4,
    );

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("P-009: accepts large equivalent association collections in different orders", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const tags = Array.from(
      { length: collectionSize },
      (_, index) => `tag-${index + 1}`,
    );

    fixture.goal.associations.tags = [...tags];

    fixture.configuration.associations.tags = [
      ...tags,
    ].reverse();

    expect(
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("P-010: detects a single differing association in a large collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const tags = Array.from(
      { length: collectionSize },
      (_, index) => `tag-${index + 1}`,
    );

    fixture.goal.associations.tags = [...tags];

    const revisionTags = [...tags];

    revisionTags[collectionSize - 1] =
      "different-tag";

    fixture.configuration.associations.tags =
      revisionTags;

    const result =
      validateGoalDocumentRevisionConsistency(
        fixture.goal,
        fixture.revisions,
        fixture.context,
      );

    expect(result.valid).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "goal_associations_mismatch",
    ]);
  });
});