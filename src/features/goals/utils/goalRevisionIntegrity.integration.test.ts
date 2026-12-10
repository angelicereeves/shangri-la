import { describe, expect, it } from "vitest";

import type { Goal } from "@/types/goals";
import type { GoalRevision } from "@/types/goalRevision";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalRevisionSchema,
} from "@/lib/validation/goalRevision";

import {
  validateGoalDocumentRevisionConsistency,
  validateGoalRevisionHistory,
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

import {
  createIncreaseConfiguration,
  createHybridIncreaseConfiguration,
  createHybridPercentageConfiguration,
  createInitialMeasurementState,
  createEqualMilestoneConfiguration,
  createMeasurementAllocation,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Schema parsing helpers
   ========================================================= */

function parseGoal(goal: Goal): Goal {
  return goalDocumentSchema.parse(goal);
}

function parseRevisions(
  revisions: readonly GoalRevision[],
): GoalRevision[] {
  return revisions.map((revision) =>
    goalRevisionSchema.parse(revision),
  );
}

const revisionTypes = [
  "configuration",
  "measurement",
  "planning",
  "structure",
] as const;

/* =========================================================
   Initial goal integration
   ========================================================= */

describe("Initial goal schema integration", () => {
  it("accepts a fully validated initial goal and revision collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = parseGoal(fixture.goal);

    const revisions = parseRevisions(
      fixture.revisions,
    );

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

  it.each(revisionTypes)(
    "accepts a schema-validated initial %s history",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = parseRevisions([
        fixture[type],
      ]);

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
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
   Multiple historical generations
   ========================================================= */

describe("Multiple historical generation integration", () => {
  it("accepts a goal with two complete revision generations", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const timestamp =
      "2026-12-07T12:00:00Z";

    const metadata = {
      revision: 2,
      previousRevision: 1,
      createdAt: timestamp,
    };

    const configuration =
      createConfigurationRevision({
        ...metadata,
        id: "configuration-2",
        operationId: "configuration-operation-2",

        title: "Learn conversational Albanian",

        measurementRevision: 2,
        planningRevision: 2,
        structuralVersion: 2,
      });

    const measurement =
      createMeasurementRevision({
        ...metadata,
        id: "measurement-2",
        operationId: "measurement-operation-2",

        structuralVersion: 2,
        historyVersion: 2,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      });

    const planning =
      createPlanningRevision({
        ...metadata,
        id: "planning-2",
        operationId: "planning-operation-2",
      });

    const structure =
      createStructuralRevision({
        ...metadata,
        id: "structure-2",
        operationId: "structure-operation-2",
        structuralVersion: 2,
      });

    const goal = parseGoal({
      ...fixture.goal,

      title: configuration.title,
      version: 2,
      updatedAt: timestamp,

      configurationRevision: 2,
      measurementRevision: 2,
      planningRevision: 2,
      structuralVersion: 2,
      historyVersion: 2,

      measurementProjection: {
        ...fixture.goal.measurementProjection,
        measurementRevision: 2,
        historyVersion: 2,
      },
    });

    const revisions = parseRevisions([
      ...fixture.revisions,
      configuration,
      measurement,
      planning,
      structure,
    ]);

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);

    for (const type of revisionTypes) {
      expect(
        validateGoalRevisionHistory(
          type,
          revisions.filter(
            (revision) => revision.type === type,
          ),
          fixture.context,
        ).valid,
      ).toBe(true);
    }
  });

  it("preserves historical references after newer revisions are introduced", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const latest = createConfigurationRevision({
      id: "configuration-2",
      operationId: "configuration-operation-2",

      revision: 2,
      previousRevision: 1,

      title: "Updated goal title",
    });

    const revisions = parseRevisions([
      ...fixture.revisions,
      latest,
    ]);

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalDocumentRevisionConsistency(
        parseGoal(fixture.goal),
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Measurement transition integration
   ========================================================= */

describe("Measurement transition schema integration", () => {
  it("accepts a schema-valid inherited transition", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revision = goalRevisionSchema.parse(
      createMeasurementRevision({
        id: "measurement-2",
        operationId: "measurement-operation-2",

        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),
    );

    expect(
      validateGoalHistoricalRevisionReferences(
        revision,
        parseRevisions(fixture.revisions),
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("accepts a schema-valid converted numerical transition", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const configuration =
      createIncreaseConfiguration();

    const original = createMeasurementRevision({
      configuration,

      transition: {
        type: "initial",
        initialState: {
          type: "numerical",
          mode: "increase",
          currentValue: configuration.baseline,
        },
      },
    });

    const converted = createMeasurementRevision({
      id: "measurement-2",
      operationId: "measurement-operation-2",

      revision: 2,
      previousRevision: 1,

      configuration,

      transition: {
        type: "converted",
        sourceRevision: 1,
        numerator: 1,
        denominator: 1,
        roundingMode: "reject",
      },
    });

    const revisions = parseRevisions([
      original,
      converted,
      fixture.structure,
    ]);

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("accepts a schema-valid explicit reset", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revision = goalRevisionSchema.parse(
      createMeasurementRevision({
        id: "measurement-2",
        operationId: "measurement-operation-2",

        revision: 2,
        previousRevision: 1,

        transition: {
          type: "explicit_reset",

          initialState: {
            type: "completion",
            isComplete: false,
          },
        },
      }),
    );

    expect(
      validateGoalHistoricalRevisionReferences(
        revision,
        parseRevisions(fixture.revisions),
        fixture.context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Cross-document failures after successful parsing
   ========================================================= */

describe("Schema-valid cross-document failures", () => {
  it("detects inconsistent titles after successful parsing", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = parseGoal({
      ...fixture.goal,
      title: "Different goal title",
    });

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        parseRevisions(fixture.revisions),
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "goal_title_mismatch",
    ]);
  });

  it("detects inconsistent associations after successful parsing", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = parseGoal({
      ...fixture.goal,

      associations: {
        ...fixture.goal.associations,
        tags: ["different-tag"],
      },
    });

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        parseRevisions(fixture.revisions),
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "goal_associations_mismatch",
    ]);
  });

  it.each(revisionTypes)(
    "detects a missing schema-valid %s reference",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = parseRevisions(
        fixture.revisions.filter(
          (revision) => revision.type !== type,
        ),
      );

      expect(
        validateGoalDocumentRevisionConsistency(
          parseGoal(fixture.goal),
          revisions,
          fixture.context,
        ).issues.map((issue) => issue.code),
      ).toEqual([
        "missing_revision",
      ]);
    },
  );

  it.each(revisionTypes)(
    "detects ambiguous schema-valid %s revisions",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revisions = parseRevisions([
        ...fixture.revisions,
        {
          ...fixture[type],
          id: "duplicate-revision",
        },
      ]);

      expect(
        validateGoalDocumentRevisionConsistency(
          parseGoal(fixture.goal),
          revisions,
          fixture.context,
        ).issues.map((issue) => issue.code),
      ).toEqual([
        "ambiguous_revision",
      ]);
    },
  );

  it("detects foreign ownership despite successful schema validation", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = parseRevisions(
      fixture.revisions.map((revision) =>
        revision.type === "measurement"
          ? {
              ...revision,
              userId: "another-user",
            }
          : revision,
      ),
    );

    expect(
      validateGoalDocumentRevisionConsistency(
        parseGoal(fixture.goal),
        revisions,
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "missing_revision",
    ]);
  });

  it("detects missing predecessors between individually valid revisions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = parseRevisions([
      fixture.configuration,

      createConfigurationRevision({
        id: "configuration-3",
        operationId: "configuration-operation-3",

        revision: 3,
        previousRevision: 2,
      }),
    ]);

    expect(
      validateGoalRevisionHistory(
        "configuration",
        revisions,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision_range",
        revisionType: "configuration",
        expectedRevision: 2,
        missingFromRevision: 2,
        missingThroughRevision: 2,
      },
    ]);
  });

  it("detects missing historical measurement sources", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revision = goalRevisionSchema.parse(
      createMeasurementRevision({
        id: "measurement-2",
        operationId: "measurement-operation-2",

        revision: 2,
        previousRevision: 1,

        transition: {
          type: "inherited",
          sourceRevision: 1,
        },
      }),
    );

    expect(
      validateGoalHistoricalRevisionReferences(
        revision,
        parseRevisions([fixture.structure]),
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "missing_revision",
        revisionType: "measurement",
        expectedRevision: 1,

        sourceRevisionId: revision.id,
        sourceRevisionType: "measurement",
        sourceRevisionNumber: 2,

        referenceField: "transition.sourceRevision",
      },
    ]);
  });
});

/* =========================================================
   Runtime schema boundaries
   ========================================================= */

describe("Runtime schema boundaries", () => {
  it("rejects malformed goal documents before integrity validation", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      goalDocumentSchema.safeParse({
        ...fixture.goal,
        measurementRevision: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects malformed revision documents before integrity validation", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      goalRevisionSchema.safeParse({
        ...fixture.configuration,
        revision: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid local predecessor metadata", () => {
    expect(
      goalRevisionSchema.safeParse(
        createConfigurationRevision({
          revision: 3,
          previousRevision: 1,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects an invalid initial measurement transition", () => {
    expect(
      goalRevisionSchema.safeParse(
        createMeasurementRevision({
          transition: {
            type: "inherited",
            sourceRevision: 1,
          },
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects an unsupported conversion destination", () => {
    expect(
      goalRevisionSchema.safeParse(
        createMeasurementRevision({
          revision: 2,
          previousRevision: 1,

          transition: {
            type: "converted",
            sourceRevision: 1,
            numerator: 1,
            denominator: 1,
            roundingMode: "reject",
          },
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Derived measurement transition integration
   ========================================================= */

describe("Derived measurement transition integration", () => {
  function createDerivedFixture() {
    const fixture = createGoalRevisionIntegrityFixture();

    const configuration =
      createEqualMilestoneConfiguration();

    const allocation =
      createMeasurementAllocation(configuration);

    if (allocation === undefined) {
      throw new Error(
        "Expected a milestone allocation.",
      );
    }

    const structure = createStructuralRevision({
      id: "structure-2",
      operationId: "structure-operation-2",

      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,

      milestones: [
        {
          milestoneId: "milestone-1",
          dependencyIds: [],
          isApplicable: true,
          isArchived: false,
        },
        {
          milestoneId: "milestone-2",
          dependencyIds: [],
          isApplicable: true,
          isArchived: false,
        },
      ],

      actions: [],

      milestoneAllocation: allocation,
    });

    const measurement = createMeasurementRevision({
      id: "measurement-2",
      operationId: "measurement-operation-2",

      revision: 2,
      previousRevision: 1,

      configuration,

      structuralVersion: 2,
      historyVersion: 2,

      milestoneAllocation: allocation,

      transition: {
        type: "derived",
        structuralVersion: 2,
      },
    });

    return {
      ...fixture,
      derivedMeasurement: measurement,
      derivedStructure: structure,
    };
  }

  it("accepts a schema-valid derived transition with its exact structural revision", () => {
    const fixture = createDerivedFixture();

    const measurement = goalRevisionSchema.parse(
      fixture.derivedMeasurement,
    );

    const revisions = parseRevisions([
      ...fixture.revisions,
      fixture.derivedStructure,
    ]);

    expect(
      validateGoalHistoricalRevisionReferences(
        measurement,
        revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts derived transitions within a complete historical collection", () => {
    const fixture = createDerivedFixture();

    const revisions = parseRevisions([
      ...fixture.revisions,
      fixture.derivedMeasurement,
      fixture.derivedStructure,
    ]);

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

  it("rejects a missing derived structural reference without falling back to an older version", () => {
    const fixture = createDerivedFixture();

    const result =
      validateGoalHistoricalRevisionReferences(
        goalRevisionSchema.parse(
          fixture.derivedMeasurement,
        ),
        parseRevisions(fixture.revisions),
        fixture.context,
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "missing_revision",
          revisionType: "structure",
          expectedRevision: 2,
          referenceField: "structuralVersion",
        }),
        expect.objectContaining({
          code: "missing_revision",
          revisionType: "structure",
          expectedRevision: 2,
          referenceField: "transition.structuralVersion",
        }),
      ]),
    );
  });

  it("rejects ambiguous derived structural references", () => {
    const fixture = createDerivedFixture();

    const revisions = parseRevisions([
      ...fixture.revisions,
      fixture.derivedStructure,
      {
        ...fixture.derivedStructure,
        id: "duplicate-structure-2",
      },
    ]);

    const result =
      validateGoalHistoricalRevisionReferences(
        goalRevisionSchema.parse(
          fixture.derivedMeasurement,
        ),
        revisions,
        fixture.context,
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "ambiguous_revision",
          revisionType: "structure",
          expectedRevision: 2,
          referenceField: "transition.structuralVersion",
        }),
      ]),
    );
  });

  it("rejects a derived transition with inconsistent local structural metadata during schema parsing", () => {
    const fixture = createDerivedFixture();

    expect(
      goalRevisionSchema.safeParse({
        ...fixture.derivedMeasurement,

        transition: {
          type: "derived",
          structuralVersion: 1,
        },
      }).success,
    ).toBe(false);
  });

  it("does not substitute a newer structural version for the referenced historical version", () => {
    const fixture = createDerivedFixture();

    const newerStructure = createStructuralRevision({
      ...fixture.derivedStructure,

      id: "structure-3",
      operationId: "structure-operation-3",

      revision: 3,
      previousRevision: 2,
      structuralVersion: 3,
    });

    const result =
      validateGoalHistoricalRevisionReferences(
        goalRevisionSchema.parse(
          fixture.derivedMeasurement,
        ),
        parseRevisions([
          ...fixture.revisions,
          newerStructure,
        ]),
        fixture.context,
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "missing_revision",
          revisionType: "structure",
          expectedRevision: 2,
          referenceField: "transition.structuralVersion",
        }),
      ]),
    );
  });
});

/* =========================================================
   Planning configuration integration
   ========================================================= */

describe("Planning configuration integration", () => {
  const basePlanning = {
    type: "open_ended",
    linearPacingEnabled: false,
  } as const;

  const planningCases: {
    name: string;
    current: Goal["planning"];
    historical: Goal["planning"];
    matches: boolean;
  }[] = [
    {
      name: "identical open-ended configurations",
      current: { ...basePlanning },
      historical: { ...basePlanning },
      matches: true,
    },
    {
      name: "different planning types",
      current: {
        ...basePlanning,
      },
      historical: {
        type: "daily",
        linearPacingEnabled: false,
        periodStartDate: "2026-12-07",
        periodEndDate: "2026-12-07",
      },
      matches: false,
    },
    {
      name: "identical planned start dates",
      current: {
        ...basePlanning,
        plannedStartDate: "2026-12-07",
      },
      historical: {
        ...basePlanning,
        plannedStartDate: "2026-12-07",
      },
      matches: true,
    },
    {
      name: "different planned start dates",
      current: {
        ...basePlanning,
        plannedStartDate: "2026-12-07",
      },
      historical: {
        ...basePlanning,
        plannedStartDate: "2026-12-08",
      },
      matches: false,
    },
    {
      name: "different target dates",
      current: {
        ...basePlanning,
        targetDate: "2026-12-31",
      },
      historical: {
        ...basePlanning,
        targetDate: "2027-01-31",
      },
      matches: false,
    },
    {
      name: "removed optional target date",
      current: {
        ...basePlanning,
      },
      historical: {
        ...basePlanning,
        targetDate: "2026-12-31",
      },
      matches: false,
    },
    {
      name: "added optional target date",
      current: {
        ...basePlanning,
        targetDate: "2026-12-31",
      },
      historical: {
        ...basePlanning,
      },
      matches: false,
    },
    {
      name: "omitted versus undefined optional dates",
      current: {
        ...basePlanning,
        plannedStartDate: undefined,
        targetDate: undefined,
      },
      historical: {
        ...basePlanning,
      },
      matches: true,
    },
    {
      name: "different object property ordering",
      current: {
        type: "open_ended",
        linearPacingEnabled: false,
        targetDate: "2026-12-31",
      },
      historical: {
        targetDate: "2026-12-31",
        linearPacingEnabled: false,
        type: "open_ended",
      },
      matches: true,
    },
    {
      name: "identical bounded planning periods",
      current: {
        type: "monthly",
        linearPacingEnabled: false,
        periodStartDate: "2026-12-01",
        periodEndDate: "2026-12-31",
      },
      historical: {
        type: "monthly",
        linearPacingEnabled: false,
        periodStartDate: "2026-12-01",
        periodEndDate: "2026-12-31",
      },
      matches: true,
    },
    {
      name: "different bounded planning periods",
      current: {
        type: "monthly",
        linearPacingEnabled: false,
        periodStartDate: "2026-12-01",
        periodEndDate: "2026-12-31",
      },
      historical: {
        type: "monthly",
        linearPacingEnabled: false,
        periodStartDate: "2027-01-01",
        periodEndDate: "2027-01-31",
      },
      matches: false,
    },
  ];

  it.each(planningCases)(
    "correctly compares $name",
    ({ current, historical, matches }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const goal = parseGoal({
        ...fixture.goal,
        planning: current,
      });

      const planning = createPlanningRevision({
        ...fixture.planning,
        configuration: historical,
      });

      const revisions = parseRevisions([
        ...fixture.revisions.filter(
          (revision) => revision.type !== "planning",
        ),
        planning,
      ]);

      const result =
        validateGoalDocumentRevisionConsistency(
          goal,
          revisions,
          fixture.context,
        );

      expect(result.valid).toBe(matches);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual(
        matches
          ? []
          : ["goal_planning_configuration_mismatch"],
      );
    },
  );
});

/* =========================================================
   Nested hybrid measurement integration
   ========================================================= */

describe("Nested hybrid measurement integration", () => {
  const measurementCases: {
    name: string;
    current: Goal["measurement"];
    historical: Goal["measurement"];
    matches: boolean;
  }[] = [
    {
      name: "equivalent hybrid numerical configurations",
      current: createHybridIncreaseConfiguration(),
      historical: createHybridIncreaseConfiguration(),
      matches: true,
    },
    {
      name: "equivalent hybrid percentage configurations",
      current: createHybridPercentageConfiguration(),
      historical: createHybridPercentageConfiguration(),
      matches: true,
    },
    {
      name: "different component weights",
      current: createHybridIncreaseConfiguration({
        milestoneWeight: 6000,
        secondaryWeight: 4000,
      }),
      historical: createHybridIncreaseConfiguration({
        milestoneWeight: 5000,
        secondaryWeight: 5000,
      }),
      matches: false,
    },
    {
      name: "different milestone weighting modes",
      current: createHybridIncreaseConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
      historical: createHybridIncreaseConfiguration({
        milestoneComponent: {
          weightingMode: "equal",
        },
      }),
      matches: false,
    },
    {
      name: "different secondary measurement types",
      current: createHybridIncreaseConfiguration(),
      historical: createHybridPercentageConfiguration(),
      matches: false,
    },
    {
      name: "different numerical targets",
      current: createHybridIncreaseConfiguration({
        secondaryComponent: {
          target: 200,
        },
      }),
      historical: createHybridIncreaseConfiguration({
        secondaryComponent: {
          target: 100,
        },
      }),
      matches: false,
    },
    {
      name: "different numerical baselines",
      current: createHybridIncreaseConfiguration({
        secondaryComponent: {
          baseline: 10,
        },
      }),
      historical: createHybridIncreaseConfiguration({
        secondaryComponent: {
          baseline: 0,
        },
      }),
      matches: false,
    },
    {
      name: "different numerical units",
      current: createHybridIncreaseConfiguration({
        secondaryComponent: {
          unit: "hours",
        },
      }),
      historical: createHybridIncreaseConfiguration({
        secondaryComponent: {
          unit: "minutes",
        },
      }),
      matches: false,
    },
    {
      name: "different numerical precision",
      current: createHybridIncreaseConfiguration({
        secondaryComponent: {
          decimalPlaces: 2,
        },
      }),
      historical: createHybridIncreaseConfiguration({
        secondaryComponent: {
          decimalPlaces: 0,
        },
      }),
      matches: false,
    },
    {
      name: "different secondary starting percentages",
      current: createHybridPercentageConfiguration({
        secondaryComponent: {
          startingPercentage: 2500,
        },
      }),
      historical: createHybridPercentageConfiguration({
        secondaryComponent: {
          startingPercentage: 5000,
        },
      }),
      matches: false,
    },
    {
      name: "equivalent nested custom milestone configurations",
      current: createHybridIncreaseConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
      historical: createHybridIncreaseConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
      matches: true,
    },
  ];

  it.each(measurementCases)(
    "correctly compares $name",
    ({ current, historical, matches }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const currentAllocation =
        createMeasurementAllocation(current);

      const historicalAllocation =
        createMeasurementAllocation(historical);

      const goal = parseGoal({
        ...fixture.goal,

        measurement: current,

        measurementProjection: {
          goalId: fixture.goal.id,
          measurementRevision: 1,
          historyVersion: 1,
          status: "ready",

          state: createInitialMeasurementState(
            current,
            currentAllocation,
          ),

          latestEffectiveRecordId: null,
          calculatedAt: fixture.goal.createdAt,
        },
      });

      const measurement = createMeasurementRevision({
        ...fixture.measurement,

        configuration: historical,

        milestoneAllocation: historicalAllocation,

        transition: {
          type: "initial",

          initialState: createInitialMeasurementState(
            historical,
            historicalAllocation,
          ),
        },
      });

      const revisions = parseRevisions([
        ...fixture.revisions.filter(
          (revision) => revision.type !== "measurement",
        ),
        measurement,
      ]);

      const result =
        validateGoalDocumentRevisionConsistency(
          goal,
          revisions,
          fixture.context,
        );

      expect(result.valid).toBe(matches);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual(
        matches
          ? []
          : [
              "goal_measurement_configuration_mismatch",
            ],
      );
    },
  );

  it("ignores property ordering inside nested measurement components", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const current =
      createHybridIncreaseConfiguration();

    const historical: Goal["measurement"] = {
      secondaryWeight: 5000,

      secondaryComponent: {
        target: 100,
        baseline: 0,
        decimalPlaces: 0,
        unit: "units",
        mode: "increase",
        type: "numerical",
      },

      milestoneWeight: 5000,

      milestoneComponent: {
        weightingMode: "equal",
        type: "milestone",
      },

      type: "hybrid",
    };

    const allocation =
      createMeasurementAllocation(current);

    const goal = parseGoal({
      ...fixture.goal,

      measurement: current,

      measurementProjection: {
        goalId: fixture.goal.id,
        measurementRevision: 1,
        historyVersion: 1,
        status: "ready",

        state: createInitialMeasurementState(
          current,
          allocation,
        ),

        latestEffectiveRecordId: null,
        calculatedAt: fixture.goal.createdAt,
      },
    });

    const measurement = createMeasurementRevision({
      ...fixture.measurement,

      configuration: historical,
      milestoneAllocation: allocation,

      transition: {
        type: "initial",

        initialState: createInitialMeasurementState(
          historical,
          allocation,
        ),
      },
    });

    const revisions = parseRevisions([
      ...fixture.revisions.filter(
        (revision) => revision.type !== "measurement",
      ),
      measurement,
    ]);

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
});

/* =========================================================
   Optional measurement property integration
   ========================================================= */

describe("Optional measurement property integration", () => {
  const base = {
    type: "qualitative",
  } as const;

  const cases: {
    name: string;
    current: Goal["measurement"];
    historical: Goal["measurement"];
    matches: boolean;
  }[] = [
    {
      name: "omitted versus undefined assessment prompt",
      current: {
        ...base,
        assessmentPrompt: undefined,
      },
      historical: { ...base },
      matches: true,
    },
    {
      name: "omitted versus undefined initial assessment",
      current: {
        ...base,
        initialAssessment: undefined,
      },
      historical: { ...base },
      matches: true,
    },
    {
      name: "omitted versus undefined target assessment",
      current: {
        ...base,
        targetAssessment: undefined,
      },
      historical: { ...base },
      matches: true,
    },
    {
      name: "all optional properties explicitly undefined",
      current: {
        ...base,
        assessmentPrompt: undefined,
        initialAssessment: undefined,
        targetAssessment: undefined,
      },
      historical: { ...base },
      matches: true,
    },
    {
      name: "equivalent populated optional properties",
      current: {
        ...base,
        assessmentPrompt: "Assess your progress.",
        initialAssessment: 2,
        targetAssessment: 5,
      },
      historical: {
        ...base,
        assessmentPrompt: "Assess your progress.",
        initialAssessment: 2,
        targetAssessment: 5,
      },
      matches: true,
    },
    {
      name: "added assessment prompt",
      current: {
        ...base,
        assessmentPrompt: "Assess your progress.",
      },
      historical: { ...base },
      matches: false,
    },
    {
      name: "removed assessment prompt",
      current: { ...base },
      historical: {
        ...base,
        assessmentPrompt: "Assess your progress.",
      },
      matches: false,
    },
    {
      name: "changed assessment prompt",
      current: {
        ...base,
        assessmentPrompt: "Assess your confidence.",
      },
      historical: {
        ...base,
        assessmentPrompt: "Assess your progress.",
      },
      matches: false,
    },
    {
      name: "changed initial assessment",
      current: {
        ...base,
        initialAssessment: 3,
      },
      historical: {
        ...base,
        initialAssessment: 2,
      },
      matches: false,
    },
    {
      name: "changed target assessment",
      current: {
        ...base,
        targetAssessment: 4,
      },
      historical: {
        ...base,
        targetAssessment: 5,
      },
      matches: false,
    },
    {
      name: "undefined versus populated target assessment",
      current: {
        ...base,
        targetAssessment: undefined,
      },
      historical: {
        ...base,
        targetAssessment: 5,
      },
      matches: false,
    },
  ];

  it.each(cases)(
    "correctly compares $name",
    ({ current, historical, matches }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const goal = parseGoal({
        ...fixture.goal,

        measurement: current,

        measurementProjection: {
          goalId: fixture.goal.id,
          measurementRevision: 1,
          historyVersion: 1,
          status: "ready",

          state: createInitialMeasurementState(
            current,
          ),

          latestEffectiveRecordId: null,
          calculatedAt: fixture.goal.createdAt,
        },
      });

      const measurement = createMeasurementRevision({
        ...fixture.measurement,

        configuration: historical,

        transition: {
          type: "initial",

          initialState: createInitialMeasurementState(
            historical,
          ),
        },
      });

      const revisions = parseRevisions([
        ...fixture.revisions.filter(
          (revision) => revision.type !== "measurement",
        ),
        measurement,
      ]);

      const result =
        validateGoalDocumentRevisionConsistency(
          goal,
          revisions,
          fixture.context,
        );

      expect(result.valid).toBe(matches);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual(
        matches
          ? []
          : [
              "goal_measurement_configuration_mismatch",
            ],
      );
    },
  );
});

/* =========================================================
   Optional association property integration
   ========================================================= */

describe("Optional association property integration", () => {
  const cases = [
    {
      name: "both categories omitted",
      current: {},
      historical: {},
      matches: true,
    },
    {
      name: "undefined versus omitted category",
      current: {
        categoryId: undefined,
      },
      historical: {},
      matches: true,
    },
    {
      name: "omitted versus undefined category",
      current: {},
      historical: {
        categoryId: undefined,
      },
      matches: true,
    },
    {
      name: "matching populated categories",
      current: {
        categoryId: "category-1",
      },
      historical: {
        categoryId: "category-1",
      },
      matches: true,
    },
    {
      name: "different populated categories",
      current: {
        categoryId: "category-1",
      },
      historical: {
        categoryId: "category-2",
      },
      matches: false,
    },
    {
      name: "added category",
      current: {
        categoryId: "category-1",
      },
      historical: {},
      matches: false,
    },
    {
      name: "removed category",
      current: {},
      historical: {
        categoryId: "category-1",
      },
      matches: false,
    },
    {
      name: "undefined versus populated category",
      current: {
        categoryId: undefined,
      },
      historical: {
        categoryId: "category-1",
      },
      matches: false,
    },
  ];

  it.each(cases)(
    "correctly compares $name",
    ({ current, historical, matches }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const goal = parseGoal({
        ...fixture.goal,

        associations: {
          ...fixture.goal.associations,
          ...current,
        },
      });

      const configuration =
        createConfigurationRevision({
          ...fixture.configuration,

          associations: {
            ...fixture.configuration.associations,
            ...historical,
          },
        });

      const revisions = parseRevisions([
        ...fixture.revisions.filter(
          (revision) =>
            revision.type !== "configuration",
        ),
        configuration,
      ]);

      const result =
        validateGoalDocumentRevisionConsistency(
          goal,
          revisions,
          fixture.context,
        );

      expect(result.valid).toBe(matches);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual(
        matches
          ? []
          : ["goal_associations_mismatch"],
      );
    },
  );
});

/* =========================================================
   Association collection ordering integration
   ========================================================= */

describe("Association collection ordering integration", () => {
  const fields = [
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ] as const;

  const cases = [
    {
      name: "empty collections",
      current: [],
      historical: [],
      matches: true,
    },
    {
      name: "identical single-element collections",
      current: ["item-1"],
      historical: ["item-1"],
      matches: true,
    },
    {
      name: "identical collection ordering",
      current: ["item-1", "item-2", "item-3"],
      historical: ["item-1", "item-2", "item-3"],
      matches: true,
    },
    {
      name: "reversed collection ordering",
      current: ["item-1", "item-2", "item-3"],
      historical: ["item-3", "item-2", "item-1"],
      matches: true,
    },
    {
      name: "arbitrary collection ordering",
      current: ["item-2", "item-3", "item-1"],
      historical: ["item-1", "item-2", "item-3"],
      matches: true,
    },
    {
      name: "added collection member",
      current: ["item-1", "item-2"],
      historical: ["item-1"],
      matches: false,
    },
    {
      name: "removed collection member",
      current: ["item-1"],
      historical: ["item-1", "item-2"],
      matches: false,
    },
    {
      name: "replaced collection member",
      current: ["item-1", "item-3"],
      historical: ["item-1", "item-2"],
      matches: false,
    },
    {
      name: "completely different collection members",
      current: ["item-3", "item-4"],
      historical: ["item-1", "item-2"],
      matches: false,
    },
    {
      name: "empty versus populated collection",
      current: [],
      historical: ["item-1"],
      matches: false,
    },
    {
      name: "populated versus empty collection",
      current: ["item-1"],
      historical: [],
      matches: false,
    },
  ];

  describe.each(fields)("%s", (field) => {
    it.each(cases)(
      "correctly compares $name",
      ({ current, historical, matches }) => {
        const fixture =
          createGoalRevisionIntegrityFixture();

        const goal = parseGoal({
          ...fixture.goal,

          associations: {
            ...fixture.goal.associations,
            [field]: [...current],
          },
        });

        const configuration =
          createConfigurationRevision({
            ...fixture.configuration,

            associations: {
              ...fixture.configuration.associations,
              [field]: [...historical],
            },
          });

        const revisions = parseRevisions([
          ...fixture.revisions.filter(
            (revision) =>
              revision.type !== "configuration",
          ),
          configuration,
        ]);

        const result =
          validateGoalDocumentRevisionConsistency(
            goal,
            revisions,
            fixture.context,
          );

        expect(result.valid).toBe(matches);

        expect(
          result.issues.map((issue) => issue.code),
        ).toEqual(
          matches
            ? []
            : ["goal_associations_mismatch"],
        );
      },
    );
  });

  it("accepts independently reordered association collections", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = parseGoal({
      ...fixture.goal,

      associations: {
        categoryId: "category-1",
        visionIds: ["vision-1", "vision-2"],
        valueIds: ["value-1", "value-2"],
        aspirationIds: ["aspiration-1", "aspiration-2"],
        tags: ["Learning", "Growth"],
      },
    });

    const configuration =
      createConfigurationRevision({
        ...fixture.configuration,

        associations: {
          categoryId: "category-1",
          visionIds: ["vision-2", "vision-1"],
          valueIds: ["value-2", "value-1"],
          aspirationIds: ["aspiration-2", "aspiration-1"],
          tags: ["Growth", "Learning"],
        },
      });

    const revisions = parseRevisions([
      ...fixture.revisions.filter(
        (revision) => revision.type !== "configuration",
      ),
      configuration,
    ]);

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

  it("preserves tag case when comparing historical values", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = parseGoal({
      ...fixture.goal,

      associations: {
        ...fixture.goal.associations,
        tags: ["Learning"],
      },
    });

    const configuration =
      createConfigurationRevision({
        ...fixture.configuration,

        associations: {
          ...fixture.configuration.associations,
          tags: ["learning"],
        },
      });

    const revisions = parseRevisions([
      ...fixture.revisions.filter(
        (revision) => revision.type !== "configuration",
      ),
      configuration,
    ]);

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        fixture.context,
      ).issues.map((issue) => issue.code),
    ).toEqual([
      "goal_associations_mismatch",
    ]);
  });

  it("does not mutate association collection ordering", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    fixture.goal.associations.tags = [
      "Growth",
      "Learning",
    ];

    fixture.configuration.associations.tags = [
      "Learning",
      "Growth",
    ];

    const goal = parseGoal(fixture.goal);
    const revisions = parseRevisions(fixture.revisions);

    const configuration = revisions.find(
      (revision) => revision.type === "configuration",
    );

    if (configuration === undefined) {
      throw new Error(
        "Expected a configuration revision.",
      );
    }

    Object.freeze(goal.associations.tags);
    Object.freeze(configuration.associations.tags);

    Object.freeze(goal.associations);
    Object.freeze(configuration.associations);

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        fixture.context,
      ).valid,
    ).toBe(true);

    expect(goal.associations.tags).toEqual([
      "Growth",
      "Learning",
    ]);

    expect(configuration.associations.tags).toEqual([
      "Learning",
      "Growth",
    ]);
  });
});