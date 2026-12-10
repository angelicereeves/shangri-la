import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementRevision,
  GoalStructuralRevision,
  MilestoneAllocationSnapshot,
} from "@/types/goalRevision";

import {
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

import {
  createMeasurementRevision,
  createMeasurementAllocation,
  createInitialMeasurementState,
  createEqualMilestoneConfiguration,
  createCustomMilestoneConfiguration,
  createHybridIncreaseConfiguration,
  createHybridDecreaseConfiguration,
  createHybridAccumulationConfiguration,
  createHybridPercentageConfiguration,
  createIncreaseConfiguration,
} from "../testing/measurementCompatibilityFixtures";

import {
  validateGoalTransitionStructuralSource,
} from "./goalTransitionStructuralSource";

import {
  executeGoalMeasurementTransition,
} from "./goalMeasurementTransition";

import type {
  GoalMeasurementTransitionInput,
} from "./goalMeasurementTransition";

import {
  deriveGoalMeasurementState,
} from "./goalMeasurementDerivation";

/* =========================================================
   Derived transition fixtures
   ========================================================= */

function createStructure(
  allocation: MilestoneAllocationSnapshot,
  overrides: Partial<GoalStructuralRevision> = {},
): GoalStructuralRevision {
  const ids =
    allocation.type === "equal"
      ? allocation.applicableMilestoneIds
      : allocation.weights.map(
          (entry) => entry.milestoneId,
        );

  return createStructuralRevision({
    milestones: ids.map((milestoneId) => ({
      milestoneId,
      dependencyIds: [],
      isApplicable: true,
      isArchived: false,
    })),

    milestoneAllocation: structuredClone(allocation),

    ...overrides,
  });
}

function createDerivedFixture(
  configuration: GoalMeasurementRevision["configuration"] =
    createEqualMilestoneConfiguration(),

  overrides: Partial<GoalMeasurementRevision> = {},
) {
  const allocation =
    overrides.milestoneAllocation ??
    createMeasurementAllocation(configuration);

  if (allocation === undefined) {
    throw new Error(
      "Derived fixtures require milestone allocation.",
    );
  }

  const revision = createMeasurementRevision({
    revision: 2,
    configuration,
    milestoneAllocation: allocation,

    ...overrides,

    transition: {
      type: "derived",
      structuralVersion:
        overrides.structuralVersion ?? 1,
    },
  });

  const structuralRevision = createStructure(
    allocation,
    {
      structuralVersion: revision.structuralVersion,
    },
  );

  const ids =
    allocation.type === "equal"
      ? allocation.applicableMilestoneIds
      : allocation.weights.map(
          (entry) => entry.milestoneId,
        );

  const completionEvidence = ids.map(
    (milestoneId, index) => ({
      milestoneId,
      isComplete: index === 0,
    }),
  );

  return {
    revision,
    structuralRevision,
    completionEvidence,
  };
}

function createHybridFixture(
  configuration = createHybridIncreaseConfiguration(),
) {
  const fixture =
    createDerivedFixture(configuration);

  const sourceRevision =
    createMeasurementRevision({
      configuration,
    });

  const sourceState =
    createInitialMeasurementState(configuration);

  if (
    sourceState.type !== "hybrid" ||
    sourceState.secondaryComponent.type !== "numerical"
  ) {
    throw new Error("Expected numerical hybrid fixture.");
  }

  sourceState.secondaryComponent.currentValue = 75;

  return {
    ...fixture,
    sourceRevision,
    sourceState,
  };
}

function expectTransitionError(
  input: GoalMeasurementTransitionInput,
  errorCode: string,
) {
  expect(
    executeGoalMeasurementTransition(input),
  ).toEqual({
    status: "error",
    errorCode,
  });
}

/* =========================================================
   Structural source validation
   ========================================================= */

describe("derived structural source validation", () => {
  it.each([
    createEqualMilestoneConfiguration(),
    createCustomMilestoneConfiguration(),
  ])(
    "accepts matching $weightingMode structural allocation",
    (configuration) => {
      const fixture =
        createDerivedFixture(configuration);

      expect(
        validateGoalTransitionStructuralSource(
          fixture.revision,
          1,
          fixture.structuralRevision,
        ),
      ).toEqual({
        status: "success",
        revision: fixture.structuralRevision,
      });
    },
  );

  it("rejects a missing structural revision", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: undefined,
      },
      "missing_structural_revision",
    );
  });

  it.each([
    null,
    {},
    [],
    "invalid",
    123,
  ])(
    "rejects malformed structural revision %s",
    (structuralRevision) => {
      expectTransitionError(
        {
          ...createDerivedFixture(),
          structuralRevision,
        },
        "invalid_structural_revision",
      );
    },
  );

  it("rejects another user's structural revision", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          userId: "another-user",
        },
      },
      "structural_ownership_mismatch",
    );
  });

  it("rejects another goal's structural revision", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          goalId: "another-goal",
        },
      },
      "structural_goal_mismatch",
    );
  });

  it("rejects a different expected structural version", () => {
    const fixture = createDerivedFixture();

    expect(
      validateGoalTransitionStructuralSource(
        fixture.revision,
        2,
        fixture.structuralRevision,
      ),
    ).toEqual({
      status: "error",
      errorCode: "structural_version_mismatch",
    });
  });

  it("rejects missing structural allocation", () => {
    const fixture = createDerivedFixture();

    const structuralRevision =
      createStructuralRevision();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision,
      },
      "missing_structural_allocation",
    );
  });

  it("rejects missing destination allocation", () => {
    const fixture = createDerivedFixture();

    expect(
      validateGoalTransitionStructuralSource(
        {
          ...fixture.revision,
          milestoneAllocation: undefined,
        },
        1,
        fixture.structuralRevision,
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_measurement_allocation",
    });
  });

  it("rejects different equal allocation membership", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: createStructure({
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-3",
          ],
        }),
      },
      "structural_allocation_mismatch",
    );
  });

  it("rejects different allocation sizes", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: createStructure({
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
          ],
        }),
      },
      "structural_allocation_mismatch",
    );
  });

  it("accepts reordered equal allocation membership", () => {
    const fixture = createDerivedFixture();

    expect(
      executeGoalMeasurementTransition({
        ...fixture,
        structuralRevision: createStructure({
          type: "equal",
          applicableMilestoneIds: [
            "milestone-2",
            "milestone-1",
          ],
        }),
      }).status,
    ).toBe("success");
  });

  it("rejects changed custom weights", () => {
    const fixture = createDerivedFixture(
      createCustomMilestoneConfiguration(),
    );

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: createStructure({
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 5000,
            },
            {
              milestoneId: "milestone-2",
              weight: 5000,
            },
          ],
        }),
      },
      "structural_allocation_mismatch",
    );
  });

  it("accepts reordered custom weights", () => {
    const fixture = createDerivedFixture(
      createCustomMilestoneConfiguration(),
    );

    expect(
      executeGoalMeasurementTransition({
        ...fixture,
        structuralRevision: createStructure({
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-2",
              weight: 4000,
            },
            {
              milestoneId: "milestone-1",
              weight: 6000,
            },
          ],
        }),
      }).status,
    ).toBe("success");
  });

  it("rejects a different allocation weighting type", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: createStructure({
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 6000,
            },
            {
              milestoneId: "milestone-2",
              weight: 4000,
            },
          ],
        }),
      },
      "structural_allocation_mismatch",
    );
  });
});

/* =========================================================
   Milestone transition execution
   ========================================================= */

describe("derived milestone transition execution", () => {
  it("derives equal milestone progress", () => {
    expect(
      executeGoalMeasurementTransition(
        createDerivedFixture(),
      ),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: null,
      },
    });
  });

  it("derives custom weighted milestone progress", () => {
    expect(
      executeGoalMeasurementTransition(
        createDerivedFixture(
          createCustomMilestoneConfiguration(),
        ),
      ),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: 6000,
      },
    });
  });

  it("recalculates progress using changed weights", () => {
    const fixture = createDerivedFixture(
      createCustomMilestoneConfiguration(),
      {
        milestoneAllocation: {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 2500,
            },
            {
              milestoneId: "milestone-2",
              weight: 7500,
            },
          ],
        },
      },
    );

    expect(
      executeGoalMeasurementTransition(fixture),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: 2500,
      },
    });
  });

  it("recalculates progress using changed membership", () => {
    const fixture = createDerivedFixture(
      createEqualMilestoneConfiguration(),
      {
        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
            "milestone-3",
          ],
        },
      },
    );

    expect(
      executeGoalMeasurementTransition(fixture),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "milestone",
        applicableMilestoneCount: 3,
        completedMilestoneCount: 1,
        completedWeight: null,
      },
    });
  });

  it.each([
    {
      configuration:
        createEqualMilestoneConfiguration(),

      allocation: {
        type: "equal",
        applicableMilestoneIds: [],
      } as MilestoneAllocationSnapshot,
    },
    {
      configuration:
        createCustomMilestoneConfiguration(),

      allocation: {
        type: "custom",
        weights: [],
      } as MilestoneAllocationSnapshot,
    },
  ])(
    "supports empty milestone allocations",
    ({ configuration, allocation }) => {
      expect(
        executeGoalMeasurementTransition(
          createDerivedFixture(configuration, {
            milestoneAllocation: allocation,
          }),
        ),
      ).toEqual({
        status: "success",
        measurementRevision: 2,
        state: {
          type: "milestone",
          applicableMilestoneCount: 0,
          completedMilestoneCount: 0,
          completedWeight: null,
        },
      });
    },
  );

  it("does not require numerical source progress", () => {
    expect(
      executeGoalMeasurementTransition({
        ...createDerivedFixture(),
        sourceRevision: undefined,
        sourceState: undefined,
      }).status,
    ).toBe("success");
  });

  it("rejects derived execution for numerical goals", () => {
    const revision = createMeasurementRevision({
      revision: 2,
      configuration: createIncreaseConfiguration(),
      transition: {
        type: "derived",
        structuralVersion: 1,
      },
    });

    expectTransitionError(
      { revision },
      "invalid_revision",
    );
  });

  it("rejects non-derived transitions in derivation utility", () => {
    expect(
      deriveGoalMeasurementState({
        revision: createMeasurementRevision(),
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_derivation_transition",
    });
  });
});

/* =========================================================
   Completion evidence propagation
   ========================================================= */

describe("derived historical completion evidence", () => {
  it.each([
    undefined,
    null,
    {},
    "invalid",
    123,
  ])(
    "rejects malformed completion evidence %s",
    (completionEvidence) => {
      expectTransitionError(
        {
          ...createDerivedFixture(),
          completionEvidence,
        },
        "invalid_completion_evidence",
      );
    },
  );

  it("rejects incomplete evidence", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        completionEvidence:
          fixture.completionEvidence.slice(0, 1),
      },
      "missing_completion_evidence",
    );
  });

  it("rejects duplicate evidence", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        completionEvidence: [
          ...fixture.completionEvidence,
          fixture.completionEvidence[0],
        ],
      },
      "duplicate_completion_evidence",
    );
  });

  it("rejects unexpected milestone evidence", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        completionEvidence: [
          ...fixture.completionEvidence,
          {
            milestoneId: "unexpected-milestone",
            isComplete: true,
          },
        ],
      },
      "unexpected_completion_evidence",
    );
  });
});

/* =========================================================
   Hybrid secondary preservation
   ========================================================= */

describe("derived hybrid secondary preservation", () => {
  it.each([
    createHybridIncreaseConfiguration(),
    createHybridDecreaseConfiguration(),
    createHybridAccumulationConfiguration(),
    createHybridPercentageConfiguration(),
  ])(
    "preserves historical secondary progress",
    (configuration) => {
      const fixture =
        createDerivedFixture(configuration);

      const sourceRevision =
        createMeasurementRevision({
          configuration,
        });

      const sourceState =
        createInitialMeasurementState(configuration);

      if (sourceState.type !== "hybrid") {
        throw new Error("Expected hybrid state.");
      }

      if (
        sourceState.secondaryComponent.type === "percentage"
      ) {
        sourceState.secondaryComponent.currentPercentage =
          7250;
      } else {
        sourceState.secondaryComponent.currentValue =
          75;
      }

      expect(
        executeGoalMeasurementTransition({
          ...fixture,
          sourceRevision,
          sourceState,
        }),
      ).toEqual({
        status: "success",
        measurementRevision: 2,
        state: {
          type: "hybrid",
          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
            completedWeight: null,
          },
          secondaryComponent:
            sourceState.secondaryComponent,
        },
      });
    },
  );

  it("preserves secondary progress when milestone weighting changes", () => {
    const source = createHybridFixture();

    const destination = createDerivedFixture(
      createHybridIncreaseConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
    );

    expect(
      executeGoalMeasurementTransition({
        ...destination,
        sourceRevision: source.sourceRevision,
        sourceState: source.sourceState,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "hybrid",
        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 1,
          completedWeight: 6000,
        },
        secondaryComponent: {
          type: "numerical",
          mode: "increase",
          currentValue: 75,
        },
      },
    });
  });

  it("preserves secondary progress when target changes", () => {
    const source = createHybridFixture();

    const destination = createDerivedFixture(
      createHybridIncreaseConfiguration({
        secondaryComponent: {
          target: 200,
        },
      }),
    );

    expect(
      executeGoalMeasurementTransition({
        ...destination,
        sourceRevision: source.sourceRevision,
        sourceState: source.sourceState,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "hybrid",
        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 1,
          completedWeight: null,
        },
        secondaryComponent: {
          type: "numerical",
          mode: "increase",
          currentValue: 75,
        },
      },
    });
  });

  it("rejects changed secondary measurement type", () => {
    const source = createHybridFixture();

    expectTransitionError(
      {
        ...createDerivedFixture(
          createHybridPercentageConfiguration(),
        ),
        sourceRevision: source.sourceRevision,
        sourceState: source.sourceState,
      },
      "measurement_type_changed",
    );
  });

  it("rejects changed secondary numerical mode", () => {
    const source = createHybridFixture();

    expectTransitionError(
      {
        ...createDerivedFixture(
          createHybridDecreaseConfiguration(),
        ),
        sourceRevision: source.sourceRevision,
        sourceState: source.sourceState,
      },
      "numerical_mode_changed",
    );
  });

  it("rejects changed secondary numerical unit", () => {
    const source = createHybridFixture();

    expectTransitionError(
      {
        ...createDerivedFixture(
          createHybridIncreaseConfiguration({
            secondaryComponent: {
              unit: "kilograms",
            },
          }),
        ),
        sourceRevision: source.sourceRevision,
        sourceState: source.sourceState,
      },
      "numerical_unit_changed",
    );
  });

  it("rejects changed secondary numerical precision", () => {
    const source = createHybridFixture();

    expectTransitionError(
      {
        ...createDerivedFixture(
          createHybridIncreaseConfiguration({
            secondaryComponent: {
              decimalPlaces: 2,
            },
          }),
        ),
        sourceRevision: source.sourceRevision,
        sourceState: source.sourceState,
      },
      "numerical_precision_changed",
    );
  });

  it("requires historical source revision", () => {
    expectTransitionError(
      {
        ...createHybridFixture(),
        sourceRevision: undefined,
      },
      "missing_source_revision",
    );
  });

  it("requires historical source state", () => {
    expectTransitionError(
      {
        ...createHybridFixture(),
        sourceState: undefined,
      },
      "missing_source_state",
    );
  });

  it("rejects historical source ownership mismatch", () => {
    const fixture = createHybridFixture();

    expectTransitionError(
      {
        ...fixture,
        sourceRevision: {
          ...fixture.sourceRevision,
          userId: "another-user",
        },
      },
      "source_ownership_mismatch",
    );
  });

  it("rejects historical source goal mismatch", () => {
    const fixture = createHybridFixture();

    expectTransitionError(
      {
        ...fixture,
        sourceRevision: {
          ...fixture.sourceRevision,
          goalId: "another-goal",
        },
      },
      "source_goal_mismatch",
    );
  });

  it("rejects incompatible historical source state", () => {
    expectTransitionError(
      {
        ...createHybridFixture(),
        sourceState: {
          type: "completion",
          isComplete: true,
        },
      },
      "incompatible_source_state",
    );
  });

  it("does not silently initialize a new hybrid secondary component", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    expectTransitionError(
      {
        ...createHybridFixture(),

        sourceRevision:
          createMeasurementRevision({
            configuration,
          }),

        sourceState:
          createInitialMeasurementState(configuration),
      },
      "measurement_type_changed",
    );
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

function deepFreeze<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

describe("derived transition reliability", () => {
  it("produces deterministic results", () => {
    const fixture = createHybridFixture();

    expect(
      executeGoalMeasurementTransition(fixture),
    ).toEqual(
      executeGoalMeasurementTransition(fixture),
    );
  });

  it("is independent of completion evidence ordering", () => {
    const fixture = createHybridFixture();

    expect(
      executeGoalMeasurementTransition(fixture),
    ).toEqual(
      executeGoalMeasurementTransition({
        ...fixture,
        completionEvidence: [
          ...fixture.completionEvidence,
        ].reverse(),
      }),
    );
  });

  it("preserves deeply frozen milestone inputs", () => {
    const fixture = deepFreeze(
      createDerivedFixture(
        createCustomMilestoneConfiguration(),
      ),
    );

    const original = structuredClone(fixture);

    expect(
      executeGoalMeasurementTransition(fixture).status,
    ).toBe("success");

    expect(fixture).toEqual(original);
  });

  it("preserves deeply frozen hybrid inputs", () => {
    const fixture = deepFreeze(
      createHybridFixture(),
    );

    const original = structuredClone(fixture);

    expect(
      executeGoalMeasurementTransition(fixture).status,
    ).toBe("success");

    expect(fixture).toEqual(original);
  });

  it("returns independent hybrid state objects", () => {
    const fixture = createHybridFixture();

    const first =
      executeGoalMeasurementTransition(fixture);

    const second =
      executeGoalMeasurementTransition(fixture);

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success" ||
      first.state.type !== "hybrid" ||
      second.state.type !== "hybrid"
    ) {
      throw new Error(
        "Expected successful hybrid transitions.",
      );
    }

    expect(first.state).not.toBe(second.state);

    expect(first.state.milestoneComponent)
      .not.toBe(second.state.milestoneComponent);

    expect(first.state.secondaryComponent)
      .not.toBe(second.state.secondaryComponent);

    expect(first.state.secondaryComponent)
      .not.toBe(fixture.sourceState.secondaryComponent);
  });

  it("preserves inputs when derivation fails", () => {
    const fixture = deepFreeze({
      ...createHybridFixture(),
      completionEvidence: [],
    });

    const original = structuredClone(fixture);

    expectTransitionError(
      fixture,
      "missing_completion_evidence",
    );

    expect(fixture).toEqual(original);
  });
});

/* =========================================================
   Final structural and configuration edge cases
   ========================================================= */

describe("derived structural identity boundaries", () => {
  it("accepts independent structural revision and version counters", () => {
    const fixture = createDerivedFixture(
      createEqualMilestoneConfiguration(),
      {
        structuralVersion: 5,
      },
    );

    expect(
      executeGoalMeasurementTransition({
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          revision: 3,
          previousRevision: 2,
          structuralVersion: 5,
        },
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: null,
      },
    });
  });

  it("rejects matching revision number with incorrect structural version", () => {
    const fixture = createDerivedFixture(
      createEqualMilestoneConfiguration(),
      {
        structuralVersion: 5,
      },
    );

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          revision: 5,
          previousRevision: 4,
          structuralVersion: 4,
        },
      },
      "structural_version_mismatch",
    );
  });

  it("rejects invalid structural revision continuity", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          revision: 3,
          previousRevision: 1,
        },
      },
      "invalid_structural_revision",
    );
  });
});

describe("historical archival and applicability independence", () => {
  it.each([
    createEqualMilestoneConfiguration(),
    createCustomMilestoneConfiguration(),
  ])(
    "includes archived applicable milestones with $weightingMode weighting",
    (configuration) => {
      const fixture = createDerivedFixture(configuration);

      const result = executeGoalMeasurementTransition({
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          milestones:
            fixture.structuralRevision.milestones.map(
              (milestone) => ({
                ...milestone,
                isArchived: true,
              }),
            ),
        },
      });

      expect(result).toEqual(
        executeGoalMeasurementTransition(fixture),
      );

      expect(result.status).toBe("success");
    },
  );

  it("excludes archived non-applicable milestones", () => {
    const fixture = createDerivedFixture();

    const result = executeGoalMeasurementTransition({
      ...fixture,
      structuralRevision: {
        ...fixture.structuralRevision,
        milestones: [
          ...fixture.structuralRevision.milestones,
          {
            milestoneId: "archived-excluded-milestone",
            dependencyIds: [],
            isApplicable: false,
            isArchived: true,
          },
        ],
      },
    });

    expect(result).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: null,
      },
    });
  });

  it("rejects allocation of an archived non-applicable milestone", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          milestones:
            fixture.structuralRevision.milestones.map(
              (milestone, index) =>
                index === 0
                  ? {
                      ...milestone,
                      isApplicable: false,
                      isArchived: true,
                    }
                  : milestone,
            ),
        },
      },
      "invalid_structural_revision",
    );
  });

  it("requires completion evidence for archived applicable milestones", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          milestones:
            fixture.structuralRevision.milestones.map(
              (milestone) => ({
                ...milestone,
                isArchived: true,
              }),
            ),
        },
        completionEvidence: [],
      },
      "missing_completion_evidence",
    );
  });

  it("rejects completion evidence for excluded archived milestones", () => {
    const fixture = createDerivedFixture();

    expectTransitionError(
      {
        ...fixture,
        structuralRevision: {
          ...fixture.structuralRevision,
          milestones: [
            ...fixture.structuralRevision.milestones,
            {
              milestoneId: "archived-excluded-milestone",
              dependencyIds: [],
              isApplicable: false,
              isArchived: true,
            },
          ],
        },
        completionEvidence: [
          ...fixture.completionEvidence,
          {
            milestoneId: "archived-excluded-milestone",
            isComplete: true,
          },
        ],
      },
      "unexpected_completion_evidence",
    );
  });
});

describe("hybrid component weight transition boundaries", () => {
  it.each([
    [2500, 7500],
    [7500, 2500],
    [1000, 9000],
    [9000, 1000],
  ])(
    "preserves underlying state with component weights %i and %i",
    (milestoneWeight, secondaryWeight) => {
      const source = createHybridFixture();

      const destination = createDerivedFixture({
        ...createHybridIncreaseConfiguration(),
        milestoneWeight,
        secondaryWeight,
      });

      expect(
        executeGoalMeasurementTransition({
          ...destination,
          sourceRevision: source.sourceRevision,
          sourceState: source.sourceState,
        }),
      ).toEqual({
        status: "success",
        measurementRevision: 2,
        state: {
          type: "hybrid",
          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
            completedWeight: null,
          },
          secondaryComponent: {
            type: "numerical",
            mode: "increase",
            currentValue: 75,
          },
        },
      });
    },
  );
});
